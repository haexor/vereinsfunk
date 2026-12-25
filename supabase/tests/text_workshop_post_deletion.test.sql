begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '71000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@pgtap-workshop-deletion.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values ('71000000-1000-4000-8000-000000000001', 'PGTAP Workshop Deletion Verein', 'pgtap-workshop-deletion-verein');
insert into public.departments (id, organization_id, name, slug) values ('71000000-1100-4000-8000-000000000001', '71000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('71000000-1000-4000-8000-000000000001', '71000000-1100-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001', 'department_admin');
insert into public.llm_provider_configurations (id, label, protocol, base_url, model, is_active) values
  ('71000000-5000-4000-8000-000000000001', 'Workshop Deletion', 'openai', 'https://api.example.test', 'test-model', false);
insert into public.content_style_profiles (id, organization_id, department_id, name, slug, description, style_rules, created_by) values
  ('71000000-6000-4000-8000-000000000001', '71000000-1000-4000-8000-000000000001', '71000000-1100-4000-8000-000000000001', 'Stil', 'stil', 'Beschreibung', '{}', '71000000-0000-4000-8000-000000000001');

create temporary table workshop as
  select public.create_text_generation_session(
    '71000000-1000-4000-8000-000000000001', '71000000-1100-4000-8000-000000000001', null, 'inform', '["text_post"]',
    '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '71000000-6000-4000-8000-000000000001', '{"name":"Stil"}', '{}',
    array['facebook'], 500, 0.6, 1, repeat('a', 64), repeat('b', 64), 'initial', null, '71000000-0000-4000-8000-000000000001',
    gen_random_uuid(), 'generate-text:deletion:1', array['71000000-5000-4000-8000-000000000001']::uuid[]
  ) as result;
update public.generation_candidates
  set status = 'ready', generated_content = '{"caption":"Text"}', provider_model_id = 'test-model', provider_parameter_hash = repeat('c', 64), prompt_template_version = 'v1'
  where organization_id = '71000000-1000-4000-8000-000000000001';
create temporary table accepted as
  select id as candidate_id, public.accept_text_generation_candidate(id, '71000000-0000-4000-8000-000000000001', null) as result
  from public.generation_candidates where organization_id = '71000000-1000-4000-8000-000000000001';

-- 1-7: der uebernommene Beitrag verschwindet samt Version und Nachweis; Sitzung und Textvorschlag
-- bleiben im Verein und der Vorschlag laesst sich erneut uebernehmen.
select is((select count(*)::integer from public.post_generation_provenance where organization_id = '71000000-1000-4000-8000-000000000001'), 1,
  'the accepted post carries a provenance row before the deletion');
select lives_ok(
  $$select public.delete_post_if_deletable((result->>'postId')::uuid) from accepted$$,
  'an accepted workshop post can be deleted'
);
select is((select count(*)::integer from public.posts where organization_id = '71000000-1000-4000-8000-000000000001'), 0, 'the post is gone');
select is((select count(*)::integer from public.post_generation_provenance where organization_id = '71000000-1000-4000-8000-000000000001'), 0,
  'the provenance row disappears together with the version it documents');
select is((select count(*)::integer from public.composition_sessions where organization_id = '71000000-1000-4000-8000-000000000001' and post_id is null), 1,
  'the session keeps its organization and only loses the post reference');
select results_eq(
  $$select status::text, accepted_post_version_id from public.generation_candidates where organization_id = '71000000-1000-4000-8000-000000000001'$$,
  $$values ('ready', null::uuid)$$,
  'the candidate is offered again instead of pointing at a deleted version'
);
create temporary table accepted_again as
  select public.accept_text_generation_candidate(candidate_id, '71000000-0000-4000-8000-000000000001', null) as result from accepted;
select is((select (again.result->>'alreadyAccepted')::boolean = false and again.result->>'postId' <> first.result->>'postId' from accepted_again again, accepted first), true,
  'accepting the candidate again creates a new post');

-- 8-9: ein in einer Sitzung verwendetes Stilprofil laesst sich loeschen, der Snapshot bleibt.
select lives_ok(
  $$delete from public.content_style_profiles where id = '71000000-6000-4000-8000-000000000001'$$,
  'a style profile used by a session can be deleted'
);
select results_eq(
  $$select style_profile_id, style_profile_snapshot->>'name' from public.composition_sessions where organization_id = '71000000-1000-4000-8000-000000000001'$$,
  $$values (null::uuid, 'Stil')$$,
  'the session keeps the style snapshot'
);

-- 10: der Nachweis bleibt unveraenderlich, solange seine Beitragsversion besteht.
select throws_ok(
  $$delete from public.composition_sessions where organization_id = '71000000-1000-4000-8000-000000000001'$$,
  'P0001', 'post generation provenance is immutable', 'a session cannot be removed from under an existing provenance row'
);

-- 11: kein zusammengesetzter Fremdschluessel darf beim Loeschen seine organization_id leeren.
select is_empty(
  $$select conname from pg_constraint
      where contype = 'f' and connamespace = 'public'::regnamespace and confdeltype in ('n', 'd')
        and cardinality(conkey) > 1 and confdelsetcols is null$$,
  'every composite set-null foreign key names the columns it clears'
);

-- 12-15: ein archivierter Kanal blockiert dasselbe Konto nicht mehr, ein aktiver weiterhin.
insert into public.social_connections (organization_id, platform, external_account_id, display_name, status, owner_scope, archived_at) values
  ('71000000-1000-4000-8000-000000000001', 'facebook', 'page-1', 'Alt', 'disconnected', 'organization', now());
select lives_ok(
  $$insert into public.social_connections (organization_id, platform, external_account_id, display_name, status, owner_scope) values ('71000000-1000-4000-8000-000000000001', 'facebook', 'page-1', 'Neu', 'active', 'organization')$$,
  'an archived channel does not block connecting the same account again'
);
select throws_ok(
  $$insert into public.social_connections (organization_id, platform, external_account_id, display_name, status, owner_scope) values ('71000000-1000-4000-8000-000000000001', 'facebook', 'page-1', 'Doppelt', 'active', 'organization')$$,
  '23505', null, 'negative: a second active channel for the same account is rejected'
);
select lives_ok(
  $$update public.social_connections set archived_at = now(), status = 'disconnected' where organization_id = '71000000-1000-4000-8000-000000000001' and display_name = 'Neu'$$,
  'the same account can be archived more than once'
);
select is((select count(*)::integer from public.social_connections where organization_id = '71000000-1000-4000-8000-000000000001' and external_account_id = 'page-1'), 2,
  'both archived rows are kept');

-- 16-18: war der Beitrag schon in der Freigabe oder eingeplant, wird das Loeschen gemeldet abgelehnt.
insert into public.posts (id, organization_id, department_id, status, created_by) values
  ('71000000-2000-4000-8000-000000000001', '71000000-1000-4000-8000-000000000001', '71000000-1100-4000-8000-000000000001', 'changes_requested', '71000000-0000-4000-8000-000000000001'),
  ('71000000-2000-4000-8000-000000000002', '71000000-1000-4000-8000-000000000001', '71000000-1100-4000-8000-000000000001', 'draft_ready', '71000000-0000-4000-8000-000000000001');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('71000000-3000-4000-8000-000000000001', '71000000-1000-4000-8000-000000000001', '71000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', '71000000-0000-4000-8000-000000000001'),
  ('71000000-3000-4000-8000-000000000002', '71000000-1000-4000-8000-000000000001', '71000000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', '71000000-0000-4000-8000-000000000001');
insert into public.approval_requests (organization_id, post_id, post_version_id) values
  ('71000000-1000-4000-8000-000000000001', '71000000-2000-4000-8000-000000000001', '71000000-3000-4000-8000-000000000001');
insert into public.publications (organization_id, post_version_id, social_connection_id, platform, status, idempotency_key)
  select organization_id, '71000000-3000-4000-8000-000000000002', id, 'facebook', 'cancelled', 'pgtap-deletion-cancelled'
    from public.social_connections where organization_id = '71000000-1000-4000-8000-000000000001' and display_name = 'Neu';
select throws_ok(
  $$select public.delete_post_if_deletable('71000000-2000-4000-8000-000000000001')$$,
  'P0001', 'post_not_deletable: has_history', 'a post with an approval request is kept as evidence'
);
select throws_ok(
  $$select public.delete_post_if_deletable('71000000-2000-4000-8000-000000000002')$$,
  'P0001', 'post_not_deletable: has_history', 'a post with a cancelled publication is kept as evidence'
);
select is((select count(*)::integer from public.posts where id in ('71000000-2000-4000-8000-000000000001', '71000000-2000-4000-8000-000000000002')), 2,
  'both posts still exist');

select * from finish();
rollback;
