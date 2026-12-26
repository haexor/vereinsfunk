begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

-- 2026122602: Einplanen auf mehrere Kanaele, Zeit aendern, Aufheben und der Stand des Beitrags aus
-- allen Kanaelen. Beitraege:
--   1: freigegeben, der ganze Weg bis erschienen.
--   2: freigegeben, ein Kanal scheitert, der andere erscheint.
--   3: gehoert einem fremden Verein.
--   4: auf einem Kanal erschienen, danach verliert die Freigabe ihre Gueltigkeit.
--   5: Kanaele werden nach dem Einplanen entzogen oder getrennt.
--   6: ein Kanal gescheitert, dann verliert die Freigabe ihre Gueltigkeit.
--   7: auf einem Kanal erschienen, dann wird die Einwilligung einer abgebildeten Person widerrufen.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'leitung@pgtap-scheduling.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mitarbeit@pgtap-scheduling.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values
  ('a3000000-1000-4000-8000-000000000001', 'PGTAP Einplanen', 'pgtap-einplanen'),
  ('a3000000-1000-4000-8000-000000000002', 'PGTAP Fremd', 'pgtap-einplanen-fremd');
insert into public.departments (id, organization_id, name, slug) values
  ('a3000000-1100-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('a3000000-1100-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000002', 'Fussball', 'fussball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'department_admin'),
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'editor');
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope) values
  ('a3000000-8000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'instagram', 'ext-1', 'Verein Instagram', 'organization'),
  ('a3000000-8000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'facebook', 'ext-2', 'Verein Facebook', 'organization'),
  ('a3000000-8000-4000-8000-000000000003', 'a3000000-1000-4000-8000-000000000001', 'linkedin', 'ext-3', 'Nicht erlaubt', 'organization');
insert into public.channel_scopes (organization_id, social_connection_id, scope, created_by) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-8000-4000-8000-000000000001', 'organization', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-8000-4000-8000-000000000002', 'organization', 'a3000000-0000-4000-8000-000000000001');
insert into public.posts (id, organization_id, department_id, status, created_by, current_version_id) values
  ('a3000000-2000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000001'),
  ('a3000000-2000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000002'),
  ('a3000000-2000-4000-8000-000000000003', 'a3000000-1000-4000-8000-000000000002', 'a3000000-1100-4000-8000-000000000002', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000003'),
  ('a3000000-2000-4000-8000-000000000004', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000004'),
  ('a3000000-2000-4000-8000-000000000005', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000005'),
  ('a3000000-2000-4000-8000-000000000006', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000006'),
  ('a3000000-2000-4000-8000-000000000007', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'approved', 'a3000000-0000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000007');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('a3000000-3000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000003', 'a3000000-1000-4000-8000-000000000002', 'a3000000-2000-4000-8000-000000000003', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000004', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000004', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000005', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000005', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000006', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000006', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000007', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000007', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001');

-- Status aller Kanaele eines Beitrags, dazu der Beitrag selbst.
create function pg_temp.state(post_number text) returns text language sql security definer as $$
  select post.status::text || ':' || coalesce((
    select string_agg(publication.platform || '=' || publication.status, ',' order by publication.platform)
      from public.publications publication where publication.post_version_id = post.current_version_id), '')
    from public.posts post where post.id = ('a3000000-2000-4000-8000-00000000000' || post_number)::uuid
$$;
create function pg_temp.publication(post_number text, target_platform text) returns uuid language sql security definer as $$
  select id from public.publications where platform = target_platform and post_version_id = ('a3000000-3000-4000-8000-00000000000' || post_number)::uuid
$$;

-- Wer nicht veroeffentlichen darf, kann nichts davon.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000002', true);
select throws_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000001', array['a3000000-8000-4000-8000-000000000001']::uuid[], '2099-05-01T10:00:00Z')$$,
  'P0001', 'insufficient_permission', 'an editor cannot schedule'
);
select throws_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000001', null)$$, 'P0001', 'insufficient_permission', 'an editor cannot change the time');
select throws_ok($$select public.cancel_post_publications('a3000000-2000-4000-8000-000000000001')$$, 'P0001', 'insufficient_permission', 'an editor cannot cancel');
select throws_ok($$select public.settle_post_publications('a3000000-2000-4000-8000-000000000001')$$, '42501', null, 'a person cannot settle a post');

select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000001', true);
select throws_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000003', array['a3000000-8000-4000-8000-000000000001']::uuid[], null)$$,
  'P0001', 'insufficient_permission', 'a post of another club cannot be scheduled'
);
select throws_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000003', null)$$, 'P0001', 'insufficient_permission', 'nor moved');
select throws_ok($$select public.cancel_post_publications('a3000000-2000-4000-8000-000000000003')$$, 'P0001', 'insufficient_permission', 'nor cancelled');

-- Alle Kanaele oder keiner.
select throws_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000001', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000003']::uuid[], '2099-05-01T10:00:00Z')$$,
  'P0001', 'channel_not_allowed', 'one channel that is not allowed stops all of them'
);
select is(pg_temp.state('1'), 'approved:', 'nothing was scheduled');
select throws_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000001', '{}'::uuid[], '2099-05-01T10:00:00Z')$$,
  'P0001', 'channel_not_allowed', 'without a channel there is nothing to schedule'
);
select lives_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000001', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002','a3000000-8000-4000-8000-000000000001']::uuid[], '2099-05-01T10:00:00Z')$$,
  'two channels are scheduled at once, a repeated one counts once'
);
select is(pg_temp.state('1'), 'scheduled:facebook=queued,instagram=queued', 'both channels wait');

-- Zeit aendern gilt fuer beide.
select lives_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000001', '2099-06-01T10:00:00Z')$$, 'the time can be changed');
select is(
  (select string_agg(distinct scheduled_for::text || '/' || schedule_revision, ',') from public.publications where post_version_id = 'a3000000-3000-4000-8000-000000000001'),
  (select '2099-06-01T10:00:00Z'::timestamptz::text || '/2'), 'both channels have the new time'
);
select is((select scheduled_for from public.posts where id = 'a3000000-2000-4000-8000-000000000001'), '2099-06-01T10:00:00Z'::timestamptz, 'and so has the post');

-- Noch nicht faellig: Der Start wartet, auch wenn der Aufruf mit einer alten Zeit kam.
set local role postgres;
select is(public.claim_publication_for_execution(pg_temp.publication('1', 'instagram')), 'not_due_yet', 'a publication that was moved is not started');
select is(pg_temp.state('1'), 'scheduled:facebook=queued,instagram=queued', 'and stays scheduled');

-- Aufheben, dann neu einplanen.
set local role authenticated;
select is(public.cancel_post_publications('a3000000-2000-4000-8000-000000000001'), 'approved', 'a schedule can be cancelled');
select is(pg_temp.state('1'), 'approved:facebook=cancelled,instagram=cancelled', 'nothing is scheduled any more');
select is((select scheduled_for from public.posts where id = 'a3000000-2000-4000-8000-000000000001'), null, 'the post has no date');
select throws_ok($$select public.cancel_post_publications('a3000000-2000-4000-8000-000000000001')$$, 'P0001', 'invalid_status', 'there is nothing left to cancel');
select throws_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000001', null)$$, 'P0001', 'invalid_status', 'nor to move');
select lives_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000001', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null)$$,
  'a cancelled post can be scheduled again, without a time it is due now'
);

-- Aufheben gegen Start: Was laeuft, bleibt; was noch wartet, faellt weg.
set local role postgres;
select is(public.claim_publication_for_execution(pg_temp.publication('1', 'instagram')), 'claimed', 'a due publication starts');
select is(public.claim_publication_for_execution(pg_temp.publication('1', 'instagram')), 'invalid_status', 'but only once');
set local role authenticated;
select is(public.cancel_post_publications('a3000000-2000-4000-8000-000000000001'), 'scheduled', 'cancelling reaches only the channel that has not started');
select is(pg_temp.state('1'), 'scheduled:facebook=cancelled,instagram=uploading', 'the running one is untouched');
select throws_ok($$select public.cancel_post_publications('a3000000-2000-4000-8000-000000000001')$$, 'P0001', 'invalid_status', 'a started publication cannot be cancelled');
set local role postgres;
update public.publications set status = 'published' where id = pg_temp.publication('1', 'instagram');
select is(public.settle_post_publications('a3000000-2000-4000-8000-000000000001'), 'published', 'a post is published once no channel is left');

-- Ein Kanal scheitert.
set local role authenticated;
select public.schedule_post_publications('a3000000-3000-4000-8000-000000000002', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null);
set local role postgres;
update public.publications set status = 'published' where id = pg_temp.publication('2', 'instagram');
select is(public.settle_post_publications('a3000000-2000-4000-8000-000000000002'), 'scheduled', 'one channel is not enough');
update public.publications set status = 'failed' where id = pg_temp.publication('2', 'facebook');
select is(public.settle_post_publications('a3000000-2000-4000-8000-000000000002'), 'partially_published', 'a failed channel is visible on the post');
set local role authenticated;
select lives_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000002', null)$$, 'a failed channel can be tried again');
select is(pg_temp.state('2'), 'scheduled:facebook=queued,instagram=published', 'the published one is left alone');
select is(public.cancel_post_publications('a3000000-2000-4000-8000-000000000002'), 'published', 'without the failed channel the post is published');

-- Die Freigabe faellt weg, nachdem der Beitrag schon auf einem Kanal steht: Er geht nicht zurueck.
select public.schedule_post_publications('a3000000-3000-4000-8000-000000000004', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null);
set local role postgres;
update public.publications set status = 'published' where id = pg_temp.publication('4', 'instagram');
insert into public.approval_requests (organization_id, post_id, post_version_id, invalidated_at) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000004', 'a3000000-3000-4000-8000-000000000004', now());
select is(public.claim_publication_for_execution(pg_temp.publication('4', 'facebook')), 'approval_invalidated', 'the second channel is stopped');
select is(pg_temp.state('4'), 'published:facebook=cancelled,instagram=published', 'the post counts as published where it already is');

-- Ein Kanal wird nach dem Einplanen entzogen oder getrennt: Dort erscheint nichts mehr, und der Beitrag
-- sagt es, statt still zu warten.
set local role authenticated;
select public.schedule_post_publications('a3000000-3000-4000-8000-000000000005', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], '2099-05-01T10:00:00Z');
set local role postgres;
delete from public.channel_scopes where social_connection_id = 'a3000000-8000-4000-8000-000000000002';
select is(public.claim_publication_for_execution(pg_temp.publication('5', 'facebook')), 'not_due_yet', 'a withdrawn channel does not matter before its time');
update public.publications set scheduled_for = now() where post_version_id = 'a3000000-3000-4000-8000-000000000005';
select is(public.claim_publication_for_execution(pg_temp.publication('5', 'facebook')), 'channel_not_allowed', 'nothing is sent to a channel that was withdrawn');
select is(pg_temp.state('5'), 'scheduled:facebook=failed,instagram=queued', 'the channel counts as failed');
select is(
  (select error_class from public.publication_attempts where publication_id = pg_temp.publication('5', 'facebook')), 'channel_not_allowed', 'and the reason is kept'
);
set local role authenticated;
select lives_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000005', null)$$, 'a channel that is not allowed does not hold up the others');
select is(pg_temp.state('5'), 'scheduled:facebook=failed,instagram=queued', 'it stays failed');
set local role postgres;
-- Sieben Tage vor Ablauf des Zugangs steht ein Kanal auf action_required, senden kann er noch.
update public.social_connections set status = 'action_required' where id = 'a3000000-8000-4000-8000-000000000001';
select is(public.claim_publication_for_execution(pg_temp.publication('5', 'instagram')), 'claimed', 'a channel that soon needs a new login still sends');
update public.publications set status = 'queued' where id = pg_temp.publication('5', 'instagram');
update public.social_connections set status = 'disconnected', archived_at = now() where id = 'a3000000-8000-4000-8000-000000000001';
select is(public.claim_publication_for_execution(pg_temp.publication('5', 'instagram')), 'channel_not_allowed', 'nothing is sent to a disconnected channel');
set local role authenticated;
select throws_ok($$select public.reschedule_post_publications('a3000000-2000-4000-8000-000000000005', null)$$, 'P0001', 'channel_not_allowed', 'without any allowed channel there is no new time');
select is(pg_temp.state('5'), 'scheduled:facebook=failed,instagram=failed', 'and nothing changes');
select is(public.cancel_post_publications('a3000000-2000-4000-8000-000000000005'), 'approved', 'other channels can be chosen after giving up');
set local role postgres;
update public.social_connections set status = 'active', archived_at = null where id = 'a3000000-8000-4000-8000-000000000001';
insert into public.channel_scopes (organization_id, social_connection_id, scope, created_by) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-8000-4000-8000-000000000002', 'organization', 'a3000000-0000-4000-8000-000000000001');

-- Geht der Beitrag zurueck, darf ein gescheiterter Kanal das erneute Einplanen nicht blockieren.
set local role authenticated;
select public.schedule_post_publications('a3000000-3000-4000-8000-000000000006', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null);
set local role postgres;
update public.publications set status = 'failed' where id = pg_temp.publication('6', 'instagram');
insert into public.approval_requests (organization_id, post_id, post_version_id, invalidated_at) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000006', 'a3000000-3000-4000-8000-000000000006', now());
select is(public.claim_publication_for_execution(pg_temp.publication('6', 'facebook')), 'approval_invalidated', 'the waiting channel is stopped');
select is(pg_temp.state('6'), 'changes_requested:facebook=cancelled,instagram=cancelled', 'the post goes back and no channel is left over');
delete from public.approval_requests where post_id = 'a3000000-2000-4000-8000-000000000006';
update public.posts set status = 'approved' where id = 'a3000000-2000-4000-8000-000000000006';
set local role authenticated;
select lives_ok(
  $$select public.schedule_post_publications('a3000000-3000-4000-8000-000000000006', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null)$$,
  'both channels can be scheduled again after a new approval'
);

-- Ein Widerruf storniert, was wartet; der Beitrag bleibt danach nicht als geplant stehen.
set local role postgres;
insert into public.consent_records (id, organization_id, pseudonymous_subject_ref, scope, signer_role, guardian_confirmed, signed_at, evidence_path, created_by) values
  ('a3000000-4000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', gen_random_uuid(), 'Fotos', 'self', false, current_date, 'x', 'a3000000-0000-4000-8000-000000000001');
insert into public.media_assets (id, organization_id, department_id, bucket_id, object_path, mime_type, byte_size, upload_status, scan_status, created_by) values
  ('a3000000-5000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'raw-media', 'organizations/x/einplanen.jpg', 'image/jpeg', 1024, 'ready', 'clean', 'a3000000-0000-4000-8000-000000000001');
insert into public.face_regions (organization_id, media_asset_id, x, y, width, height, source, subject_kind, decision, consent_record_id) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-5000-4000-8000-000000000001', 0.1, 0.1, 0.2, 0.2, 'manual', 'adult', 'consented', 'a3000000-4000-4000-8000-000000000001');
insert into public.media_derivatives (id, organization_id, media_asset_id, recipe, recipe_version, object_path, sha256, mime_type, byte_size, status) values
  ('a3000000-6000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-5000-4000-8000-000000000001', '{}'::jsonb, 'v1', 'organizations/x/einplanen-1.jpg', repeat('a', 64), 'image/jpeg', 512, 'ready');
insert into public.post_media (organization_id, post_version_id, media_derivative_id, position, role) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000007', 'a3000000-6000-4000-8000-000000000001', 0, 'primary');
update public.media_assets set people_reviewed_at = now() where id = 'a3000000-5000-4000-8000-000000000001';
update public.posts set status = 'approved' where id = 'a3000000-2000-4000-8000-000000000007';
set local role authenticated;
select public.schedule_post_publications('a3000000-3000-4000-8000-000000000007', array['a3000000-8000-4000-8000-000000000001','a3000000-8000-4000-8000-000000000002']::uuid[], null);
set local role postgres;
update public.publications set status = 'published' where id = pg_temp.publication('7', 'instagram');
set local role service_role;
select lives_ok($$update public.consent_records set revoked_at = now(), revoked_by = 'organization' where id = 'a3000000-4000-4000-8000-000000000001'$$, 'a consent can be revoked while a post is appearing');
-- Dieselbe Reihenfolge wie beim Senden: erst der Beitrag, dann seine Kanaele. Sonst sperren sich beide gegenseitig.
select is(
  (select action_timing::text from information_schema.triggers where event_object_schema = 'public' and trigger_name = 'lock_posts_before_consent_revocation'),
  'BEFORE', 'the posts are locked before any channel is cancelled'
);
select is(pg_temp.state('7'), 'published:facebook=cancelled,instagram=published', 'the post counts as published where it already is');

set local role postgres;
select is(
  (select string_agg(action, ',' order by action) from (select distinct action from public.audit_events
    where organization_id = 'a3000000-1000-4000-8000-000000000001' and actor_user_id = 'a3000000-0000-4000-8000-000000000001' and entity_type = 'posts') actions),
  'post.schedule_cancelled,post.schedule_changed,post.scheduled', 'every step is audited'
);
select ok(not has_function_privilege('anon', 'public.schedule_post_publications(uuid, uuid[], timestamptz)', 'execute'), 'nobody without an account can schedule');

select * from finish();
rollback;
