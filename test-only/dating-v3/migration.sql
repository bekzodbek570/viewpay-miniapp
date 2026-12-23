-- LOCAL REVIEW DRAFT: DO NOT RUN. Requires staging schema review, explicit consent,
-- encrypted evidence key, decoder lockfile and purge job. No deployment/storage provisioned.
begin;

create table public.dating_manual_reviews (
  id uuid primary key,
  owner text not null,
  status text not null check(status in ('issued','pending','approved','rejected','expired','cancelled','committed','superseded')),
  challenge_hash text check(challenge_hash is null or challenge_hash ~ '^[0-9a-f]{64}$'),
  photo_hash text not null check(photo_hash ~ '^[0-9a-f]{64}$'),
  selfie_hash text check(selfie_hash is null or selfie_hash ~ '^[0-9a-f]{64}$'),
  photo_cipher text check(photo_cipher is null or length(photo_cipher)<=240040),
  selfie_cipher text check(selfie_cipher is null or length(selfie_cipher)<=240040),
  birth_date date not null,
  consent_version text not null,
  consent_at timestamptz not null default now(),
  upload_consent_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  reviewed_at timestamptz,
  reviewer text,
  committed_at timestamptz
);
create index dating_review_owner_created on public.dating_manual_reviews(owner,created_at desc);
create index dating_review_expiry on public.dating_manual_reviews(expires_at) where status in ('issued','pending','approved');
create unique index dating_review_one_active on public.dating_manual_reviews(owner) where status in ('issued','pending','approved');
create unique index dating_review_one_committed on public.dating_manual_reviews(owner) where status='committed';
create table public.dating_manual_review_audit (
  id bigint generated always as identity primary key,
  review_id uuid not null,
  actor text not null,
  operation text not null check(operation in ('read','approved','rejected')),
  reason text not null check(reason in ('manual_face_review','manual_face_match','face_mismatch','image_unclear','consent_issue','policy_rejection')),
  happened_at timestamptz not null default now()
);
alter table public.dating_manual_reviews enable row level security;
alter table public.dating_manual_review_audit enable row level security;
revoke all on public.dating_manual_reviews,public.dating_manual_review_audit from public,anon,authenticated;
-- All reviews are accessible only through a tightly scoped server-role RPC.
revoke all on public.dating_manual_reviews,public.dating_manual_review_audit from service_role;

create function public.dating_review_purge() returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  update public.dating_manual_reviews set status='expired',challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null
    where status in ('issued','pending','approved') and expires_at<=now();
  -- Evidence always purged at deadline/decision. Keep minimal non-committed
  -- anti-abuse metadata for 24 hours; review audit has a proposed 30-day policy.
  delete from public.dating_manual_reviews
    where status in ('rejected','expired','cancelled','superseded') and created_at<now()-interval '24 hours';
  delete from public.dating_manual_review_audit where happened_at<now()-interval '30 days';
end $$;
revoke all on function public.dating_review_purge() from public,anon,authenticated;
grant execute on function public.dating_review_purge() to service_role;

create function public.dating_review_transition(p_owner text,p_operation text,p_input jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  row_review public.dating_manual_reviews%rowtype;
  old_profile public.dating_profiles%rowtype;
  new_profile public.dating_profiles%rowtype;
  saved_profile public.dating_profiles%rowtype;
  v_review_id uuid;
  profile_owner public.dating_profiles.telegram_id%type;
  expected_age integer;
  legacy_fill boolean;
  is_existing boolean;
  status_text text;
  photo_changed boolean;
  review_list jsonb;
  is_admin boolean := p_owner='8728511614'; -- same authoritative server role as api/dating.js
begin
  if p_owner is null or length(p_owner) not between 1 and 100 then return '{"error":"INVALID_INPUT"}'; end if;
  -- Reads never trigger global purges or row locks. The scheduled purge is separate.
  if p_operation not in ('status','owner_profile_status','admin_list') then
    perform pg_advisory_xact_lock(hashtextextended('dating-review:'||p_owner,0));
  end if;

  if p_operation in ('begin','begin_preflight') then
    profile_owner:=p_owner;
    -- Free only this owner's expired active slot, under the owner lock.
    update public.dating_manual_reviews set status='expired',challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null
      where owner=p_owner and status in ('issued','pending','approved') and expires_at<=now();
    if (select count(*) from public.dating_manual_reviews where owner=p_owner and created_at>now()-interval '24 hours')>=3 then return '{"error":"RATE_LIMIT"}'; end if;
    if exists(select 1 from public.dating_manual_reviews where owner=p_owner and status in ('issued','pending','approved')) then return '{"error":"PENDING"}'; end if;
    if exists(select 1 from public.dating_profiles where telegram_id=profile_owner and is_spam=true) then return '{"error":"INVALID_INPUT"}'; end if;
    if p_operation='begin_preflight' then return '{"status":"ready"}'; end if;
    expected_age:=extract(year from age((now() at time zone 'UTC')::date,(p_input->>'birth_date')::date))::integer;
    if p_input->>'consent_version' is distinct from 'manual-review-v1' or expected_age is null or expected_age not between 18 and 99 then return '{"error":"INVALID_INPUT"}'; end if;
    insert into public.dating_manual_reviews(id,owner,status,challenge_hash,photo_hash,photo_cipher,birth_date,consent_version,expires_at)
      values((p_input->>'id')::uuid,p_owner,'issued',p_input->>'challenge_hash',p_input->>'photo_hash',p_input->>'photo_cipher',
        (p_input->>'birth_date')::date,p_input->>'consent_version',now()+interval '5 minutes') returning * into row_review;
    return jsonb_build_object('status',row_review.status,'expires_at',row_review.expires_at);
  elsif p_operation='status' then
    select * into row_review from public.dating_manual_reviews where owner=p_owner order by created_at desc limit 1;
    if not found then return '{"status":"none"}'; end if;
    return jsonb_build_object('review_id',row_review.id,'status',case when row_review.status in ('issued','pending','approved') and row_review.expires_at<=now() then 'expired' else row_review.status end,'expires_at',row_review.expires_at);
  elsif p_operation='owner_profile_status' then
    if exists(select 1 from public.dating_manual_reviews where owner=p_owner and status='committed' and photo_hash=p_input->>'current_photo_hash') then return '{"status":"manual_approved"}'; end if;
    return '{"status":"legacy_unverified"}';
  elsif p_operation='admin_list' then
    if not is_admin then return '{"error":"NOT_FOUND"}'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('review_id',id,'status',status,'expires_at',expires_at,'created_at',created_at)), '[]'::jsonb)
      into review_list from (select id,status,expires_at,created_at from public.dating_manual_reviews where status='pending' and expires_at>now() order by created_at limit 100) q;
    return jsonb_build_object('reviews',review_list);
  elsif p_operation='profile_commit' then
    -- Server-validated allowlisted profile metadata only; re-check critical fields
    -- under lock. Never trust a client profile for admin flags or owner.
    profile_owner:=p_owner;
    new_profile := jsonb_populate_record(null::public.dating_profiles,p_input->'record');
    if new_profile.telegram_id is distinct from profile_owner or new_profile.age is null or new_profile.age not between 18 and 99 then return '{"error":"INVALID_INPUT"}'; end if;
    select * into old_profile from public.dating_profiles where telegram_id=profile_owner for update;
    is_existing:=found;
    if is_existing<>(p_input->>'expected_existing')::boolean or coalesce(old_profile.photo_url,'')<>coalesce(p_input->>'expected_old_photo','') then return '{"error":"PHOTO_CHANGED"}'; end if;
    photo_changed:=(p_input->>'photo_changed')::boolean;
    if photo_changed is null then return '{"error":"INVALID_INPUT"}'; end if;
    legacy_fill:=is_existing and photo_changed and (old_profile.birth_date is null or old_profile.profile_for is null or old_profile.owner_consent is distinct from true);
    if is_existing and (
      coalesce(old_profile.is_spam,false) or old_profile.gender is distinct from new_profile.gender
      or (old_profile.birth_date is not null and old_profile.birth_date is distinct from new_profile.birth_date)
      or (old_profile.profile_for is not null and old_profile.profile_for is distinct from new_profile.profile_for)
      or (not legacy_fill and (old_profile.birth_date is distinct from new_profile.birth_date or old_profile.profile_for is distinct from new_profile.profile_for or old_profile.owner_consent is distinct from new_profile.owner_consent))
      or (old_profile.birth_date is null and not legacy_fill and old_profile.age is distinct from new_profile.age)
    ) then return '{"error":"INVALID_INPUT"}'; end if;
    if (not is_existing or legacy_fill) and (new_profile.profile_for is distinct from 'self' or not coalesce(new_profile.owner_consent,false) or new_profile.birth_date is null) then return '{"error":"INVALID_INPUT"}'; end if;
    -- Existing product policy: the current site allows only new male profiles.
    if not is_existing and new_profile.gender is distinct from 'male' then return '{"error":"INVALID_INPUT"}'; end if;
    if new_profile.birth_date is not null then
      expected_age:=extract(year from age((now() at time zone 'UTC')::date,new_profile.birth_date::date))::integer;
      if expected_age not between 18 and 99 or new_profile.age is distinct from expected_age then return '{"error":"INVALID_INPUT"}'; end if;
    end if;
    if not is_existing and not photo_changed then return '{"error":"REVIEW_REQUIRED"}'; end if;
    if photo_changed then
      if p_input->>'id' is null then return '{"error":"REVIEW_REQUIRED"}'; end if;
      v_review_id:=(p_input->>'id')::uuid;
      select * into row_review from public.dating_manual_reviews where id=v_review_id and owner=p_owner for update;
      if not found or row_review.status<>'approved' or row_review.expires_at<=now() or row_review.photo_hash<>p_input->>'photo_hash'
        or row_review.birth_date is distinct from new_profile.birth_date::date or new_profile.profile_for is distinct from 'self' or new_profile.owner_consent is distinct from true then return '{"error":"REVIEW_REQUIRED"}'; end if;
      status_text:='manual_approved';
    else
      if coalesce(new_profile.photo_url,'')<>coalesce(old_profile.photo_url,'') then return '{"error":"PHOTO_CHANGED"}'; end if;
      status_text:=case when exists(select 1 from public.dating_manual_reviews where owner=p_owner and status='committed' and photo_hash=p_input->>'photo_hash') then 'manual_approved' else 'legacy_unverified' end;
    end if;
    -- Column list mirrors the current API's explicit profileRecord allowlist.
    -- Do not overwrite admin/visibility state when updating an existing row.
    insert into public.dating_profiles(telegram_id,telegram_username,display_name,age,gender,city,bio,looking_for,is_active,language,marriage_timing,country,region,district,family_status,birthplace,birth_date,profile_for,owner_consent,photo_url,height_cm,weight_kg,children_count,education,occupation,religion,madhhab,prayer,hijab,interests)
      values(new_profile.telegram_id,new_profile.telegram_username,new_profile.display_name,new_profile.age,new_profile.gender,new_profile.city,new_profile.bio,new_profile.looking_for,true,new_profile.language,new_profile.marriage_timing,new_profile.country,new_profile.region,new_profile.district,new_profile.family_status,new_profile.birthplace,new_profile.birth_date,new_profile.profile_for,new_profile.owner_consent,new_profile.photo_url,new_profile.height_cm,new_profile.weight_kg,new_profile.children_count,new_profile.education,new_profile.occupation,new_profile.religion,new_profile.madhhab,new_profile.prayer,new_profile.hijab,new_profile.interests)
      on conflict(telegram_id) do update set age=excluded.age,birth_date=excluded.birth_date,profile_for=excluded.profile_for,owner_consent=excluded.owner_consent,telegram_username=excluded.telegram_username,display_name=excluded.display_name,city=excluded.city,bio=excluded.bio,looking_for=excluded.looking_for,language=excluded.language,marriage_timing=excluded.marriage_timing,country=excluded.country,region=excluded.region,district=excluded.district,family_status=excluded.family_status,birthplace=excluded.birthplace,photo_url=excluded.photo_url,height_cm=excluded.height_cm,weight_kg=excluded.weight_kg,children_count=excluded.children_count,education=excluded.education,occupation=excluded.occupation,religion=excluded.religion,madhhab=excluded.madhhab,prayer=excluded.prayer,hijab=excluded.hijab,interests=excluded.interests
      returning * into saved_profile;
    if photo_changed then
      update public.dating_manual_reviews set status='superseded' where owner=p_owner and status='committed';
      update public.dating_manual_reviews set status='committed',committed_at=now(),challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null where id=v_review_id;
    end if;
    return jsonb_build_object('profile',to_jsonb(saved_profile),'status',status_text);
  end if;

  v_review_id:=(p_input->>'id')::uuid;
  if p_operation in ('admin_read','admin_decide') then
    if not is_admin then return '{"error":"NOT_FOUND"}'; end if;
    select * into row_review from public.dating_manual_reviews where id=v_review_id for update;
  else
    select * into row_review from public.dating_manual_reviews where id=v_review_id and owner=p_owner for update;
  end if;
  if not found then return '{"error":"NOT_FOUND"}'; end if;
  if row_review.status in ('committed','rejected','cancelled','superseded') then return '{"error":"REPLAY"}'; end if;
  if row_review.status='expired' then return '{"error":"EXPIRED"}'; end if;
  if row_review.expires_at<=now() then
    update public.dating_manual_reviews set status='expired',challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null where id=v_review_id;
    return '{"error":"EXPIRED"}';
  end if;
  if p_operation in ('submit','submit_preflight') then
    if row_review.status<>'issued' then return '{"error":"REPLAY"}'; end if;
    if row_review.challenge_hash is distinct from p_input->>'challenge_hash' then return '{"error":"NOT_FOUND"}'; end if;
    if p_operation='submit_preflight' then return '{"status":"ready"}'; end if;
    if p_input->>'selfie_hash'=row_review.photo_hash then return '{"error":"INVALID_INPUT"}'; end if;
    update public.dating_manual_reviews set status='pending',challenge_hash=null,selfie_cipher=p_input->>'selfie_cipher',selfie_hash=p_input->>'selfie_hash',upload_consent_at=now(),expires_at=now()+interval '24 hours' where id=v_review_id returning * into row_review;
    return jsonb_build_object('review_id',v_review_id,'status','pending','expires_at',row_review.expires_at);
  elsif p_operation='cancel' then
    if row_review.status not in ('issued','pending','approved') then return '{"error":"REPLAY"}'; end if;
    update public.dating_manual_reviews set status='cancelled',challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null where id=v_review_id;
    return '{"status":"cancelled"}';
  elsif p_operation='admin_read' then
    if row_review.status<>'pending' or row_review.photo_cipher is null or row_review.selfie_cipher is null then return '{"error":"NOT_FOUND"}'; end if;
    insert into public.dating_manual_review_audit(review_id,actor,operation,reason) values(v_review_id,p_owner,'read','manual_face_review');
    return jsonb_build_object('owner',row_review.owner,'photo_cipher',row_review.photo_cipher,'selfie_cipher',row_review.selfie_cipher,'expires_at',row_review.expires_at);
  elsif p_operation='admin_decide' then
    if row_review.status<>'pending' then return '{"error":"REPLAY"}'; end if;
    if not exists(select 1 from public.dating_manual_review_audit a where a.review_id=row_review.id and a.actor=p_owner and a.operation='read') then return '{"error":"INVALID_INPUT"}'; end if;
    status_text:=p_input->>'decision';if status_text not in ('approved','rejected') or p_input->>'reason' is null or (status_text='approved' and p_input->>'reason'<>'manual_face_match') or (status_text='rejected' and p_input->>'reason' not in ('face_mismatch','image_unclear','consent_issue','policy_rejection')) then return '{"error":"INVALID_INPUT"}'; end if;
    update public.dating_manual_reviews set status=status_text,reviewed_at=now(),reviewer=p_owner,expires_at=now()+interval '24 hours',challenge_hash=null,photo_cipher=null,selfie_cipher=null,selfie_hash=null where id=v_review_id;
    insert into public.dating_manual_review_audit(review_id,actor,operation,reason) values(v_review_id,p_owner,status_text,p_input->>'reason');
    return jsonb_build_object('review_id',v_review_id,'status',status_text);
  end if;
  return '{"error":"INVALID_INPUT"}';
exception when invalid_text_representation or datetime_field_overflow or check_violation then
  return '{"error":"INVALID_INPUT"}';
end $$;
revoke all on function public.dating_review_transition(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.dating_review_transition(text,text,jsonb) to service_role;

-- A reviewed ops migration must schedule dating_review_purge() at least every
-- 5 minutes (e.g. pg_cron if already supported). Do not enable this feature
-- until the unattended deletion job and data retention policy are verified.
commit;
