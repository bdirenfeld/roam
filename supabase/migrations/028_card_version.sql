-- Write conflicts instead of silent overwrites (29 Nov 2026, scale brief item 4).
-- Every change to a card raises its version, whoever makes it (the app, the connector, a guest).
-- The connector's update_card / remove_card take the version the AI last read and refuse when the
-- card has moved on since, so a stale write fails with a conflict instead of eating someone's edit.
alter table public.cards add column if not exists version integer not null default 1;

create or replace function public.bump_card_version() returns trigger
language plpgsql set search_path = public as $$
begin
  if to_jsonb(new) - 'version' is distinct from to_jsonb(old) - 'version' then
    new.version := old.version + 1;
  end if;
  return new;
end $$;

drop trigger if exists cards_version on public.cards;
create trigger cards_version before update on public.cards
  for each row execute function public.bump_card_version();
