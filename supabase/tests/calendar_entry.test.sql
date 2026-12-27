begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '7a000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@pgtap-calendar-entry.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values ('7a000000-1000-4000-8000-000000000001', 'PGTAP Calendar Entry Verein', 'pgtap-calendar-entry-verein');
insert into public.departments (id, organization_id, name, slug) values ('7a000000-1100-4000-8000-000000000001', '7a000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', '7a000000-0000-4000-8000-000000000001', 'department_admin');
insert into public.llm_provider_configurations (id, label, protocol, base_url, model, is_active) values
  ('7a000000-5000-4000-8000-000000000001', 'Calendar Entry', 'openai', 'https://api.example.test', 'test-model', false);
insert into public.content_style_profiles (id, organization_id, department_id, name, slug, description, style_rules, created_by) values
  ('7a000000-6000-4000-8000-000000000001', '7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', 'Stil', 'stil', 'Beschreibung', '{}', '7a000000-0000-4000-8000-000000000001');

create temporary table workshop as
  select public.create_text_generation_session(
    '7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', null, 'inform', '["text_post"]',
    '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '7a000000-6000-4000-8000-000000000001', '{"name":"Stil"}', '{}',
    array['facebook'], 500, 0.6, 1, repeat('a', 64), repeat('b', 64), 'initial', null, '7a000000-0000-4000-8000-000000000001',
    gen_random_uuid(), 'generate-text:calendar:1', array['7a000000-5000-4000-8000-000000000001']::uuid[]
  ) as result;
update public.generation_candidates
  set status = 'ready', generated_content = '{"caption":"Text"}', provider_model_id = 'test-model', provider_parameter_hash = repeat('c', 64), prompt_template_version = 'v1'
  where organization_id = '7a000000-1000-4000-8000-000000000001';
create temporary table accepted as
  select id as candidate_id, public.accept_text_generation_candidate(id, '7a000000-0000-4000-8000-000000000001', null) as result
  from public.generation_candidates where organization_id = '7a000000-1000-4000-8000-000000000001';

-- Plan 062: ein Spiel und ein Termin, je mit einer Freigabe fuer den Beitrag aus der Textwerkstatt.
insert into public.teams (id, organization_id, department_id, name) values
  ('7a000000-1200-4000-8000-000000000001', '7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', 'U13'),
  ('7a000000-1200-4000-8000-000000000002', '7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', 'U15');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '7a000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'trainer@pgtap-calendar-entry.local', '', '{}', '{}', now(), now());
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', '7a000000-1200-4000-8000-000000000001', '7a000000-0000-4000-8000-000000000002', 'team_manager');
insert into public.fixtures (id, organization_id, department_id, opponent_name, kickoff_at, idempotency_key) values
  ('7a000000-2000-4000-8000-000000000001', '7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', 'TuS', now() + interval '7 days', 'key-1');
update public.composition_sessions set fixture_id = '7a000000-2000-4000-8000-000000000001' where organization_id = '7a000000-1000-4000-8000-000000000001';
insert into public.approval_requests (organization_id, post_id, post_version_id)
  select p.organization_id, p.id, p.current_version_id from public.posts p where p.organization_id = '7a000000-1000-4000-8000-000000000001';

-- 1-3: zweimal derselbe Schluessel legt nichts doppelt an; eine Aenderung am Spiel laesst die Freigabe verfallen.
select throws_ok(
  $$insert into public.fixtures (organization_id, department_id, idempotency_key) values ('7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', 'key-1')$$,
  '23505', null, 'the same key creates one fixture only'
);
select is((select count(*)::integer from public.approval_requests where organization_id = '7a000000-1000-4000-8000-000000000001' and invalidated_at is null), 1,
  'the approval is open before the change');
update public.fixtures set opponent_name = 'SC' where id = '7a000000-2000-4000-8000-000000000001';
select is((select count(*)::integer from public.approval_requests where organization_id = '7a000000-1000-4000-8000-000000000001' and invalidated_at is null), 0,
  'changing the match invalidates the approval of a workshop post');

-- 4-5: auch der letzte Tag eines Termins und eine nachgetragene Anstosszeit sind Aenderungen.
insert into public.club_events (id, organization_id, title, starts_at, ends_at, all_day) values
  ('7a000000-3000-4000-8000-000000000001', '7a000000-1000-4000-8000-000000000001', 'Camp', '2027-03-26T23:00:00Z', '2027-03-29T22:00:00Z', true);
update public.composition_sessions set fixture_id = null, club_event_id = '7a000000-3000-4000-8000-000000000001' where organization_id = '7a000000-1000-4000-8000-000000000001';
update public.approval_requests set invalidated_at = null where organization_id = '7a000000-1000-4000-8000-000000000001';
update public.club_events set ends_at = '2027-03-30T22:00:00Z' where id = '7a000000-3000-4000-8000-000000000001';
select is((select count(*)::integer from public.approval_requests where organization_id = '7a000000-1000-4000-8000-000000000001' and invalidated_at is null), 0,
  'changing the last day invalidates the approval');
update public.composition_sessions set club_event_id = null, fixture_id = '7a000000-2000-4000-8000-000000000001' where organization_id = '7a000000-1000-4000-8000-000000000001';
update public.approval_requests set invalidated_at = null where organization_id = '7a000000-1000-4000-8000-000000000001';
update public.fixtures set kickoff_time_confirmed = not kickoff_time_confirmed where id = '7a000000-2000-4000-8000-000000000001';
select is((select count(*)::integer from public.approval_requests where organization_id = '7a000000-1000-4000-8000-000000000001' and invalidated_at is null), 0,
  'confirming a kickoff time invalidates the approval');

-- 6-10: die Trainerin nur in der eigenen Mannschaft, und auch dort nie direkt aus dem Browser.
set local role authenticated;
select set_config('request.jwt.claim.sub', '7a000000-0000-4000-8000-000000000002', true);
select is(authz.has_team_permission('7a000000-1200-4000-8000-000000000001', 'fixture.manage'), true, 'a team manager manages the own matches');
select is(authz.has_team_permission('7a000000-1200-4000-8000-000000000002', 'fixture.manage'), false, 'but not those of another team');
select is(authz.has_department_permission('7a000000-1100-4000-8000-000000000001', 'event.manage'), false, 'nor dates of the department');
select throws_ok(
  $$insert into public.fixtures (organization_id, department_id, team_id) values ('7a000000-1000-4000-8000-000000000001', '7a000000-1100-4000-8000-000000000001', '7a000000-1200-4000-8000-000000000001')$$,
  '42501', null, 'the browser cannot insert fixtures'
);
select throws_ok(
  $$update public.club_events set title = 'x' where organization_id = '7a000000-1000-4000-8000-000000000001'$$,
  '42501', null, 'the browser cannot change events'
);

select * from finish();
rollback;
