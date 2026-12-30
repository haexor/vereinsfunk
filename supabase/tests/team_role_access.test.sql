begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- 2026122507: Personen mit ausschliesslich einer Mannschaftsrolle nutzen die Rechte dieser Rolle --
-- und nur in der eigenen Mannschaft.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'b7000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'leitung@pgtap-team-role.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b7000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mitwirkend@pgtap-team-role.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b7000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'zuschauer@pgtap-team-role.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b7000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'neu@pgtap-team-role.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b7000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'fremd@pgtap-team-role.local', '', '{}', '{}', now(), now());

insert into public.organizations (id, name, slug) values ('b7000000-1000-4000-8000-000000000001', 'PGTAP Mannschaftsrolle', 'pgtap-mannschaftsrolle');
insert into public.departments (id, organization_id, name, slug) values ('b7000000-1100-4000-8000-000000000001', 'b7000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values
  ('b7000000-1200-4000-8000-000000000001', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'Erste'),
  ('b7000000-1200-4000-8000-000000000002', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'Zweite');
-- Die Leitung ist zugleich Mannschaftsadmin (member.invite + member.remove).
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions) values
  ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000001', 'team_manager', array['member.invite','member.remove']);
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000002', 'contributor'),
  ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000003', 'viewer'),
  ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000005', 'contributor');

-- P1/P2 gehoeren der Ersten, P3 der Zweiten, P4 der Abteilung ohne Mannschaft.
insert into public.posts (id, organization_id, department_id, team_id, status, created_by, current_version_id) values
  ('b7000000-2000-4000-8000-000000000001', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'draft_ready', 'b7000000-0000-4000-8000-000000000002', 'b7000000-3000-4000-8000-000000000001'),
  ('b7000000-2000-4000-8000-000000000002', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'draft_ready', 'b7000000-0000-4000-8000-000000000001', 'b7000000-3000-4000-8000-000000000002'),
  ('b7000000-2000-4000-8000-000000000003', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000002', 'draft_ready', 'b7000000-0000-4000-8000-000000000005', 'b7000000-3000-4000-8000-000000000003'),
  ('b7000000-2000-4000-8000-000000000004', 'b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', null, 'draft_ready', 'b7000000-0000-4000-8000-000000000005', 'b7000000-3000-4000-8000-000000000004');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('b7000000-3000-4000-8000-000000000001', 'b7000000-1000-4000-8000-000000000001', 'b7000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'b7000000-0000-4000-8000-000000000002'),
  ('b7000000-3000-4000-8000-000000000002', 'b7000000-1000-4000-8000-000000000001', 'b7000000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', 'b7000000-0000-4000-8000-000000000001'),
  ('b7000000-3000-4000-8000-000000000003', 'b7000000-1000-4000-8000-000000000001', 'b7000000-2000-4000-8000-000000000003', 1, '{}', '{}', 'user', 'b7000000-0000-4000-8000-000000000005'),
  ('b7000000-3000-4000-8000-000000000004', 'b7000000-1000-4000-8000-000000000001', 'b7000000-2000-4000-8000-000000000004', 1, '{}', '{}', 'user', 'b7000000-0000-4000-8000-000000000005');

set local role authenticated;

-- 1-3: Mitwirkende reichen Beitraege der eigenen Mannschaft ein, keine anderen.
select set_config('request.jwt.claim.sub', 'b7000000-0000-4000-8000-000000000002', true);
select is((select public.request_approval('b7000000-3000-4000-8000-000000000001')->>'status'), 'approved', 'a team contributor submits a post of the own team');
select throws_ok($$select public.request_approval('b7000000-3000-4000-8000-000000000003')$$, 'P0001', 'insufficient_permission', 'a team contributor cannot submit a post of another team');
select throws_ok($$select public.request_approval('b7000000-3000-4000-8000-000000000004')$$, 'P0001', 'insufficient_permission', 'a team contributor cannot submit a department post without a team');

-- 4-5: ohne member.invite bleibt nur die eigene Mitgliedschaft sichtbar.
select results_eq($$select user_id from public.team_memberships$$, array['b7000000-0000-4000-8000-000000000002'::uuid], 'a contributor sees only the own membership');
select results_eq($$select id from public.teams$$, array['b7000000-1200-4000-8000-000000000001'::uuid], 'a team member sees the own team and no other');

-- 6: ein Betrachter hat kein post.submit.
select set_config('request.jwt.claim.sub', 'b7000000-0000-4000-8000-000000000003', true);
select throws_ok($$select public.request_approval('b7000000-3000-4000-8000-000000000002')$$, 'P0001', 'insufficient_permission', 'a team viewer cannot submit');

-- 7-14: die Mannschaftsleitung verwaltet die Mitglieder der eigenen Mannschaft.
select set_config('request.jwt.claim.sub', 'b7000000-0000-4000-8000-000000000001', true);
select is((select public.request_approval('b7000000-3000-4000-8000-000000000002')->>'status'), 'approved', 'a team manager submits a post of the own team');
select is((select count(*)::integer from public.team_memberships where team_id = 'b7000000-1200-4000-8000-000000000001'), 3, 'a team manager sees every membership of the own team');
select is((select count(*)::integer from public.team_memberships where team_id = 'b7000000-1200-4000-8000-000000000002'), 0, 'a team manager sees no membership of another team');
select is((select count(*)::integer from public.departments), 0, 'the department row stays hidden from team-only members');
select lives_ok(
  $$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000004', 'contributor') returning id$$,
  'a team manager adds a member to the own team and reads the new row back'
);
select throws_ok(
  $$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000002', 'b7000000-0000-4000-8000-000000000004', 'contributor') returning id$$,
  '42501', null, 'a team manager cannot add a member to another team'
);
select results_eq(
  $$with removed as (delete from public.team_memberships where user_id = 'b7000000-0000-4000-8000-000000000004' returning user_id) select user_id from removed$$,
  array['b7000000-0000-4000-8000-000000000004'::uuid], 'a team manager removes a member of the own team'
);

set local role postgres;
insert into public.policy_settings (organization_id, scope, invite_allowed, updated_by) values ('b7000000-1000-4000-8000-000000000001', 'organization', false, 'b7000000-0000-4000-8000-000000000001');
set local role authenticated;
select throws_ok(
  $$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values ('b7000000-1000-4000-8000-000000000001', 'b7000000-1100-4000-8000-000000000001', 'b7000000-1200-4000-8000-000000000001', 'b7000000-0000-4000-8000-000000000004', 'contributor') returning id$$,
  '42501', null, 'the invite policy of the club still applies'
);

-- 15: eine abgelaufene Mannschaftsrolle gibt nichts davon.
set local role postgres;
update public.team_memberships set expires_at = now() - interval '1 day' where user_id = 'b7000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*)::integer from public.teams), 0, 'an expired team role no longer shows the team');

select * from finish();
rollback;
