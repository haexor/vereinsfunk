begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- specs/009: Wer Admin nur ueber Zusaetze ist, muss die Zuteilungen seines Bereichs lesen koennen.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('c9000000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated', 'u' || n || '@pgtap-lesen.local', '', '{}', '{}', now(), now()
from generate_series(1, 4) as n;
insert into public.organizations (id, name, slug) values ('c9000000-1000-4000-8000-000000000001', 'PGTAP Lesen', 'pgtap-lesen');
insert into public.departments (id, organization_id, name, slug) values ('c9000000-1100-4000-8000-000000000001', 'c9000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values
  ('c9000000-1000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000001', 'social_manager', array['member.invite','member.remove']),
  ('c9000000-1000-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000002', 'billing_admin', '{}');
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values
  ('c9000000-1000-4000-8000-000000000001', 'c9000000-1100-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000003', 'editor', array['member.invite','member.remove']),
  ('c9000000-1000-4000-8000-000000000001', 'c9000000-1100-4000-8000-000000000001', 'c9000000-0000-4000-8000-000000000004', 'contributor', '{}');

set local role authenticated;

select set_config('request.jwt.claim.sub', 'c9000000-0000-4000-8000-000000000001', true);
select is((select count(*)::int from public.organization_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 2, 'club admin by addition reads the club assignments');
select is((select count(*)::int from public.department_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 2, 'club admin by addition reads the department assignments');

select set_config('request.jwt.claim.sub', 'c9000000-0000-4000-8000-000000000003', true);
select is((select count(*)::int from public.department_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 2, 'department admin by addition reads the department assignments');
select is((select count(*)::int from public.organization_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 0, 'department admin does not read the club assignments');

select set_config('request.jwt.claim.sub', 'c9000000-0000-4000-8000-000000000004', true);
select is((select count(*)::int from public.department_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 1, 'without the admin pair only the own assignment is visible');
select is((select count(*)::int from public.organization_memberships where organization_id = 'c9000000-1000-4000-8000-000000000001'), 0, 'and no club assignment');

select * from finish();
rollback;
