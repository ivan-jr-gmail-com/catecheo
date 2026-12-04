-- True only when the verified user is a platform admin. withUser sets
-- app.user_id and does not change role, so this is granted to catecheo_app.
-- It returns no parish data (D-012, D-028).

begin;

create or replace function app.am_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.platform_admins
    where user_id = app.current_user_id()
  )
$$;

revoke all on function app.am_platform_admin() from public;
revoke all on function app.am_platform_admin() from app_tenant, app_public;
grant execute on function app.am_platform_admin() to catecheo_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function app.am_platform_admin() from anon, authenticated;
  end if;
end
$$;

commit;
