-- Paid-lookup cache hit rate (29 Nov 2026, scale brief item 3). One row per day and kind
-- ("search", "details", "route"): how many lookups the shared cache (public.find_cache) answered
-- and how many went to Google. Shown on /admin. Written only by the service role via bump_lookup.
create table if not exists public.lookup_stats (
  day    date not null default current_date,
  kind   text not null,
  hits   integer not null default 0,
  misses integer not null default 0,
  primary key (day, kind)
);
alter table public.lookup_stats enable row level security;

create or replace function public.bump_lookup(k text, hit boolean) returns void
language sql security definer set search_path = public as $$
  insert into lookup_stats (day, kind, hits, misses) values (current_date, left(k, 40), case when hit then 1 else 0 end, case when hit then 0 else 1 end)
  on conflict (day, kind) do update set hits = lookup_stats.hits + excluded.hits, misses = lookup_stats.misses + excluded.misses;
$$;
revoke all on function public.bump_lookup(text, boolean) from public, anon, authenticated;
grant execute on function public.bump_lookup(text, boolean) to service_role;
