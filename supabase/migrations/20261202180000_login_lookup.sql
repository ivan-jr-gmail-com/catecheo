-- Narrow lookups for the signed-in person. The server sets app.user_id only after
-- getClaims() has verified the session. These functions are not granted to browser roles.

begin;

create or replace function app.my_profile()
returns table (
  email text,
  locale text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select p.email, p.locale
  from public.profiles as p
  where p.id = app.current_user_id()
$$;

create or replace function app.my_parishes()
returns table (
  tenant_id uuid,
  slug text,
  name text,
  membership_id uuid,
  role text
)
language sql
stable
security definer
set search_path = pg_catalog, public, tenant
as $$
  select t.id, t.slug, t.name, m.id, m.role
  from tenant.memberships as m
  join public.tenants as t on t.id = m.tenant_id
  where m.user_id = app.current_user_id()
    and m.status = 'active'
    and t.status in ('active', 'suspended')
  order by t.name
$$;

create or replace function app.my_membership(p_tenant_id uuid)
returns table (
  membership_id uuid,
  role text,
  group_ids uuid[]
)
language sql
stable
security definer
set search_path = pg_catalog, public, tenant
as $$
  select
    m.id,
    m.role,
    coalesce(
      array(
        select ga.group_id
        from tenant.group_assignments as ga
        where ga.tenant_id = m.tenant_id
          and ga.membership_id = m.id
        order by ga.group_id
      ),
      '{}'::uuid[]
    )
  from tenant.memberships as m
  where m.tenant_id = p_tenant_id
    and m.user_id = app.current_user_id()
    and m.status = 'active'
$$;

revoke all on function app.my_profile() from public;
revoke all on function app.my_parishes() from public;
revoke all on function app.my_membership(uuid) from public;
grant execute on function app.my_profile() to catecheo_app;
grant execute on function app.my_parishes() to catecheo_app;
grant execute on function app.my_membership(uuid) to catecheo_app;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function app.my_profile() from anon, authenticated;
    revoke all on function app.my_parishes() from anon, authenticated;
    revoke all on function app.my_membership(uuid) from anon, authenticated;
  end if;
end
$$;

commit;
