-- Participant documents stay in the private bucket and off catechist screens (D-031, D-039).

begin;

create table tenant.documents (
  tenant_id uuid not null default app.current_tenant_id() references public.tenants (id),
  id uuid not null default gen_random_uuid(),
  participant_id uuid not null,
  type text not null check (type in ('baptism_cert', 'marriage_doc', 'other')),
  file_name text not null check (char_length(btrim(file_name)) between 1 and 120),
  storage_path text not null,
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  uploaded_by uuid,
  uploaded_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, participant_id) references tenant.participants (tenant_id, id)
);

create index documents_participant_idx on tenant.documents (tenant_id, participant_id);

select app.enforce_tenant_rls('tenant.documents');

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
    set
      public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    where id = 'participant-files';
  end if;
end $$;

commit;
