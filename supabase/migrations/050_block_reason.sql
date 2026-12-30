-- 050: why someone was blocked (30 Dec 2026).
--
-- Junk sign-ups are decided by pattern now (everyone at one address domain, everyone who never confirmed), up to 200
-- at a time. The pattern or reason is kept on each person, so their window and the connector can say why.
alter table public.admin_people add column if not exists block_reason text check (char_length(block_reason) <= 200);
