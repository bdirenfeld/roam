-- 051: emails to people who don't have Roam yet (30 Dec 2026).
--
-- One row per address, ever: who was written to, what it said, which wave, and whether they asked not to be written
-- to again. An address is written to once. Only the service role reads or writes it.
create table if not exists public.admin_outreach (
  email text primary key check (email = lower(email) and char_length(email) <= 254),
  name text check (char_length(name) <= 100),
  subject text check (char_length(subject) <= 200),
  body text check (char_length(body) <= 6000),
  wave text check (char_length(wave) <= 60),
  status text not null default 'sent' check (status in ('sending', 'sent', 'never')),
  sent_at timestamptz,
  sent_by uuid,
  opted_out_at timestamptz,
  opted_out_why text check (char_length(opted_out_why) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists admin_outreach_wave_idx on public.admin_outreach (wave, sent_at desc);
alter table public.admin_outreach enable row level security;
revoke all on public.admin_outreach from anon, authenticated;
