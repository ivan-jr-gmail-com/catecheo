-- Foundation: roles, tenant wrapper, forced RLS, audit log, and the first tables.
-- Roles have no password here. Local and CI set one outside this file; Preview and
-- Production set theirs in the password manager (D-034, D-069).

commit;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'catecheo_app') then
    create role catecheo_app
      login
      noinherit
      nosuperuser
      nobypassrls
      nocreatedb
      nocreaterole
      noreplication;
  end if;

  if not exists (select 1 from pg_roles where rolname = 'app_tenant') then
    create role app_tenant
      nologin
      nosuperuser
      nobypassrls
      nocreatedb
      nocreaterole
      noreplication;
  end if;

  if not exists (select 1 from pg_roles where rolname = 'app_public') then
    create role app_public
      nologin
      nosuperuser
      nobypassrls
      nocreatedb
      nocreaterole
      noreplication;
  end if;
end
$$;

-- The local owner is not a superuser, so this only changes attributes it is allowed to change.
alter role catecheo_app with login noinherit;
alter role app_tenant with nologin;
alter role app_public with nologin;

grant app_tenant to catecheo_app;
grant app_public to catecheo_app;

do $$
begin
  execute format('grant connect on database %I to catecheo_app', current_database());
end
$$;

commit;

begin;

create schema if not exists app;
create schema if not exists tenant;

revoke all on schema app from public;
revoke all on schema tenant from public;
grant usage on schema app to catecheo_app, app_tenant, app_public;
grant usage on schema tenant to app_tenant, app_public;

alter role catecheo_app set search_path = public, tenant, app;
alter role app_tenant set search_path = tenant, public, app;
alter role app_public set search_path = tenant, public, app;

-- Session values set by withTenant / withPublicTenant. Null when unset, so RLS matches nothing.
create or replace function app.current_tenant_id()
returns uuid
language sql
stable
set search_path = pg_catalog
as $$
  select nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

create or replace function app.current_user_id()
returns uuid
language sql
stable
set search_path = pg_catalog
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app.current_role()
returns text
language sql
stable
set search_path = pg_catalog
as $$
  select nullif(current_setting('app.role', true), '')
$$;

create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create or replace function app.stamp_audit_event()
returns trigger
language plpgsql
set search_path = pg_catalog, app
as $$
declare
  tid uuid := app.current_tenant_id();
  uid uuid := app.current_user_id();
begin
  if tid is not null then
    new.tenant_id := tid;
  end if;
  if uid is not null then
    new.actor_user_id := uid;
  end if;
  new.created_at := now();
  return new;
end
$$;

-- Called by later migrations. Not granted to runtime roles.
create or replace function app.enforce_tenant_rls(p_table regclass)
returns void
language plpgsql
set search_path = pg_catalog, app
as $$
begin
  execute format('alter table %s enable row level security', p_table);
  execute format('alter table %s force row level security', p_table);
  execute format(
    'create policy tenant_isolation on %s for all using (tenant_id = app.current_tenant_id()) with check (tenant_id = app.current_tenant_id())',
    p_table
  );
  execute format('revoke all on table %s from public', p_table);
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute format('revoke all on table %s from anon, authenticated', p_table);
  end if;
  execute format(
    'grant select, insert, update, delete on table %s to app_tenant',
    p_table
  );
end
$$;

create table public.dioceses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger dioceses_updated_at
  before update on public.dioceses
  for each row execute function app.set_updated_at();

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null check (char_length(btrim(name)) > 0),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  diocese_id uuid references public.dioceses (id),
  default_locale text not null default 'en' check (default_locale in ('en', 'es')),
  timezone text not null,
  plan text not null default 'placeholder',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenants_slug_unique unique (slug),
  constraint tenants_slug_format check (
    slug ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'
    and slug not in (
      'www', 'app', 'admin', 'api', 'docs', 'mail', 'status',
      'st-bart', 'local', 'preview', 'send'
    )
  )
);

create trigger tenants_updated_at
  before update on public.tenants
  for each row execute function app.set_updated_at();

create table public.profiles (
  id uuid primary key,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  locale text not null default 'en' check (locale in ('en', 'es')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_email_unique unique (email)
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function app.set_updated_at();

-- Present on Supabase. Plain Postgres (CI) has no auth schema; login adds nothing extra there.
do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'auth' and table_name = 'users'
  ) then
    alter table public.profiles
      add constraint profiles_id_fkey foreign key (id) references auth.users (id);
  end if;
end
$$;

create table public.platform_admins (
  user_id uuid primary key references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.support_grants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id),
  granted_by uuid not null references public.profiles (id),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index support_grants_tenant_id_idx on public.support_grants (tenant_id);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id),
  actor_user_id uuid references public.profiles (id),
  action text not null check (char_length(btrim(action)) > 0),
  entity text not null check (char_length(btrim(entity)) > 0),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_events_tenant_created_idx
  on public.audit_events (tenant_id, created_at);

create trigger audit_events_stamp
  before insert on public.audit_events
  for each row execute function app.stamp_audit_event();

-- Narrow parish lookup. Returns public fields only; archived parishes stay unknown (D-033).
create or replace function app.lookup_parish(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  timezone text,
  default_locale text,
  status text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select t.id, t.slug, t.name, t.timezone, t.default_locale, t.status
  from public.tenants as t
  where t.slug = p_slug
    and t.status in ('active', 'suspended')
$$;

create table tenant.parish_settings (
  tenant_id uuid primary key default app.current_tenant_id() references public.tenants (id),
  display_name jsonb not null default '{}'::jsonb,
  logo_path text,
  primary_color text,
  contact_email text,
  contact_phone text,
  address text,
  website text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger parish_settings_updated_at
  before update on tenant.parish_settings
  for each row execute function app.set_updated_at();

create table tenant.memberships (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  role text not null check (role in ('parish_admin', 'coordinator', 'catechist')),
  status text not null default 'active' check (status in ('active', 'disabled')),
  team_bio text,
  team_photo_path text,
  team_published boolean not null default false,
  badge_printed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, user_id)
);

create trigger memberships_updated_at
  before update on tenant.memberships
  for each row execute function app.set_updated_at();

create table tenant.groups (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  name jsonb not null,
  language text not null check (language in ('en', 'es')),
  color text,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id)
);

create trigger groups_updated_at
  before update on tenant.groups
  for each row execute function app.set_updated_at();

create table tenant.group_assignments (
  tenant_id uuid not null default app.current_tenant_id(),
  membership_id uuid not null,
  group_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, membership_id, group_id),
  foreign key (tenant_id, membership_id) references tenant.memberships (tenant_id, id),
  foreign key (tenant_id, group_id) references tenant.groups (tenant_id, id)
);

create table tenant.invitations (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  email text not null check (char_length(btrim(email)) > 0),
  role text not null check (role in ('parish_admin', 'coordinator', 'catechist')),
  group_ids uuid[] not null default '{}',
  token_hash text not null check (char_length(token_hash) > 0),
  expires_at timestamptz not null,
  invited_by uuid not null references public.profiles (id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  -- Accepting a token happens before the tenant is known, on the privileged connection.
  unique (token_hash)
);

create index invitations_tenant_email_idx on tenant.invitations (tenant_id, email);

create trigger invitations_updated_at
  before update on tenant.invitations
  for each row execute function app.set_updated_at();

create or replace function tenant.invitations_groups_same_tenant()
returns trigger
language plpgsql
set search_path = pg_catalog, tenant
as $$
begin
  if exists (
    select 1
    from unnest(new.group_ids) as group_id
    where not exists (
      select 1
      from tenant.groups as parish_group
      where parish_group.id = group_id
        and parish_group.tenant_id = new.tenant_id
    )
  ) then
    raise exception 'invitation group is not in this parish'
      using errcode = '23503';
  end if;
  return new;
end
$$;

create trigger invitations_groups_same_tenant
  before insert or update on tenant.invitations
  for each row execute function tenant.invitations_groups_same_tenant();

select app.enforce_tenant_rls('tenant.parish_settings');
select app.enforce_tenant_rls('tenant.memberships');
select app.enforce_tenant_rls('tenant.groups');
select app.enforce_tenant_rls('tenant.group_assignments');
select app.enforce_tenant_rls('tenant.invitations');

revoke all on table
  public.dioceses,
  public.tenants,
  public.profiles,
  public.platform_admins,
  public.support_grants,
  public.audit_events
from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on table
      public.dioceses,
      public.tenants,
      public.profiles,
      public.platform_admins,
      public.support_grants,
      public.audit_events
    from anon, authenticated;
  end if;
end
$$;

-- Append-only (D-042). Runtime may insert; it cannot read, change, or delete.
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

create policy audit_insert on public.audit_events
  for insert
  with check (tenant_id = app.current_tenant_id());

grant insert on table public.audit_events to app_tenant;

revoke all on all functions in schema app from public;
grant execute on all functions in schema app to app_tenant, app_public;
grant execute on function tenant.invitations_groups_same_tenant() to app_tenant;
revoke all on function app.lookup_parish(text) from app_tenant, app_public;
revoke all on function app.enforce_tenant_rls(regclass) from app_tenant, app_public;
grant execute on function app.lookup_parish(text) to catecheo_app;

commit;
