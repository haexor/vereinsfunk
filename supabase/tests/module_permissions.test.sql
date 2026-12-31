begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- specs/008-module-permissions: Rolle als Vorlage mit Zusaetzen und Abzuegen.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'u1@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'u2@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'u3@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'u4@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'u5@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'u6@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'u7@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'u8@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000009', 'authenticated', 'authenticated', 'u9@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000010', 'authenticated', 'authenticated', 'u10@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'u11@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'u12@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000013', 'authenticated', 'authenticated', 'u13@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000014', 'authenticated', 'authenticated', 'u14@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000015', 'authenticated', 'authenticated', 'u15@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000021', 'authenticated', 'authenticated', 'u21@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000022', 'authenticated', 'authenticated', 'u22@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000023', 'authenticated', 'authenticated', 'u23@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000024', 'authenticated', 'authenticated', 'u24@pgtap-rechte.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8000000-0000-4000-8000-000000000025', 'authenticated', 'authenticated', 'u25@pgtap-rechte.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values ('c8000000-1000-4000-8000-000000000001', 'PGTAP Rechte', 'pgtap-rechte');
insert into public.departments (id, organization_id, name, slug) values ('c8000000-1100-4000-8000-000000000001', 'c8000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values ('c8000000-1200-4000-8000-000000000001', 'c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'Erste');
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'organization_owner', '{}'::text[]);
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000002', 'organization_admin', '{}'::text[]);
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000003', 'social_manager', '{}'::text[]);
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000004', 'billing_admin', '{}'::text[]);
insert into public.organization_memberships (organization_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000005', 'organization_viewer', '{}'::text[]);
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000006', 'department_admin', '{}'::text[]);
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000007', 'editor', '{}'::text[]);
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000008', 'approver', '{}'::text[]);
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000009', 'contributor', '{}'::text[]);
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000010', 'viewer', '{}'::text[]);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000011', 'team_manager', array['member.invite','member.remove']::text[]);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000012', 'team_manager', '{}'::text[]);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000013', 'contributor', '{}'::text[]);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000014', 'viewer', '{}'::text[]);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000015', 'player', '{}'::text[]);

select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_organization_permission('c8000000-1000-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','billing.manage','player.invite']::text[]) p), 'matrix: organization_owner (organization)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000002', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_organization_permission('c8000000-1000-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite']::text[]) p), 'matrix: organization_admin (organization)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000003', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_organization_permission('c8000000-1000-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','post.approve','post.create','post.edit','post.publish','post.submit','social_account.manage']::text[]) p), 'matrix: social_manager (organization)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000004', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_organization_permission('c8000000-1000-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','billing.manage']::text[]) p), 'matrix: billing_admin (organization)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000005', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_organization_permission('c8000000-1000-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view']::text[]) p), 'matrix: organization_viewer (organization)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000006', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_department_permission('c8000000-1100-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','brand.manage','consent.manage','department.manage','directory.read','event.manage','fixture.manage','integration.manage','matchspace.delete','matchspace.manage','matchspace.view','member.invite','member.remove','playerboard.manage','post.approve','post.create','post.edit','post.publish','post.submit','social_account.manage','team.manage','training.manage','training.view','player.invite']::text[]) p), 'matrix: department_admin (department)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000007', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_department_permission('c8000000-1100-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','post.create','post.edit','post.submit']::text[]) p), 'matrix: editor (department)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000008', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_department_permission('c8000000-1100-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','post.approve']::text[]) p), 'matrix: approver (department)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000009', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_department_permission('c8000000-1100-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['post.create','post.submit']::text[]) p), 'matrix: contributor (department)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000010', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_department_permission('c8000000-1100-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view']::text[]) p), 'matrix: viewer (department)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000011', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_team_permission('c8000000-1200-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','brand.manage','directory.read','event.manage','fixture.manage','matchspace.delete','matchspace.manage','matchspace.view','member.invite','member.remove','playerboard.manage','post.create','post.edit','post.submit','training.manage','training.view','player.invite']::text[]) p), 'matrix: team_manager als Mannschaftsadmin (team)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000012', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_team_permission('c8000000-1200-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view','brand.manage','directory.read','event.manage','fixture.manage','matchspace.delete','matchspace.manage','matchspace.view','playerboard.manage','post.create','post.edit','post.submit','training.manage','training.view','player.invite']::text[]) p), 'matrix: team_manager (team)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000013', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_team_permission('c8000000-1200-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['post.create','post.submit']::text[]) p), 'matrix: contributor (team)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000014', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_team_permission('c8000000-1200-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['analytics.view']::text[]) p), 'matrix: viewer (team)');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000015', true);
select is((select array_agg(p order by p) from unnest(array['organization.manage','department.manage','team.manage','member.invite','member.remove','player.invite','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']::text[]) p where authz.has_team_permission('c8000000-1200-4000-8000-000000000001', p)), (select array_agg(p order by p) from unnest(array['matchspace.view','training.view']::text[]) p), 'matrix: player (team)');
-- Spieler 21 und die Kennungen, mit denen die folgenden Faelle arbeiten.
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000021', 'player');
create temp table ids as
  select 'spieler' as name, id from public.team_memberships where user_id = 'c8000000-0000-4000-8000-000000000021'
  union all select 'abrechnung', id from public.organization_memberships where user_id = 'c8000000-0000-4000-8000-000000000004'
  union all select 'inhaber', id from public.organization_memberships where user_id = 'c8000000-0000-4000-8000-000000000001'
  union all select 'trainer', id from public.team_memberships where user_id = 'c8000000-0000-4000-8000-000000000012';
grant select on ids to authenticated;
-- Niemand schreibt die Abweichungen an der Datenbankfunktion vorbei.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select throws_ok($$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000025', 'player', array['member.invite','member.remove'])$$, '42501', null, 'added_permissions cannot be inserted directly');
-- Mannschaftsadmin: nur, was er selbst hat.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000011', true);
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['post.approve']::text[], '{}'::text[], '{}'::text[], '{}'::text[])$$, 'P0001', 'insufficient_permission', 'a team admin cannot grant what it lacks');
select lives_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['training.manage']::text[], '{}'::text[], '{}'::text[], '{}'::text[])$$, 'a team admin grants a permission it holds');
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), '{}'::text[], '{}'::text[], '{}'::text[], '{}'::text[])$$, 'P0001', 'conflict', 'stale expectations are rejected');
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['member.invite']::text[], '{}'::text[], array['training.manage']::text[], '{}'::text[])$$, 'P0001', 'invalid_adjustment', 'the admin pair cannot be split');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000021', true);
select ok(authz.has_team_permission('c8000000-1200-4000-8000-000000000001', 'training.manage'), 'the addition takes effect');
select is(authz.membership_scopes() #> '{0,departments,0,teams,0,roles,0}', jsonb_build_object('role', 'player', 'added', array['training.manage'], 'removed', array[]::text[]), 'membership_scopes reports the adjustment');
-- Abzug.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000011', true);
select lives_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['training.manage']::text[], array['matchspace.view']::text[], array['training.manage']::text[], '{}'::text[])$$, 'a permission of the template is removed');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000021', true);
select ok(not authz.has_team_permission('c8000000-1200-4000-8000-000000000001', 'matchspace.view'), 'the removal takes effect');
-- Inhaber: kein billing.manage als Zusatz, keine Abzuege.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['billing.manage']::text[], '{}'::text[], array['training.manage']::text[], array['matchspace.view']::text[])$$, 'P0001', 'invalid_adjustment', 'billing.manage is never an addition');
select throws_ok($$select public.set_membership_permissions('organization', (select id from ids where name = 'inhaber'), '{}'::text[], array['post.create']::text[], '{}'::text[], '{}'::text[])$$, 'P0001', 'invalid_adjustment', 'the owner has no removals');
select lives_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), array['post.approve']::text[], '{}'::text[], array['training.manage']::text[], array['matchspace.view']::text[])$$, 'the owner grants what the team admin lacks');
-- Eine Zuteilung mit fremden Zusaetzen ist fuer den Mannschaftsadmin unantastbar.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000011', true);
select results_eq($$with gone as (delete from public.team_memberships where id = (select id from ids where name = 'spieler') returning 1) select count(*)::integer from gone$$, array[0], 'remove is refused');
select throws_ok($$select public.change_membership_role('team', (select id from ids where name = 'spieler'), 'viewer')$$, 'P0001', null, 'role change is refused');
select throws_ok($$select public.set_membership_expiry('team', (select id from ids where name = 'spieler'), now() + interval '1 day')$$, 'P0001', 'insufficient_permission', 'expiry is refused');
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'spieler'), '{}'::text[], '{}'::text[], array['post.approve']::text[], '{}'::text[])$$, 'P0001', 'insufficient_permission', 'clearing foreign additions is refused');
-- Rollenwechsel setzt die Abweichungen zurueck.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select lives_ok($$select public.change_membership_role('team', (select id from ids where name = 'spieler'), 'viewer')$$, 'the owner changes the role');
set local role postgres;
select results_eq($$select role::text, added_permissions, removed_permissions from public.team_memberships where user_id = 'c8000000-0000-4000-8000-000000000021'$$, $$values ('viewer', '{}'::text[], '{}'::text[])$$, 'the adjustments are gone');
-- Vereinsadmin entfernt die Abrechnungsrolle.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000002', true);
select results_eq($$with gone as (delete from public.organization_memberships where id = (select id from ids where name = 'abrechnung') returning 1) select count(*)::integer from gone$$, array[1], 'organization_admin removes billing_admin');
-- Trainer ohne Admin: Spieler einladen ja, Mitglieder verwalten nein.
set local role postgres;
insert into public.invitations (organization_id, department_id, team_id, email, role, token_hash, invited_by, expires_at) values
  ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'mitwirkend@pgtap-rechte.local', 'contributor', repeat('a', 64), 'c8000000-0000-4000-8000-000000000001', now() + interval '1 day');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000012', true);
select throws_ok($$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000025', 'player')$$, '42501', null, 'a trainer cannot add members');
select is(public.email_has_membership('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'kind@pgtap-rechte.local'), false, 'a trainer may check the address before inviting');
select lives_ok($$select public.create_invitation('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'kind@pgtap-rechte.local', 'player', repeat('b', 64))$$, 'a trainer invites a player');
select throws_ok($$select public.create_invitation('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'x@pgtap-rechte.local', 'contributor', repeat('c', 64))$$, 'P0001', 'insufficient_permission', 'a trainer invites players only');
select results_eq($$select email from public.invitations$$, array['kind@pgtap-rechte.local'], 'a trainer sees player invitations only');
select throws_ok($$select public.set_membership_permissions('team', (select id from ids where name = 'trainer'), array['member.invite','member.remove']::text[], '{}'::text[], '{}'::text[], '{}'::text[])$$, 'P0001', 'insufficient_permission', 'a trainer cannot make itself admin');
-- Angenommene Einladungen: neue Trainer sind keine Admins, uebernommene Zusaetze bleiben.
set local role postgres;
insert into public.invitations (organization_id, department_id, team_id, email, role, token_hash, invited_by, expires_at, added_permissions) values
  ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'u22@pgtap-rechte.local', 'team_manager', encode(extensions.digest('alt', 'sha256'), 'hex'), 'c8000000-0000-4000-8000-000000000001', now() + interval '1 day', array['member.invite','member.remove']),
  ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-1200-4000-8000-000000000001', 'u25@pgtap-rechte.local', 'team_manager', encode(extensions.digest('neu', 'sha256'), 'hex'), 'c8000000-0000-4000-8000-000000000001', now() + interval '1 day', '{}');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000022', true);
select set_config('request.jwt.claim.email', 'u22@pgtap-rechte.local', true);
select public.accept_invitation('alt');
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000025', true);
select set_config('request.jwt.claim.email', 'u25@pgtap-rechte.local', true);
select public.accept_invitation('neu');
set local role postgres;
select results_eq($$select user_id, added_permissions from public.team_memberships where user_id in ('c8000000-0000-4000-8000-000000000022', 'c8000000-0000-4000-8000-000000000025') order by user_id$$, $$values ('c8000000-0000-4000-8000-000000000022'::uuid, array['member.invite','member.remove']), ('c8000000-0000-4000-8000-000000000025'::uuid, '{}'::text[])$$, 'accepting copies the additions of the invitation');
-- Pruefkreis: ein Zusatz post.approve zaehlt, ein Abzug auch.
insert into public.department_memberships (organization_id, department_id, user_id, role, added_permissions) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000023', 'viewer', array['post.approve']);
update public.department_memberships set removed_permissions = array['post.approve'] where user_id = 'c8000000-0000-4000-8000-000000000008';
insert into public.policy_settings (organization_id, scope, department_id, review_required, updated_by) values ('c8000000-1000-4000-8000-000000000001', 'department', 'c8000000-1100-4000-8000-000000000001', true, 'c8000000-0000-4000-8000-000000000001');
insert into public.posts (id, organization_id, department_id, status, created_by) values ('c8000000-2000-4000-8000-000000000001', 'c8000000-1000-4000-8000-000000000001', 'c8000000-1100-4000-8000-000000000001', 'draft_ready', 'c8000000-0000-4000-8000-000000000009');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('c8000000-3000-4000-8000-000000000001', 'c8000000-1000-4000-8000-000000000001', 'c8000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'c8000000-0000-4000-8000-000000000009');
select ok((select 'c8000000-0000-4000-8000-000000000023'::uuid = any(reviewer_user_ids) and not 'c8000000-0000-4000-8000-000000000008'::uuid = any(reviewer_user_ids) from authz.resolve_review_route('c8000000-3000-4000-8000-000000000001') where scope = 'department'), 'the reviewer pool follows the effective permissions');

-- Abrechnung und fremde Vereine.
set local role postgres;
insert into public.organization_memberships (organization_id, user_id, role) values ('c8000000-1000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000024', 'billing_admin');
insert into public.organizations (id, name, slug) values ('c8000000-9000-4000-8000-000000000001', 'PGTAP Fremd', 'pgtap-rechte-fremd');
insert into public.organization_memberships (organization_id, user_id, role) values ('c8000000-9000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000021', 'organization_viewer');
create temp table billing_ids as
  select 'abrechnung' as name, id from public.organization_memberships where user_id = 'c8000000-0000-4000-8000-000000000024'
  union all select 'fremd', id from public.organization_memberships where organization_id = 'c8000000-9000-4000-8000-000000000001';
grant select on billing_ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select throws_ok($$select public.set_membership_permissions('organization', (select id from billing_ids where name = 'abrechnung'), '{}', array['billing.manage'], '{}', '{}')$$, 'P0001', 'invalid_adjustment', 'billing.manage cannot be removed individually');
select throws_ok($$select public.set_membership_permissions('organization', (select id from billing_ids where name = 'abrechnung'), '{}', '{}', null, null)$$, 'P0001', 'conflict', 'missing expectations are a conflict');
select throws_ok($$select public.set_membership_permissions('organization', (select id from billing_ids where name = 'fremd'), array['post.create'], '{}', '{}', '{}')$$, 'P0001', 'insufficient_permission', 'another club cannot be changed');
select results_eq($$with gone as (delete from public.organization_memberships where id = (select id from billing_ids where name = 'fremd') returning 1) select count(*)::integer from gone$$, array[0], 'nor removed');

set local role postgres;
update public.organization_memberships set expires_at = now() - interval '1 day' where id = (select id from billing_ids where name = 'abrechnung');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c8000000-0000-4000-8000-000000000001', true);
select throws_ok($$select public.set_membership_permissions('organization', (select id from billing_ids where name = 'abrechnung'), '{}', '{}', '{}', '{}')$$, 'P0001', 'insufficient_permission', 'an expired assignment cannot be changed');

select * from finish();
rollback;
