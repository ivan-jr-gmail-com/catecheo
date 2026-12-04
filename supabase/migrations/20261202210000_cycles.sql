-- A cycle is one program year. At most one current cycle per parish (D-050).
-- parish_staff lists this parish's people only when the caller is its parish admin.

begin;

create table tenant.cycles (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  year integer not null check (year between 2000 and 2100),
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  at_risk_threshold_percent integer not null default 75
    check (at_risk_threshold_percent between 1 and 100),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  constraint cycles_dates check (end_date >= start_date)
);

-- tenant_id leads the primary key, so the foreign key to tenants is indexed.
create unique index cycles_one_current
  on tenant.cycles (tenant_id)
  where is_current and archived_at is null;

create trigger cycles_updated_at
  before update on tenant.cycles
  for each row execute function app.set_updated_at();

select app.enforce_tenant_rls('tenant.cycles');

create or replace function app.parish_staff()
returns table (
  membership_id uuid,
  email text,
  first_name text,
  last_name text,
  role text,
  status text,
  group_ids uuid[]
)
language sql
stable
security definer
set search_path = pg_catalog, public, tenant
as $$
  select
    m.id,
    p.email,
    p.first_name,
    p.last_name,
    m.role,
    m.status,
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
  join public.profiles as p on p.id = m.user_id
  where m.tenant_id = app.current_tenant_id()
    and exists (
      select 1
      from tenant.memberships as admin
      where admin.tenant_id = app.current_tenant_id()
        and admin.user_id = app.current_user_id()
        and admin.role = 'parish_admin'
        and admin.status = 'active'
    )
  order by p.email
$$;

revoke all on function app.parish_staff() from public;
revoke all on function app.parish_staff() from catecheo_app, app_public;
grant execute on function app.parish_staff() to app_tenant;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function app.parish_staff() from anon, authenticated;
  end if;
end
$$;

commit;
