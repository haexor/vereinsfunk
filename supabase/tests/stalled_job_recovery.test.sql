begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '25050000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@pgtap-stalled.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values
  ('25050000-1000-4000-8000-000000000001', 'PGTAP Stalled Verein', 'pgtap-stalled-verein');
insert into public.departments (id, organization_id, name, slug) values
  ('25050000-1100-4000-8000-000000000001', '25050000-1000-4000-8000-000000000001', 'Vorstand', 'vorstand');
insert into public.organization_memberships (organization_id, user_id, role) values
  ('25050000-1000-4000-8000-000000000001', '25050000-0000-4000-8000-000000000001', 'organization_admin');

-- ===========================================================================================
-- Marken-Analyse: ein Job ohne Lebenszeichen blockiert keinen neuen Lauf, ein lebender schon.
-- updated_at setzt ein Trigger, deshalb wird die Zeile fuer das Altern an ihm vorbei geschrieben.
-- ===========================================================================================
create function pg_temp.age_job(new_status text, age interval) returns void language plpgsql as $$
begin
  alter table public.brand_website_analysis_jobs disable trigger set_brand_website_analysis_jobs_updated_at;
  update public.brand_website_analysis_jobs set status = new_status, updated_at = now() - age
    where organization_id = '25050000-1000-4000-8000-000000000001';
  alter table public.brand_website_analysis_jobs enable trigger set_brand_website_analysis_jobs_updated_at;
end $$;
create function pg_temp.start_analysis() returns jsonb language sql as $$
  select public.start_brand_website_analysis('25050000-1000-4000-8000-000000000001', 'https://verein.example.org', '25050000-0000-4000-8000-000000000001')
$$;

select pg_temp.start_analysis();
select pg_temp.age_job('running', interval '14 minutes');
select throws_ok('select pg_temp.start_analysis()', 'P0001', 'analysis_in_progress', 'a job with recent progress still blocks a second run');

select pg_temp.age_job('running', interval '16 minutes');
insert into public.workflow_runs (organization_id, department_id, workflow_name, entity_id, source_revision, purpose, technical_status, correlation_id, worker_lease_until, worker_lease_token)
  select organization_id, '25050000-1100-4000-8000-000000000001', 'analyze-website-branding', id, revision, 'default', 'running', gen_random_uuid(), now() + interval '1 minute', gen_random_uuid()
    from public.brand_website_analysis_jobs where organization_id = '25050000-1000-4000-8000-000000000001';
select throws_ok('select pg_temp.start_analysis()', 'P0001', 'analysis_in_progress', 'an old job whose worker still holds its lease blocks a second run');

update public.workflow_runs set worker_lease_until = now() - interval '1 minute' where organization_id = '25050000-1000-4000-8000-000000000001';
select lives_ok('select pg_temp.start_analysis()', 'a running job without a live lease can be restarted');
select results_eq(
  $$select status, revision from public.brand_website_analysis_jobs where organization_id = '25050000-1000-4000-8000-000000000001'$$,
  $$values ('pending'::text, 2)$$, 'the restart takes a new revision, which fences out the lost run');

select pg_temp.age_job('pending', interval '16 minutes');
select lives_ok('select pg_temp.start_analysis()', 'a pending job whose delivery got lost can be restarted');

-- ===========================================================================================
-- Vision-Vergleich: ein abgestuerzter Lauf wird abgeschlossen, nicht erneut ausgefuehrt.
-- ===========================================================================================
delete from public.vision_provider_comparison_runs;
insert into public.vision_provider_comparison_runs (id, website_url, status, requested_by, created_at, updated_at) values
  ('25050000-2000-4000-8000-000000000001', 'https://alt.example.org', 'running', '25050000-0000-4000-8000-000000000001', now() - interval '1 hour', now() - interval '16 minutes'),
  ('25050000-2000-4000-8000-000000000002', 'https://laeuft.example.org', 'running', '25050000-0000-4000-8000-000000000001', now() - interval '1 hour', now() - interval '9 minutes'),
  ('25050000-2000-4000-8000-000000000003', 'https://neu.example.org', 'pending', '25050000-0000-4000-8000-000000000001', now(), now());
select is((select id from public.claim_pending_vision_provider_comparison_run()), '25050000-2000-4000-8000-000000000003', 'the pending run is claimed, not the lost one');
select results_eq(
  $$select status, error_reason from public.vision_provider_comparison_runs where id = '25050000-2000-4000-8000-000000000001'$$,
  $$values ('failed'::text, 'website_analysis_failed'::text)$$, 'a run without progress for 15 minutes ends as failed');
select is((select status from public.vision_provider_comparison_runs where id = '25050000-2000-4000-8000-000000000002'), 'running', 'a run that is still within its time stays untouched');
select is((select status from public.vision_provider_comparison_runs where id = '25050000-2000-4000-8000-000000000003'), 'running', 'the claimed run is running');

-- ===========================================================================================
-- Textkandidaten: nur ein zugestellter, aber nie uebernommener 'pending'-Kandidat ist verwaist.
-- ===========================================================================================
update public.generation_candidates set updated_at = now() where status in ('pending', 'generating');
insert into public.composition_sessions (id, organization_id, department_id, communication_goal, requested_formats, source_material, style_profile_snapshot, source_revision, input_hash, status, created_by) values
  ('25050000-3000-4000-8000-000000000001', '25050000-1000-4000-8000-000000000001', '25050000-1100-4000-8000-000000000001', 'inform', '["text_post"]', '{"facts":{"title":"x"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '{}', 1, repeat('a', 64), 'queued', '25050000-0000-4000-8000-000000000001');
insert into public.generation_candidates (id, organization_id, composition_session_id, generation_intent, status, input_hash, round_input_hash, updated_at, generation_lease_token) values
  ('25050000-3100-4000-8000-000000000001', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'pending', repeat('1', 64), repeat('b', 64), now() - interval '2 hours', null), -- verwaist
  ('25050000-3100-4000-8000-000000000002', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'pending', repeat('2', 64), repeat('b', 64), now() - interval '2 hours', null), -- noch nicht versendet
  ('25050000-3100-4000-8000-000000000003', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'pending', repeat('3', 64), repeat('b', 64), now() - interval '2 hours', null), -- gerade erst versendet
  ('25050000-3100-4000-8000-000000000004', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'pending', repeat('4', 64), repeat('b', 64), now() - interval '2 hours', null), -- Worker haelt den Lease
  ('25050000-3100-4000-8000-000000000005', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'pending', repeat('5', 64), repeat('b', 64), now() - interval '2 minutes', null), -- zwischen zwei Versuchen
  ('25050000-3100-4000-8000-000000000006', '25050000-1000-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', 'initial', 'generating', repeat('6', 64), repeat('b', 64), now() - interval '16 minutes', gen_random_uuid()); -- Worker haelt den Lease
insert into public.workflow_outbox (organization_id, department_id, workflow_name, entity_id, source_revision, purpose, correlation_id, status, dispatched_at, payload)
  select c.organization_id, '25050000-1100-4000-8000-000000000001', 'generate-text-post', c.composition_session_id, 1, 'initial:' || c.id, '25050000-9000-4000-8000-000000000001',
    case when c.id = '25050000-3100-4000-8000-000000000002' then 'pending' else 'dispatched' end,
    case c.id when '25050000-3100-4000-8000-000000000002' then null when '25050000-3100-4000-8000-000000000003' then now() - interval '5 minutes' else now() - interval '2 hours' end,
    jsonb_build_object('entityId', c.composition_session_id, 'organizationId', c.organization_id, 'candidateId', c.id, 'departmentId', '25050000-1100-4000-8000-000000000001',
      'departmentConcurrencyKey', '25050000-1100-4000-8000-000000000001', 'correlationId', '25050000-9000-4000-8000-000000000001', 'sourceRevision', 1, 'purpose', 'initial:' || c.id, 'idempotencyKey', 'stalled:' || c.id)
    from public.generation_candidates c where c.composition_session_id = '25050000-3000-4000-8000-000000000001';
insert into public.workflow_runs (organization_id, department_id, workflow_name, entity_id, source_revision, purpose, technical_status, correlation_id, worker_lease_until, worker_lease_token)
  select c.organization_id, '25050000-1100-4000-8000-000000000001', 'generate-text-post', c.composition_session_id, 1, 'initial:' || c.id, 'running', gen_random_uuid(),
    case when c.id = '25050000-3100-4000-8000-000000000001' then now() - interval '1 minute' else now() + interval '1 minute' end, gen_random_uuid()
    from public.generation_candidates c
    where c.id in ('25050000-3100-4000-8000-000000000001', '25050000-3100-4000-8000-000000000004', '25050000-3100-4000-8000-000000000006');

select results_eq('select id from public.claim_stalled_generation_candidates(10)', $$values ('25050000-3100-4000-8000-000000000001'::uuid)$$,
  'only the delivered candidate that no live worker holds is claimed');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000001'), 'generating', 'the claimed candidate leaves pending');
select isnt((select generation_lease_token from public.generation_candidates where id = '25050000-3100-4000-8000-000000000001'), null, 'the claim carries a lease token');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000002'), 'pending', 'a candidate that is merely queued in the outbox stays pending');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000003'), 'pending', 'a candidate dispatched a moment ago stays pending');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000004'), 'pending', 'a candidate whose worker holds a live lease stays pending');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000005'), 'pending', 'a candidate released between two attempts stays pending');
select is((select count(*)::integer from public.claim_stalled_generation_candidates(10)), 0, 'a second scan finds nothing');

-- Eine verspaetete Zustellung des urspruenglichen Auftrags darf nichts mehr schreiben.
select throws_ok(
  $$select public.acquire_generation_candidate('25050000-3100-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', '25050000-1000-4000-8000-000000000001')$$,
  'P0001', 'generation_candidate_still_in_progress', 'a late delivery cannot take over a claimed candidate');
select lives_ok(
  $$select public.finalize_stalled_generation_recovery('25050000-3100-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', (select generation_lease_token from public.generation_candidates where id = '25050000-3100-4000-8000-000000000001'))$$,
  'the claimed candidate can be finalized');
select is((select status::text from public.generation_candidates where id = '25050000-3100-4000-8000-000000000001'), 'failed', 'the finalized candidate is failed');
select is(public.acquire_generation_candidate('25050000-3100-4000-8000-000000000001', '25050000-3000-4000-8000-000000000001', '25050000-1000-4000-8000-000000000001'), null,
  'a delivery after the finalization is a no-op');

-- Rechte bleiben dem Worker vorbehalten.
select ok(not has_function_privilege('authenticated', 'public.start_brand_website_analysis(uuid, text, uuid, uuid)', 'execute'), 'authenticated cannot start an analysis directly');
select ok(not has_function_privilege('authenticated', 'public.claim_pending_vision_provider_comparison_run()', 'execute'), 'authenticated cannot claim a comparison run');
select ok(not has_function_privilege('authenticated', 'public.claim_stalled_generation_candidates(integer)', 'execute'), 'authenticated cannot claim candidates');
select ok(has_function_privilege('service_role', 'public.claim_stalled_generation_candidates(integer)', 'execute')
  and has_function_privilege('service_role', 'public.claim_pending_vision_provider_comparison_run()', 'execute'), 'service_role can claim');
select ok(has_function_privilege('service_role', 'public.start_brand_website_analysis(uuid, text, uuid, uuid)', 'execute'), 'service_role can start an analysis');

select * from finish();
rollback;
