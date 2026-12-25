begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- 2026122501: Freigabe, Einplanung und Veroeffentlichung beziehen sich auf dieselbe, aktuelle
-- Fassung. Je Szenario ein Beitrag:
--   1: Neuaufloesung einer Freigabe der alten Fassung.
--   2: Entscheidung ueber die alte Fassung.
--   3: Stufe ist inzwischen geschlossen.
--   4: regulaere Entscheidung.
--   5: eingeplant, Freigabe danach invalidiert.
--   6: alte Fassung noch eingeplant.
--   7: eingeplant ohne Pruefpflicht.
--   8: eingeplant, neuer Kandidat wird uebernommen.
--   9: Veroeffentlichung laeuft oder ist unklar.
--   10: veroeffentlicht.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a2000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'autorin@pgtap-integrity.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a2000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pruefer@pgtap-integrity.local', '', '{}', '{}', now(), now());

insert into public.organizations (id, name, slug) values
  ('a2000000-1000-4000-8000-000000000001', 'PGTAP Integritaet', 'pgtap-integritaet');
insert into public.departments (id, organization_id, name, slug) values
  ('a2000000-1100-4000-8000-000000000001', 'a2000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'department_admin'),
  ('a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'department_admin');
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope) values
  ('a2000000-8000-4000-8000-000000000001', 'a2000000-1000-4000-8000-000000000001', 'instagram', 'ext-integrity', 'Verein Instagram', 'organization');
insert into public.channel_scopes (organization_id, social_connection_id, scope, created_by) values
  ('a2000000-1000-4000-8000-000000000001', 'a2000000-8000-4000-8000-000000000001', 'organization', 'a2000000-0000-4000-8000-000000000001');

insert into public.posts (id, organization_id, department_id, status, created_by, current_version_id, scheduled_for) values
  ('a2000000-2000-4000-8000-000000000001', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000012', null),
  ('a2000000-2000-4000-8000-000000000002', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000022', null),
  ('a2000000-2000-4000-8000-000000000003', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000031', null),
  ('a2000000-2000-4000-8000-000000000004', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'awaiting_approval', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000041', null),
  ('a2000000-2000-4000-8000-000000000005', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'scheduled', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000051', now()),
  ('a2000000-2000-4000-8000-000000000006', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'draft_ready', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000062', null),
  ('a2000000-2000-4000-8000-000000000007', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'scheduled', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000071', now()),
  ('a2000000-2000-4000-8000-000000000008', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'scheduled', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000081', now()),
  ('a2000000-2000-4000-8000-000000000009', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'scheduled', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000091', now()),
  ('a2000000-2000-4000-8000-000000000010', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'published', 'a2000000-0000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000101', null);
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('a2000000-3000-4000-8000-000000000011', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000012', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000001', 2, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000021', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000022', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000002', 2, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000031', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000003', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000041', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000004', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000051', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000005', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000061', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000006', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000062', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000006', 2, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000071', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000007', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000081', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000008', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000091', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000009', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-3000-4000-8000-000000000101', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000010', 1, '{}', '{}', 'user', 'a2000000-0000-4000-8000-000000000001');
insert into public.approval_requests (id, organization_id, post_id, post_version_id, invalidated_at) values
  ('a2000000-4000-4000-8000-000000000001', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000011', null),
  ('a2000000-4000-4000-8000-000000000002', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000002', 'a2000000-3000-4000-8000-000000000021', null),
  ('a2000000-4000-4000-8000-000000000003', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000003', 'a2000000-3000-4000-8000-000000000031', null),
  ('a2000000-4000-4000-8000-000000000004', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000004', 'a2000000-3000-4000-8000-000000000041', null),
  ('a2000000-4000-4000-8000-000000000005', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000005', 'a2000000-3000-4000-8000-000000000051', now()),
  ('a2000000-4000-4000-8000-000000000008', 'a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000008', 'a2000000-3000-4000-8000-000000000081', null);
insert into public.approval_stages (id, organization_id, approval_request_id, position, scope, label, mode, minimum_approvals, reviewer_snapshot, status) values
  ('a2000000-5000-4000-8000-000000000001', 'a2000000-1000-4000-8000-000000000001', 'a2000000-4000-4000-8000-000000000001', 1, 'department', 'Test', 'any_with_permission', 1, '[{"userId":"a2000000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2000000-5000-4000-8000-000000000002', 'a2000000-1000-4000-8000-000000000001', 'a2000000-4000-4000-8000-000000000002', 1, 'department', 'Test', 'any_with_permission', 1, '[{"userId":"a2000000-0000-4000-8000-000000000002"}]', 'open'),
  ('a2000000-5000-4000-8000-000000000003', 'a2000000-1000-4000-8000-000000000001', 'a2000000-4000-4000-8000-000000000003', 1, 'department', 'Test', 'any_with_permission', 1, '[{"userId":"a2000000-0000-4000-8000-000000000002"}]', 'rejected'),
  ('a2000000-5000-4000-8000-000000000004', 'a2000000-1000-4000-8000-000000000001', 'a2000000-4000-4000-8000-000000000004', 1, 'department', 'Test', 'any_with_permission', 1, '[{"userId":"a2000000-0000-4000-8000-000000000002"}]', 'open');
insert into public.publications (id, organization_id, post_version_id, social_connection_id, platform, status, idempotency_key) values
  ('a2000000-6000-4000-8000-000000000005', 'a2000000-1000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000051', 'a2000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'publish:a2000000-3000-4000-8000-000000000051:instagram:a2000000-8000-4000-8000-000000000001'),
  ('a2000000-6000-4000-8000-000000000006', 'a2000000-1000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000061', 'a2000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'publish:a2000000-3000-4000-8000-000000000061:instagram:a2000000-8000-4000-8000-000000000001'),
  ('a2000000-6000-4000-8000-000000000007', 'a2000000-1000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000071', 'a2000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'publish:a2000000-3000-4000-8000-000000000071:instagram:a2000000-8000-4000-8000-000000000001'),
  ('a2000000-6000-4000-8000-000000000008', 'a2000000-1000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000081', 'a2000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'publish:a2000000-3000-4000-8000-000000000081:instagram:a2000000-8000-4000-8000-000000000001'),
  ('a2000000-6000-4000-8000-000000000009', 'a2000000-1000-4000-8000-000000000001', 'a2000000-3000-4000-8000-000000000091', 'a2000000-8000-4000-8000-000000000001', 'instagram', 'uploading', 'publish:a2000000-3000-4000-8000-000000000091:instagram:a2000000-8000-4000-8000-000000000001');
insert into public.composition_sessions (id, organization_id, department_id, post_id, communication_goal, requested_formats, source_material, style_profile_snapshot, source_revision, input_hash, created_by) values
  ('a2000000-7100-4000-8000-000000000008', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000008', 'inform', '["text_post"]', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '{}', 1, lpad('8', 64, 'a'), 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-7100-4000-8000-000000000009', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000009', 'inform', '["text_post"]', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '{}', 1, lpad('9', 64, 'a'), 'a2000000-0000-4000-8000-000000000001'),
  ('a2000000-7100-4000-8000-000000000010', 'a2000000-1000-4000-8000-000000000001', 'a2000000-1100-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000010', 'inform', '["text_post"]', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '{}', 1, lpad('10', 64, 'a'), 'a2000000-0000-4000-8000-000000000001');
insert into public.llm_provider_configurations (id, label, protocol, base_url, model) values
  ('a2000000-7200-4000-8000-000000000001', 'Integrity Provider', 'openai', 'https://provider.example.test', 'smoke-test-model');
insert into public.generation_candidates (id, organization_id, composition_session_id, generation_intent, status, input_hash, generated_content, provider_configuration_id, provider_model_id, provider_parameter_hash, prompt_template_version) values
  ('a2000000-7000-4000-8000-000000000008', 'a2000000-1000-4000-8000-000000000001', 'a2000000-7100-4000-8000-000000000008', 'initial', 'ready', repeat('c', 64),
   '{"headline":"Training","caption":"Heute Training.","callToAction":"Kommt vorbei","hashtags":["#training"],"altText":"Foto","safetyFlags":[]}'::jsonb,
   'a2000000-7200-4000-8000-000000000001', 'smoke-test-model', repeat('d', 64), 'v1'),
  ('a2000000-7000-4000-8000-000000000009', 'a2000000-1000-4000-8000-000000000001', 'a2000000-7100-4000-8000-000000000009', 'initial', 'ready', repeat('c', 64),
   '{"headline":"Training","caption":"Heute Training.","callToAction":"Kommt vorbei","hashtags":["#training"],"altText":"Foto","safetyFlags":[]}'::jsonb,
   'a2000000-7200-4000-8000-000000000001', 'smoke-test-model', repeat('d', 64), 'v1'),
  ('a2000000-7000-4000-8000-000000000010', 'a2000000-1000-4000-8000-000000000001', 'a2000000-7100-4000-8000-000000000010', 'initial', 'ready', repeat('c', 64),
   '{"headline":"Training","caption":"Heute Training.","callToAction":"Kommt vorbei","hashtags":["#training"],"altText":"Foto","safetyFlags":[]}'::jsonb,
   'a2000000-7200-4000-8000-000000000001', 'smoke-test-model', repeat('d', 64), 'v1');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);

-- Eine alte Fassung kann weder neu aufgeloest noch entschieden werden.
select throws_ok(
  $$select public.reresolve_approval_route('a2000000-4000-4000-8000-000000000001', 'Pruefer ist ausgeschieden')$$,
  'P0001', 'version_not_current', 'reresolve_approval_route rejects a request for an older version'
);

select throws_ok(
  $$select public.decide_approval_stage('a2000000-5000-4000-8000-000000000002', 'approved', null)$$,
  'P0001', 'version_not_current', 'decide_approval_stage rejects a stage of an older version'
);

select is(
  (select public.decide_approval_stage('a2000000-5000-4000-8000-000000000004', 'approved', null)->>'postStatus'),
  'approved', 'decide_approval_stage still approves the current version'
);

-- Zwei Pruefer entscheiden gleichzeitig: die Berechtigungspruefung lief, bevor die andere
-- Entscheidung die Stufe schloss. In einer Sitzung nachgestellt, indem die Pruefung vorab zustimmt.
set local role postgres;
create or replace function authz.can_decide_stage(target_stage_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as 'select true';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000002', true);
select throws_ok(
  $$select public.decide_approval_stage('a2000000-5000-4000-8000-000000000003', 'approved', null)$$,
  'P0001', 'stage_not_open', 'a late decision on a closed stage is rejected'
);
set local role postgres;
select is(
  (select status::text from public.posts where id = 'a2000000-2000-4000-8000-000000000003'),
  'awaiting_approval', 'the late decision does not approve the post'
);

-- Vor der Ausfuehrung gelten dieselben Bedingungen wie beim Einplanen.
select is(public.claim_publication_for_execution('a2000000-6000-4000-8000-000000000005'), 'approval_invalidated', 'a publication with an invalidated approval is not claimed');
select is((select status from public.publications where id = 'a2000000-6000-4000-8000-000000000005'), 'cancelled', 'its publication is cancelled');
select is(
  (select row(attempt_number, status, error_class)::text from public.publication_attempts where publication_id = 'a2000000-6000-4000-8000-000000000005'),
  '(1,cancelled,approval_invalidated)', 'the refusal is recorded as an attempt'
);
select is(
  (select row(status, scheduled_for)::text from public.posts where id = 'a2000000-2000-4000-8000-000000000005'),
  '(changes_requested,)', 'the post leaves scheduled and loses its date'
);
select is(public.claim_publication_for_execution('a2000000-6000-4000-8000-000000000005'), 'invalid_status', 'a cancelled publication stays unclaimable');
select is(public.claim_publication_for_execution('a2000000-6000-4000-8000-000000000006'), 'version_not_current', 'a publication of an older version is not claimed');
select is(
  (select row(publication.status, post.status)::text from public.publications publication, public.posts post
    where publication.id = 'a2000000-6000-4000-8000-000000000006' and post.id = 'a2000000-2000-4000-8000-000000000006'),
  '(cancelled,draft_ready)', 'the outdated publication is cancelled and the post keeps its status'
);
select is(public.claim_publication_for_execution('a2000000-6000-4000-8000-000000000007'), 'claimed', 'a review-free publication of the current version is claimed');

-- Nach erneuter Freigabe derselben Fassung ist sie wieder einplanbar.
insert into public.approval_requests (organization_id, post_id, post_version_id, created_at) values
  ('a2000000-1000-4000-8000-000000000001', 'a2000000-2000-4000-8000-000000000005', 'a2000000-3000-4000-8000-000000000051', now() + interval '1 second');
update public.posts set status = 'approved' where id = 'a2000000-2000-4000-8000-000000000005';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a2000000-0000-4000-8000-000000000001', true);
select is(
  (select row(id, status, schedule_revision)::text from public.schedule_publication('a2000000-3000-4000-8000-000000000051', 'a2000000-8000-4000-8000-000000000001', '2099-05-01T10:00:00Z')),
  '(a2000000-6000-4000-8000-000000000005,queued,2)', 'schedule_publication revives the cancelled publication of a re-approved version'
);
set local role postgres;
select is(
  (select row(status, scheduled_for = '2099-05-01T10:00:00Z')::text from public.posts where id = 'a2000000-2000-4000-8000-000000000005'),
  '(scheduled,t)', 'schedule_publication sets the date on the post'
);

-- Eine neue Fassung storniert die offene Einplanung.
select lives_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000008', 'a2000000-0000-4000-8000-000000000001')$$,
  'a candidate for a scheduled post is accepted'
);
select is(
  (select row(publication.status, post.status, post.scheduled_for)::text from public.publications publication, public.posts post
    where publication.id = 'a2000000-6000-4000-8000-000000000008' and post.id = 'a2000000-2000-4000-8000-000000000008'),
  '(cancelled,draft_ready,)', 'the queued publication is cancelled together with the new version'
);
select is(
  (select row(actor_user_id, metadata->>'reason')::text from public.audit_events
    where action = 'publication.cancelled' and entity_id = 'a2000000-6000-4000-8000-000000000008'),
  '(a2000000-0000-4000-8000-000000000001,post_version_replaced)', 'the cancellation is audited'
);

-- Was beim Anbieter laeuft, steht oder stehen koennte, bekommt keine neue Fassung mehr.

update public.publications set status = 'uploading' where id = 'a2000000-6000-4000-8000-000000000009';
select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate is rejected while a publication is uploading'
);

update public.publications set status = 'processing' where id = 'a2000000-6000-4000-8000-000000000009';
select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate is rejected while a publication is processing'
);

update public.publications set status = 'published' where id = 'a2000000-6000-4000-8000-000000000009';
select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate is rejected while a publication is published'
);

update public.publications set status = 'unknown' where id = 'a2000000-6000-4000-8000-000000000009';
select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate is rejected while a publication is unknown'
);

update public.publications set status = 'action_required' where id = 'a2000000-6000-4000-8000-000000000009';
select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate is rejected while a publication is action_required'
);

select throws_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000010', 'a2000000-0000-4000-8000-000000000001')$$,
  'P0001', 'invalid_status', 'a candidate for a published post is rejected'
);

update public.publications set status = 'failed' where id = 'a2000000-6000-4000-8000-000000000009';
select lives_ok(
  $$select public.accept_text_generation_candidate('a2000000-7000-4000-8000-000000000009', 'a2000000-0000-4000-8000-000000000001')$$,
  'a failed publication does not block a new version'
);

select * from finish();
rollback;
