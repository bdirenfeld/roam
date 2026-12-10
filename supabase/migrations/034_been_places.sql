create table if not exists public.been_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  year int,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists been_places_user_idx on public.been_places(user_id);
alter table public.been_places enable row level security;
create policy been_select_own on public.been_places for select using ((select auth.uid()) = user_id);
create policy been_insert_own on public.been_places for insert with check ((select auth.uid()) = user_id);
create policy been_update_own on public.been_places for update using ((select auth.uid()) = user_id);
create policy been_delete_own on public.been_places for delete using ((select auth.uid()) = user_id);
