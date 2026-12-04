-- Local and CI only. Preview and Production do not run this file.
insert into public.tenants (slug, name, status, default_locale, timezone, plan)
values
  ('demo-a', 'Demo Parish A', 'active', 'en', 'America/Chicago', 'placeholder'),
  ('demo-b', 'Demo Parish B', 'active', 'es', 'America/Chicago', 'placeholder')
on conflict (slug) do nothing;

insert into tenant.parish_settings (tenant_id, display_name)
select id, jsonb_build_object('en', name, 'es', name)
from public.tenants
where slug in ('demo-a', 'demo-b')
on conflict (tenant_id) do nothing;
