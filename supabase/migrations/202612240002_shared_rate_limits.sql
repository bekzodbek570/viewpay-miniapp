-- Shared fixed-window counters, backend-only. No user data is migrated.
begin;
create table if not exists public.vibe_shared_rate_counters (
  scope text not null check (scope ~ '^[a-z][a-z0-9-]{0,47}$'),
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  window_seconds integer not null check (window_seconds between 1 and 86400),
  bucket_start bigint not null,
  expires_at timestamptz not null,
  used integer not null check (used > 0),
  primary key (scope,key_hash,window_seconds,bucket_start)
);
alter table public.vibe_shared_rate_counters enable row level security;
revoke all on table public.vibe_shared_rate_counters from public, anon, authenticated, service_role;
create index if not exists vibe_shared_rate_expires_idx on public.vibe_shared_rate_counters(expires_at);

create or replace function public.vibe_consume_rate_limits(p_rules jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  rule jsonb; t timestamptz := statement_timestamp(); width integer; cap integer;
  b bigint; expiry timestamptz; n integer; s text; k text;
begin
  if jsonb_typeof(p_rules) is distinct from 'array' then
    raise exception 'invalid rate rules' using errcode='22023';
  end if;
  if jsonb_array_length(p_rules) not between 1 and 4 then
    raise exception 'invalid number of rate rules' using errcode='22023';
  end if;
  -- Validate full request before writing anything.
  for rule in select value from jsonb_array_elements(p_rules) loop
    if jsonb_typeof(rule) is distinct from 'object'
       or coalesce(rule->>'scope','') !~ '^[a-z][a-z0-9-]{0,47}$'
       or coalesce(rule->>'key','') !~ '^[a-f0-9]{64}$'
       or coalesce(rule->>'window','') !~ '^[1-9][0-9]{0,4}$'
       or coalesce(rule->>'limit','') !~ '^[1-9][0-9]{0,5}$'
       or (rule->>'window')::int > 86400 then
      raise exception 'invalid rate rule' using errcode='22023';
    end if;
  end loop;
  -- The trusted caller always puts global limits first. Once exhausted, no
  -- attacker-controlled distinct-key rows are created for the remainder.
  for rule in select value from jsonb_array_elements(p_rules) with ordinality order by ordinality loop
    s := rule->>'scope'; k := rule->>'key';
    width := (rule->>'window')::int; cap := (rule->>'limit')::int;
    b := floor(extract(epoch from t)/width)::bigint*width;
    expiry := to_timestamp(b+width);
    n := null;
    insert into public.vibe_shared_rate_counters as counters(scope,key_hash,window_seconds,bucket_start,expires_at,used)
      values(s,k,width,b,expiry,1)
      on conflict (scope,key_hash,window_seconds,bucket_start) do update
      set used=counters.used+1 where counters.used < cap
      returning used into n;
    if n is null then
      return jsonb_build_object('allowed',false,'retryAfter',greatest(1,ceil(extract(epoch from expiry-t))::int));
    end if;
  end loop;
  -- Bounded, indexed cleanup amortized across successful requests. Operators
  -- can additionally schedule this cleanup in their database maintenance.
  if random()<0.02 then
    delete from public.vibe_shared_rate_counters c
    using (select scope,key_hash,window_seconds,bucket_start
      from public.vibe_shared_rate_counters
      where expires_at<t-interval '1 hour'
      order by expires_at limit 500 for update skip locked) old
    where (c.scope,c.key_hash,c.window_seconds,c.bucket_start)=
      (old.scope,old.key_hash,old.window_seconds,old.bucket_start);
  end if;
  return jsonb_build_object('allowed',true,'retryAfter',0);
end;
$$;
revoke all on function public.vibe_consume_rate_limits(jsonb) from public, anon, authenticated;
grant execute on function public.vibe_consume_rate_limits(jsonb) to service_role;
commit;
