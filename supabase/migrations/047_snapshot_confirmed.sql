-- The admin page can tell "signed up, email not confirmed" from "confirmed and never signed in" (28 Dec 2026).
-- admin_snapshot's people gain 'confirmed'. Applied to the live project on 28 Dec 2026.
do $$
declare def text;
begin
  select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'admin_snapshot';
  if def is null then raise exception 'admin_snapshot not found'; end if;
  if position('''confirmed''' in def) = 0 then
    if position('''in'', u.last_sign_in_at is not null,' in def) = 0 then raise exception 'anchor not found'; end if;
    def := replace(def, '''in'', u.last_sign_in_at is not null,', '''in'', u.last_sign_in_at is not null, ''confirmed'', u.email_confirmed_at is not null,');
    execute def;
  end if;
end $$;
