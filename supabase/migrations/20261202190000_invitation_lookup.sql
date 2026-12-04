-- Whether an email already belongs to the current parish. withTenant sets the
-- tenant and then switches to app_tenant, so this is granted to that role only.
-- Accepting a token does not use it: the token is resolved on the privileged
-- connection, before a parish is known.

begin;

create or replace function app.membership_status_for_email(p_email text)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public, tenant
as $$
  select m.status
  from tenant.memberships as m
  join public.profiles as p on p.id = m.user_id
  where m.tenant_id = app.current_tenant_id()
    and lower(p.email) = lower(btrim(p_email))
  limit 1
$$;

revoke all on function app.membership_status_for_email(text) from public;
revoke all on function app.membership_status_for_email(text) from app_public;
grant execute on function app.membership_status_for_email(text) to app_tenant;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function app.membership_status_for_email(text) from anon, authenticated;
  end if;
end
$$;

commit;
