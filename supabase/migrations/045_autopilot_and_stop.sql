-- 045: Autopilot and "stop emails" (25 Dec 2026).
-- 1. One switch for the admin: on, Roam sends the ready messages itself once a day (api/cron/autopilot).
-- 2. Someone who pressed "Stop emails from Roam" in an email is never emailed again.
-- Both are read and written by the server only.
begin;

create table if not exists public.admin_settings (
  key text primary key check (char_length(key) between 1 and 40),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security;
revoke all on public.admin_settings from anon, authenticated;

alter table public.admin_people add column if not exists no_email_at timestamptz;

commit;
