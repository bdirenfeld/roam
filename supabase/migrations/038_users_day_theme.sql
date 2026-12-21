-- Theme setting in Profile (21 Dec 2026): the colour of the top of the day view.
-- Applied to the live database on 21 Dec 2026.
alter table public.users
  add column if not exists day_theme text not null default 'navy'
  check (day_theme in ('navy', 'white'));
