begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- 2026122603: Eine Person aendert den Text, daraus wird eine neue Fassung. Beitraege:
--   1: Entwurf mit zwei Bildern, geschrieben von einer minderjaehrigen Person.
--   2: in Freigabe.
--   3: eingeplant, Freigabe gilt.
--   4: eingeplant, Freigabe gilt nicht mehr.
--   5: Veroeffentlichung unklar.
--   6: gehoert einem fremden Verein.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a4000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'redaktion@pgtap-text.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a4000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'jugend@pgtap-text.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a4000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'mitarbeit@pgtap-text.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values
  ('a4000000-1000-4000-8000-000000000001', 'PGTAP Text', 'pgtap-text'),
  ('a4000000-1000-4000-8000-000000000002', 'PGTAP Text fremd', 'pgtap-text-fremd');
insert into public.departments (id, organization_id, name, slug) values
  ('a4000000-1100-4000-8000-000000000001', 'a4000000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('a4000000-1100-4000-8000-000000000002', 'a4000000-1000-4000-8000-000000000002', 'Fussball', 'fussball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-1100-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001', 'editor'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-1100-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000002', 'contributor'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-1100-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000003', 'contributor');
insert into public.directory_people (organization_id, first_name, last_name, is_minor, profile_id) values
  ('a4000000-1000-4000-8000-000000000001', 'Toni', 'Jung', true, 'a4000000-0000-4000-8000-000000000002');
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope) values
  ('a4000000-8000-4000-8000-000000000001', 'a4000000-1000-4000-8000-000000000001', 'instagram', 'ext-text', 'Instagram', 'organization');
insert into public.posts (id, organization_id, department_id, status, created_by, current_version_id, scheduled_for)
  select ('a4000000-2000-4000-8000-00000000000' || n)::uuid,
         ('a4000000-1000-4000-8000-00000000000' || case n when 6 then 2 else 1 end)::uuid,
         ('a4000000-1100-4000-8000-00000000000' || case n when 6 then 2 else 1 end)::uuid,
         (array['draft_ready','awaiting_approval','scheduled','scheduled','scheduled','draft_ready'])[n]::public.post_status,
         'a4000000-0000-4000-8000-000000000002', ('a4000000-3000-4000-8000-00000000000' || n)::uuid, case when n in (3, 4, 5) then now() end
    from generate_series(1, 6) n;
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, title, caption, call_to_action, hashtags, alt_text, created_by_type, created_by_user_id)
  select ('a4000000-3000-4000-8000-00000000000' || n)::uuid, ('a4000000-1000-4000-8000-00000000000' || case n when 6 then 2 else 1 end)::uuid,
         ('a4000000-2000-4000-8000-00000000000' || n)::uuid, 1, '{"facts":{"opponent":"TuS"}}', '{"config":{"goals":["x"]}}', 'Alt', 'Alter Text', 'Komm vorbei', array['#alt'], 'Jubel', 'llm', 'a4000000-0000-4000-8000-000000000002'
    from generate_series(1, 6) n;
insert into public.media_assets (id, organization_id, department_id, bucket_id, object_path, mime_type, byte_size, upload_status, scan_status, created_by) values
  ('a4000000-5000-4000-8000-000000000001', 'a4000000-1000-4000-8000-000000000001', 'a4000000-1100-4000-8000-000000000001', 'raw-media', 'organizations/x/text.jpg', 'image/jpeg', 1024, 'ready', 'clean', 'a4000000-0000-4000-8000-000000000001');
insert into public.media_derivatives (id, organization_id, media_asset_id, recipe, recipe_version, object_path, sha256, mime_type, byte_size, status)
  select ('a4000000-6000-4000-8000-00000000000' || n)::uuid, 'a4000000-1000-4000-8000-000000000001', 'a4000000-5000-4000-8000-000000000001', jsonb_build_object('n', n), 'v' || n, 'organizations/x/text-' || n || '.jpg', repeat(n::text, 64), 'image/jpeg', 512, 'ready'
    from generate_series(1, 2) n;
insert into public.post_media (organization_id, post_version_id, media_derivative_id, position, role, alt_text) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-3000-4000-8000-000000000001', 'a4000000-6000-4000-8000-000000000002', 0, 'primary', 'Erstes'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-3000-4000-8000-000000000001', 'a4000000-6000-4000-8000-000000000001', 1, 'slide', 'Zweites');
insert into public.approval_requests (organization_id, post_id, post_version_id, invalidated_at) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-2000-4000-8000-000000000002', 'a4000000-3000-4000-8000-000000000002', null),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-2000-4000-8000-000000000003', 'a4000000-3000-4000-8000-000000000003', null),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-2000-4000-8000-000000000004', 'a4000000-3000-4000-8000-000000000004', now()),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-2000-4000-8000-000000000005', 'a4000000-3000-4000-8000-000000000005', now());
insert into public.publications (organization_id, post_version_id, social_connection_id, platform, status, idempotency_key) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-3000-4000-8000-000000000003', 'a4000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'text:3'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-3000-4000-8000-000000000004', 'a4000000-8000-4000-8000-000000000001', 'instagram', 'queued', 'text:4'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-3000-4000-8000-000000000005', 'a4000000-8000-4000-8000-000000000001', 'instagram', 'action_required', 'text:5');

create function pg_temp.change(post_number integer, new_caption text default 'Neuer Text #nord', version_number integer default null) returns uuid language sql as $$
  select public.change_post_text(('a4000000-2000-4000-8000-00000000000' || post_number)::uuid, ('a4000000-3000-4000-8000-00000000000' || coalesce(version_number, post_number))::uuid, 'Neu', new_caption)
$$;
create function pg_temp.current_version(post_number integer) returns public.post_versions language sql security definer as $$
  select version.* from public.post_versions version join public.posts post on post.current_version_id = version.id where post.id = ('a4000000-2000-4000-8000-00000000000' || post_number)::uuid
$$;

select ok(not has_function_privilege('anon', 'public.change_post_text(uuid, uuid, text, text)', 'execute'), 'nobody without an account can change a text');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000003', true);
select throws_ok($$select pg_temp.change(1)$$, 'P0001', 'insufficient_permission', 'a contributor cannot change the post of someone else');
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000001', true);
select throws_ok($$select pg_temp.change(6)$$, 'P0001', 'insufficient_permission', 'nobody changes a post of another club');
select throws_ok($$select pg_temp.change(1, '   ')$$, 'P0001', 'invalid_text', 'a post needs a text');
select throws_ok($$select pg_temp.change(1, 'Neu', 2)$$, 'P0001', 'version_not_current', 'a text that was changed meanwhile is not overwritten');

-- Neue Fassung: Text neu, alles andere wie zuvor.
select lives_ok($$select pg_temp.change(1)$$, 'an editor changes the text');
select is((select (version_number, title, caption, created_by_type, created_by_user_id)::text from pg_temp.current_version(1)),
  '(2,Neu,"Neuer Text #nord",user,a4000000-0000-4000-8000-000000000001)', 'the new version is written by that person');
select is((select call_to_action || array_to_string(hashtags, '') from pg_temp.current_version(1)), '', 'nothing is kept that nobody sees');
select is((select (source_facts_snapshot, effective_config_snapshot, alt_text)::text from pg_temp.current_version(1)),
  (select (source_facts_snapshot, effective_config_snapshot, alt_text)::text from public.post_versions where id = 'a4000000-3000-4000-8000-000000000001'), 'facts and rules go along');
set local role postgres;
select is((select string_agg(position || role || alt_text || right(media_derivative_id::text, 1), ',' order by position) from public.post_media where post_version_id = (pg_temp.current_version(1)).id),
  '0primaryErstes2,1slideZweites1', 'so do the pictures, in their order');
select is((select caption from public.post_versions where id = 'a4000000-3000-4000-8000-000000000001'), 'Alter Text', 'the old version stays as it was');
select ok((select not 'minor' = any(safety_flags) from pg_temp.current_version(1)), 'the pictures are not declared to show minors');
select is((select metadata->>'previousVersionId' from public.audit_events where action = 'post.text_changed' and actor_user_id = 'a4000000-0000-4000-8000-000000000001' and entity_id = 'a4000000-2000-4000-8000-000000000001'),
  'a4000000-3000-4000-8000-000000000001', 'the change is audited');

-- Die urspruengliche Person darf ihren Beitrag weiter aendern.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000002', true);
select lives_ok($$select public.change_post_text('a4000000-2000-4000-8000-000000000001', (pg_temp.current_version(1)).id, 'Neu', 'Noch einmal')$$, 'a contributor may still change a post they started');

-- In Freigabe: Die alte Freigabe gilt nicht mehr.
select lives_ok($$select pg_temp.change(2)$$, 'a post waiting for approval can be changed');
set local role postgres;
select is((select status::text from public.posts where id = 'a4000000-2000-4000-8000-000000000002'), 'draft_ready', 'it is a draft again');
select isnt((select invalidated_at from public.approval_requests where post_id = 'a4000000-2000-4000-8000-000000000002'), null, 'and its approval no longer counts');

-- Eingeplant: erst die Planung aufheben, ausser die Freigabe gilt ohnehin nicht mehr.
set local role authenticated;
select throws_ok($$select pg_temp.change(3)$$, 'P0001', 'invalid_status', 'a planned post is not changed behind the plan');
select lives_ok($$select pg_temp.change(4)$$, 'without a valid approval it can be changed');
set local role postgres;
select is((select status from public.publications where idempotency_key = 'text:4'), 'cancelled', 'and nothing of the old version is sent');
select is((select (status, scheduled_for is null)::text from public.posts where id = 'a4000000-2000-4000-8000-000000000004'), '(draft_ready,t)', 'the post has no date any more');
set local role authenticated;
select throws_ok($$select pg_temp.change(5)$$, 'P0001', 'invalid_status', 'a post that may have appeared is not changed');
set local role postgres;
select is((select count(*)::integer from public.post_versions where post_id = 'a4000000-2000-4000-8000-000000000005'), 1, 'and gets no new version');
select is((select count(*)::integer from public.post_versions where post_id = 'a4000000-2000-4000-8000-000000000006'), 1, 'neither does the post of another club');

-- Schutz Minderjaehriger: Toni (minderjaehrig) hat Beitrag 2 geschrieben, eine erwachsene Person hat ihn
-- geaendert. Toni darf im Verein freigeben, die Schutzstufe bleibt trotzdem Erwachsenen vorbehalten.
insert into public.organization_memberships (organization_id, user_id, role) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001', 'organization_admin'),
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000002', 'social_manager');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000001', true);
select lives_ok($$select public.change_post_text('a4000000-2000-4000-8000-000000000002', (pg_temp.current_version(2)).id, 'Neu', 'Tippfehler behoben')$$, 'an adult corrects what a minor has written');
set local role postgres;
select is((select created_by_user_id from pg_temp.current_version(2)), 'a4000000-0000-4000-8000-000000000001', 'the current version is written by an adult');
select is((select array_agg(uid) from authz.resolve_review_route((pg_temp.current_version(2)).id) route, unnest(route.reviewer_user_ids) uid where route.label = 'Minderjährige:r Verfasser:in'),
  array['a4000000-0000-4000-8000-000000000001']::uuid[], 'only an adult can release what a minor has written, also after a correction');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000001', true);
select lives_ok($$select public.request_approval((pg_temp.current_version(2)).id)$$, 'the corrected post can be sent for approval');
set local role postgres;
select is((select count(*)::integer from public.approval_stages stage join public.approval_requests request on request.id = stage.approval_request_id
   where request.post_version_id = (pg_temp.current_version(2)).id and stage.is_minor_stage), 1, 'and has to pass that review');

-- Wer den Vorschlag erzeugt hat, darf ihn weiterschreiben, auch wenn jemand anderes ihn uebernommen hat.
insert into public.composition_sessions (organization_id, department_id, post_id, communication_goal, requested_formats, source_material, style_profile_snapshot, source_revision, input_hash, created_by) values
  ('a4000000-1000-4000-8000-000000000001', 'a4000000-1100-4000-8000-000000000001', 'a4000000-2000-4000-8000-000000000004', 'inform', '["text_post"]', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '{}', 1, repeat('4', 64), 'a4000000-0000-4000-8000-000000000003');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4000000-0000-4000-8000-000000000003', true);
select lives_ok($$select public.change_post_text('a4000000-2000-4000-8000-000000000004', (pg_temp.current_version(4)).id, 'Neu', 'Von der Person mit der Idee')$$, 'the person who started the suggestion may change it');

-- Ein Vorschlag aus einem alten Fenster ersetzt den Text dieser Person nicht.
set local role postgres;
insert into public.llm_provider_configurations (id, label, protocol, base_url, model) values
  ('a4000000-7200-4000-8000-000000000001', 'Text Provider', 'openai', 'https://provider.example.test', 'smoke-test-model');
insert into public.generation_candidates (id, organization_id, composition_session_id, generation_intent, status, input_hash, generated_content, provider_configuration_id, provider_model_id, provider_parameter_hash, prompt_template_version)
  select 'a4000000-7000-4000-8000-000000000004', session.organization_id, session.id, 'initial', 'ready', repeat('c', 64), '{"headline":"KI","caption":"Text der KI","safetyFlags":[]}'::jsonb,
         'a4000000-7200-4000-8000-000000000001', 'smoke-test-model', repeat('d', 64), 'v1'
    from public.composition_sessions session where session.post_id = 'a4000000-2000-4000-8000-000000000004';
select throws_ok($$select public.accept_text_generation_candidate('a4000000-7000-4000-8000-000000000004', 'a4000000-0000-4000-8000-000000000001')$$, 'P0001', 'text_changed_by_person', 'a suggestion does not replace what a person has written');
select is((select caption from pg_temp.current_version(4)), 'Von der Person mit der Idee', 'their text stays');

select * from finish();
rollback;
