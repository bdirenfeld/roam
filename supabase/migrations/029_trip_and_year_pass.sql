-- Pricing: one free journey, then C$29.95 a journey or C$70 for every journey for a year (30 Nov 2026,
-- Brennan: "first trip is free, second trip is 29.95, one time 12 months, CAD, keep unlimited for people
-- who already paid $5"). Replaces the one-time C$5 unlock of migration 021 for new buyers.
--
--   has_paid      the old C$5 unlock: unlimited, forever (kept for those who bought it)
--   trip_credits  journeys bought one at a time: the allowance is 1 free + trip_credits
--   pass_until    the year pass: any number of new journeys until this moment
--
-- All three are written only by the service role (Stripe's webhook and /checkout/success), through
-- apply_purchase, which records the Checkout session so the webhook and the success page together
-- count a payment once.

alter table public.users add column if not exists trip_credits integer not null default 0;
alter table public.users add column if not exists pass_until timestamptz;

create or replace function public.guard_has_paid() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      new.has_paid := false;
      new.trip_credits := 0;
      new.pass_until := null;
    else
      new.has_paid := old.has_paid;
      new.trip_credits := old.trip_credits;
      new.pass_until := old.pass_until;
    end if;
  end if;
  return new;
end $$;

create table if not exists public.purchases (
  session_id  text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  plan        text not null check (plan in ('trip', 'year')),
  amount      integer,
  currency    text,
  created_at  timestamptz not null default now()
);
alter table public.purchases enable row level security;
drop policy if exists "purchases own read" on public.purchases;
create policy "purchases own read" on public.purchases for select using (user_id = auth.uid());

-- Count a paid Checkout session once: a journey credit, or a year from now (or from the end of a pass
-- still running). Returns true the first time, false on a repeat.
create or replace function public.apply_purchase(p_session text, p_user uuid, p_plan text, p_amount integer, p_currency text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare inserted integer;
begin
  insert into purchases (session_id, user_id, plan, amount, currency) values (p_session, p_user, p_plan, p_amount, p_currency)
  on conflict (session_id) do nothing;
  get diagnostics inserted = row_count;
  if inserted = 0 then return false; end if;
  insert into users (id) values (p_user) on conflict (id) do nothing;
  if p_plan = 'year' then
    update users set pass_until = greatest(coalesce(pass_until, now()), now()) + interval '1 year' where id = p_user;
  else
    update users set trip_credits = trip_credits + 1 where id = p_user;
  end if;
  return true;
end $$;
revoke all on function public.apply_purchase(text, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.apply_purchase(text, uuid, text, integer, text) to service_role;

create or replace function public.enforce_journey_allowance() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  u record;
  owned integer;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if new.title = 'Sample trip — look around' then
    return new;
  end if;

  select coalesce(x.has_paid, false) as has_paid, coalesce(x.trip_credits, 0) as credits, x.pass_until
    into u from public.users x where x.id = new.user_id;
  if coalesce(u.has_paid, false) or (u.pass_until is not null and u.pass_until > now()) then
    return new;
  end if;

  select count(*) into owned
    from public.trips t
   where t.user_id = new.user_id
     and t.title is distinct from 'Sample trip — look around';

  if owned >= 1 + coalesce(u.credits, 0) then
    raise exception 'PAYMENT_REQUIRED: the first journey is free; a pass is at /pass'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
