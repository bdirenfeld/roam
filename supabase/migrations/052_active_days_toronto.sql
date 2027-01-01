-- 1 Jan 2027. The Dashboard said "2 active today" for two people who had last been in Roam the evening before.
-- admin_snapshot() stamped three of a person's "active" days on London time (UTC): the day they opened Roam,
-- the day they changed a stop and the day they signed in. After 7 pm in Toronto that is already tomorrow.
-- The admin's "today" and a person's activity are on Toronto time, so these are now too.
-- api_usage keeps only a UTC day, so it counts only for the days before app_opens began (24 Dec 2026).
-- The function is edited in place, so nothing else in it can drift from what is live; it refuses if the lines aren't found.
do $$
declare
  d text := pg_get_functiondef('public.admin_snapshot()'::regprocedure);
  was text := $was$    select user_id, day from app_opens
    union select user_id, day from api_usage
    union select actor_id, (created_at at time zone 'utc')::date from trip_activity where actor_id is not null$was$;
  now_ text := $now$    select user_id, coalesce((last_at at time zone 'America/Toronto')::date, day) as day from app_opens
    union select user_id, day from api_usage where day < date '2026-12-25'
    union select actor_id, (created_at at time zone 'America/Toronto')::date from trip_activity where actor_id is not null$now$;
  was2 text := $w$union select id, (last_sign_in_at at time zone 'utc')::date from auth.users$w$;
  now2 text := $n$union select id, (last_sign_in_at at time zone 'America/Toronto')::date from auth.users$n$;
begin
  if position(was in d) = 0 or position(was2 in d) = 0 then raise exception 'admin_snapshot: the lines to change were not found'; end if;
  execute replace(replace(d, was, now_), was2, now2);
end $$;
