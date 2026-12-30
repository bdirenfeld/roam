-- 049: ignore a person (30 Dec 2026).
--
-- Test accounts, family and the owner's other accounts kept showing as stuck with a message ready. A note saying
-- IGNORE did nothing. Ignored = ignored_at is set: left out of every stuck list, count and message, by hand or by
-- Autopilot, until it is cleared. The note is untouched.
alter table public.admin_people add column if not exists ignored_at timestamptz;
alter table public.admin_people add column if not exists ignore_reason text check (char_length(ignore_reason) <= 200);
