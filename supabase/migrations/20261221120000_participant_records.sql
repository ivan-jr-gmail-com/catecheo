-- Sacramental and pastoral records stay off the person row. Catechist screens do not read them (D-031, D-038).

begin;

create table tenant.participant_sacraments (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  participant_id uuid not null,
  is_baptized boolean not null default false,
  baptism_type text not null default 'none'
    check (baptism_type in ('none', 'catholic', 'other_valid', 'other_unverified')),
  baptism_denomination text not null default '',
  baptism_date date,
  baptism_parish text not null default '',
  baptism_proof_status text not null default 'none'
    check (baptism_proof_status in ('none', 'certificate', 'letter', 'other')),
  has_first_communion boolean not null default false,
  has_confirmation boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, participant_id),
  foreign key (tenant_id, participant_id) references tenant.participants (tenant_id, id)
);

create trigger participant_sacraments_updated_at
  before update on tenant.participant_sacraments
  for each row execute function app.set_updated_at();

create table tenant.participant_pastoral (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  participant_id uuid not null,
  marital_status text not null default 'single'
    check (marital_status in ('single', 'married', 'separated', 'divorced', 'widowed')),
  spouse_name text not null default '',
  married_to_catholic boolean,
  marriage_officiant text not null default 'unknown'
    check (marriage_officiant in ('priest', 'deacon', 'other', 'unknown')),
  had_prior_marriage boolean not null default false,
  spouse_had_prior_marriage boolean not null default false,
  annulment_status text not null default 'none'
    check (annulment_status in ('none', 'pending', 'granted')),
  marriage_cert_received boolean not null default false,
  cohabiting boolean,
  canonical_review_status text not null default 'not_reviewed'
    check (canonical_review_status in ('not_reviewed', 'referred', 'convalidation_scheduled', 'resolved')),
  has_children boolean,
  children_notes text not null default '',
  pastoral_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, participant_id),
  foreign key (tenant_id, participant_id) references tenant.participants (tenant_id, id)
);

create trigger participant_pastoral_updated_at
  before update on tenant.participant_pastoral
  for each row execute function app.set_updated_at();

select app.enforce_tenant_rls('tenant.participant_sacraments');
select app.enforce_tenant_rls('tenant.participant_pastoral');

commit;
