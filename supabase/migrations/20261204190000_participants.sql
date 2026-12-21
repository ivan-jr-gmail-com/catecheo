-- A person belongs to the parish. Each cycle is a separate enrollment in one group (D-049).

begin;

create table tenant.participants (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  first_name text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name text not null check (char_length(btrim(last_name)) between 1 and 80),
  preferred_name text not null default '',
  email text not null default '',
  phone text not null default '',
  preferred_language text not null default 'en' check (preferred_language in ('en', 'es')),
  date_of_birth date,
  source text not null default 'manual' check (source in ('manual', 'registration', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  constraint participants_birth check (
    date_of_birth is null
    or (date_of_birth >= date '1900-01-01' and date_of_birth <= current_date)
  )
);

create trigger participants_updated_at
  before update on tenant.participants
  for each row execute function app.set_updated_at();

create table tenant.enrollments (
  tenant_id uuid not null default app.current_tenant_id(),
  id uuid not null default gen_random_uuid(),
  participant_id uuid not null,
  cycle_id uuid not null,
  group_id uuid not null,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'withdrawn', 'completed')),
  enrolled_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, participant_id, cycle_id),
  foreign key (tenant_id, participant_id) references tenant.participants (tenant_id, id),
  foreign key (tenant_id, cycle_id) references tenant.cycles (tenant_id, id),
  foreign key (tenant_id, group_id) references tenant.groups (tenant_id, id)
);

create index enrollments_group_idx on tenant.enrollments (tenant_id, group_id);

create trigger enrollments_updated_at
  before update on tenant.enrollments
  for each row execute function app.set_updated_at();

select app.enforce_tenant_rls('tenant.participants');
select app.enforce_tenant_rls('tenant.enrollments');

commit;
