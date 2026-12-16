create table if not exists public.vibe_ai_drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post', 'story', 'ad_material', 'collaboration')),
  status text not null default 'pending'
    check (status in ('draft', 'pending', 'publishing', 'published', 'cancelled', 'failed')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists vibe_ai_drafts_status_created_at_idx
  on public.vibe_ai_drafts (status, created_at desc);

alter table public.vibe_ai_drafts enable row level security;
revoke all on public.vibe_ai_drafts from anon, authenticated;
grant all on public.vibe_ai_drafts to service_role;
