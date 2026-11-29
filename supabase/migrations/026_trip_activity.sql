-- Trip activity log and undo (29 Nov 2026, "scale fixes before strangers arrive" brief, item 2).
--
-- Strangers' AIs hold write access through the connector, so every create, change and delete on a
-- trip's cards, days and deadlines is written here by a trigger, whoever made it: the app (a signed-in
-- person, auth.uid()), the connector (service role, tagged by request headers the MCP route sets:
-- x-roam-source = mcp, x-roam-actor = the user, x-roam-client = the OAuth client), or the system.
-- `before` holds the old row, so a card removed by any path can be put back (restore_card).
--
-- No foreign key to trips on purpose: a card deleted while its trip is being deleted would fail the
-- insert. The trigger skips a trip that no longer exists, and RLS reads through trips.

create table if not exists public.trip_activity (
  id          bigint generated always as identity primary key,
  trip_id     uuid not null,
  entity      text not null check (entity in ('card', 'day', 'deadline')),
  entity_id   uuid not null,
  action      text not null check (action in ('create', 'update', 'remove', 'restore', 'delete')),
  source      text not null check (source in ('app', 'mcp', 'system')),
  actor_id    uuid,
  client_id   text,
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists trip_activity_trip_idx on public.trip_activity (trip_id, created_at desc);
create index if not exists trip_activity_entity_idx on public.trip_activity (entity_id, created_at desc);

alter table public.trip_activity enable row level security;
drop policy if exists "trip_activity owner reads" on public.trip_activity;
create policy "trip_activity owner reads" on public.trip_activity
  for select using (exists (select 1 from public.trips t where t.id = trip_activity.trip_id and t.user_id = auth.uid()));

create or replace function public.log_trip_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  hdr json := nullif(current_setting('request.headers', true), '')::json;
  src text := coalesce(hdr->>'x-roam-source', '');
  actor uuid := auth.uid();
  trip uuid;
  ent text := case tg_table_name when 'cards' then 'card' when 'days' then 'day' else 'deadline' end;
  act text;
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  trip := coalesce((new_j->>'trip_id')::uuid, (old_j->>'trip_id')::uuid);
  if trip is null or not exists (select 1 from trips where id = trip) then return null; end if;
  if tg_op = 'UPDATE' and old_j = new_j then return null; end if;

  if tg_op = 'INSERT' then act := 'create';
  elsif tg_op = 'DELETE' then act := 'delete';
  elsif ent = 'card' and coalesce((old_j->>'archived')::boolean, false) = false and coalesce((new_j->>'archived')::boolean, false) = true then act := 'remove';
  elsif ent = 'card' and coalesce((old_j->>'archived')::boolean, false) = true and coalesce((new_j->>'archived')::boolean, false) = false then act := 'restore';
  else act := 'update';
  end if;

  if actor is null and src = 'mcp' then
    begin actor := (hdr->>'x-roam-actor')::uuid; exception when others then actor := null; end;
  end if;

  insert into trip_activity (trip_id, entity, entity_id, action, source, actor_id, client_id, before, after)
  values (
    trip, ent, coalesce((new_j->>'id')::uuid, (old_j->>'id')::uuid), act,
    case when src = 'mcp' then 'mcp' when auth.uid() is not null then 'app' else 'system' end,
    actor, case when src = 'mcp' then left(hdr->>'x-roam-client', 100) end,
    old_j, new_j
  );
  return null;
exception when others then
  -- The log must never block the edit it records.
  raise warning 'trip_activity: %', sqlerrm;
  return null;
end $$;

revoke all on function public.log_trip_activity() from public, anon, authenticated;

drop trigger if exists cards_activity on public.cards;
create trigger cards_activity after insert or update or delete on public.cards
  for each row execute function public.log_trip_activity();
drop trigger if exists days_activity on public.days;
create trigger days_activity after insert or update or delete on public.days
  for each row execute function public.log_trip_activity();
drop trigger if exists trip_deadlines_activity on public.trip_deadlines;
create trigger trip_deadlines_activity after insert or update or delete on public.trip_deadlines
  for each row execute function public.log_trip_activity();
