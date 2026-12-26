-- 046: bounced emails (25 Dec 2026).
-- The mail service's own id for each email, so the daily run can ask what became of it, and what it answered.
-- A person whose email bounced, or who marked one as spam, is never emailed again.
begin;
alter table public.admin_messages add column if not exists mail_id text, add column if not exists mail_status text;
alter table public.admin_people add column if not exists bounced_at timestamptz;
commit;
