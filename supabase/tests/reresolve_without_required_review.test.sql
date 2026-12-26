begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- 2026122601: Neu gestartete Freigabe, wenn keine Richtlinie mehr eine Pruefung verlangt.
--   1: einzige Stufe entfaellt.
--   2: erste Stufe erfuellt, die zweite entfaellt.
--   3: offene Stufe mit Entscheidung bleibt bestehen.
--   4: eine Richtlinie verlangt weiterhin eine Pruefung.
--   5: wie 2, aber mit noetiger Pruefung und seither geaendertem Inhalt.
--   6: wie 5, ohne Aenderung.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a2600000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'autorin@pgtap-restart.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a2600000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'leitung@pgtap-restart.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values ('a2600000-1000-4000-8000-000000000001', 'PGTAP Neustart', 'pgtap-neustart');
insert into public.departments (id, organization_id, name, slug) values
  ('a2600000-1100-4000-8000-000000000001', 'a2600000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('a2600000-1100-4000-8000-000000000002', 'a2600000-1000-4000-8000-000000000001', 'Handball', 'handball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000001', 'a2600000-0000-4000-8000-000000000001', 'department_admin'),
  ('a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000001', 'a2600000-0000-4000-8000-000000000002', 'department_admin'),
  ('a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000002', 'a2600000-0000-4000-8000-000000000001', 'department_admin'),
  ('a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000002', 'a2600000-0000-4000-8000-000000000002', 'department_admin');
insert into public.posts (id, organization_id, department_id, status, created_by, current_version_id) values
  ('a2600000-2000-4000-8000-000000000001', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000001'),
  ('a2600000-2000-4000-8000-000000000002', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000002'),
  ('a2600000-2000-4000-8000-000000000003', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000003'),
  ('a2600000-2000-4000-8000-000000000004', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000002', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000004'),
  ('a2600000-2000-4000-8000-000000000005', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000002', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000005'),
  ('a2600000-2000-4000-8000-000000000006', 'a2600000-1000-4000-8000-000000000001', 'a2600000-1100-4000-8000-000000000002', 'awaiting_approval', 'a2600000-0000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000006');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('a2600000-3000-4000-8000-000000000001', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001'),
  ('a2600000-3000-4000-8000-000000000002', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001'),
  ('a2600000-3000-4000-8000-000000000003', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000003', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001'),
  ('a2600000-3000-4000-8000-000000000004', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000004', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001'),
  ('a2600000-3000-4000-8000-000000000005', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000005', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001'),
  ('a2600000-3000-4000-8000-000000000006', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000006', 1, '{}', '{}', 'user', 'a2600000-0000-4000-8000-000000000001');
insert into public.approval_requests (id, organization_id, post_id, post_version_id, invalidated_at) values
  ('a2600000-4000-4000-8000-000000000001', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000001', 'a2600000-3000-4000-8000-000000000001', now()),
  ('a2600000-4000-4000-8000-000000000002', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000002', 'a2600000-3000-4000-8000-000000000002', now()),
  ('a2600000-4000-4000-8000-000000000003', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000003', 'a2600000-3000-4000-8000-000000000003', now()),
  ('a2600000-4000-4000-8000-000000000004', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000004', 'a2600000-3000-4000-8000-000000000004', now()),
  ('a2600000-4000-4000-8000-000000000005', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000005', 'a2600000-3000-4000-8000-000000000005', now()),
  ('a2600000-4000-4000-8000-000000000006', 'a2600000-1000-4000-8000-000000000001', 'a2600000-2000-4000-8000-000000000006', 'a2600000-3000-4000-8000-000000000006', null);
insert into public.approval_stages (id, organization_id, approval_request_id, position, scope, scope_department_id, label, mode, minimum_approvals, reviewer_snapshot, status) values
  ('a2600000-5000-4000-8000-000000000001', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000001', 1, 'department', 'a2600000-1100-4000-8000-000000000001', 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2600000-5000-4000-8000-000000000002', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000002', 1, 'department', 'a2600000-1100-4000-8000-000000000001', 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'satisfied'),
  ('a2600000-5000-4000-8000-000000000003', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000002', 2, 'organization', null, 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2600000-5000-4000-8000-000000000004', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000003', 1, 'department', 'a2600000-1100-4000-8000-000000000001', 'Test', 'any_with_permission', 2, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2600000-5000-4000-8000-000000000005', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000004', 1, 'department', 'a2600000-1100-4000-8000-000000000002', 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2600000-5000-4000-8000-000000000051', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000005', 1, 'department', 'a2600000-1100-4000-8000-000000000002', 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'satisfied'),
  ('a2600000-5000-4000-8000-000000000052', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000005', 2, 'organization', null, 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2600000-5000-4000-8000-000000000061', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000006', 1, 'department', 'a2600000-1100-4000-8000-000000000002', 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'satisfied'),
  ('a2600000-5000-4000-8000-000000000062', 'a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000006', 2, 'organization', null, 'Test', 'any_with_permission', 1, '[{"userId":"a2600000-0000-4000-8000-000000000002"}]', 'open');
insert into public.approval_decisions (organization_id, approval_request_id, approval_stage_id, post_version_id, decided_by, decision) values
  ('a2600000-1000-4000-8000-000000000001', 'a2600000-4000-4000-8000-000000000003', 'a2600000-5000-4000-8000-000000000004', 'a2600000-3000-4000-8000-000000000003', 'a2600000-0000-4000-8000-000000000002', 'approved');
insert into public.policy_settings (organization_id, scope, department_id, updated_by, review_required, review_mode, review_minimum_approvals) values
  ('a2600000-1000-4000-8000-000000000001', 'department', 'a2600000-1100-4000-8000-000000000002', 'a2600000-0000-4000-8000-000000000001', true, 'any_with_permission', 1);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a2600000-0000-4000-8000-000000000002', true);

select is(
  (select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000001', 'Keine Pruefung mehr noetig')->>'status'),
  'approved', 'a restart without any required review reports the post as approved'
);
select is((select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000002', 'Keine Pruefung mehr noetig')->>'status'), 'approved', 'a satisfied stage is enough once the open one is gone');
select is((select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000003', 'Keine Pruefung mehr noetig')->>'status'), 'awaiting_approval', 'an open stage with a decision keeps the post in approval');
select is((select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000004', 'Pruefer ist im Urlaub')->>'status'), 'awaiting_approval', 'a required review keeps the post in approval');
select is((select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000005', 'Verein prueft nicht mehr')->>'status'), 'changes_requested', 'an old approval does not count for changed content');
select is((select public.reresolve_approval_route('a2600000-4000-4000-8000-000000000006', 'Verein prueft nicht mehr')->>'status'), 'approved', 'a valid approval still counts');

set local role postgres;
select results_eq(
  $$select status::text from public.posts where id::text like 'a2600000-2000-%' order by id$$,
  $$values ('approved'), ('approved'), ('awaiting_approval'), ('awaiting_approval'), ('changes_requested'), ('approved')$$, 'posts carry the reported status'
);
select is((select invalidated_at from public.approval_requests where id = 'a2600000-4000-4000-8000-000000000001'), null, 'the approval counts again, so the post can be scheduled');
select isnt((select invalidated_at from public.approval_requests where id = 'a2600000-4000-4000-8000-000000000005'), null, 'the old approval stays invalid');
select is((select count(*)::integer from public.approval_stages where approval_request_id = 'a2600000-4000-4000-8000-000000000004' and status = 'open'), 1, 'the required review is open');
select is(
  (select metadata->>'postStatus' from public.audit_events where action = 'approval_route.reresolved' and entity_id = 'a2600000-4000-4000-8000-000000000001'),
  'approved', 'the audit event records that the restart approved the post'
);
select is((select count(*)::integer from public.approval_route_changes where organization_id = 'a2600000-1000-4000-8000-000000000001'), 6, 'every restart is recorded with its reason');

select * from finish();
rollback;
