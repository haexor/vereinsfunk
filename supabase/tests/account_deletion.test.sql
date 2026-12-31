begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- 2026123108: Eine Person loescht ihr Konto, der Verein behaelt seine Eintraege.
-- 1 Inhaberin, 2 zweite Inhaberin (befristet), 3 Trainer, 4 Betreiber, 5 Inhaberin eines fremden Vereins.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', '{}', '{}', now(), now()
    from (values
      ('a8000000-0000-4000-8000-000000000001', 'owner@pgtap-deletion.local'),
      ('a8000000-0000-4000-8000-000000000002', 'second@pgtap-deletion.local'),
      ('a8000000-0000-4000-8000-000000000003', 'coach@pgtap-deletion.local'),
      ('a8000000-0000-4000-8000-000000000004', 'operator@pgtap-deletion.local'),
      ('a8000000-0000-4000-8000-000000000005', 'stranger@pgtap-deletion.local')) as account(id, email);
update public.profiles set display_name = 'Tom Trainer', avatar_path = 'avatars/tom.webp' where id = 'a8000000-0000-4000-8000-000000000003';
insert into public.organizations (id, name, slug) values
  ('a8000000-1000-4000-8000-000000000001', 'PGTAP Loeschen', 'pgtap-loeschen'),
  ('a8000000-1000-4000-8000-000000000002', 'PGTAP Fremd', 'pgtap-loeschen-fremd');
insert into public.departments (id, organization_id, name, slug) values
  ('a8000000-1100-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values
  ('a8000000-1200-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'A-Jugend');
insert into public.organization_memberships (organization_id, user_id, role, expires_at) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'organization_owner', null),
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000002', 'organization_owner', now() + interval '1 day'),
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'organization_admin', null),
  ('a8000000-1000-4000-8000-000000000002', 'a8000000-0000-4000-8000-000000000005', 'organization_owner', null);
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'department_admin');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'a8000000-1200-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'team_manager');
insert into public.platform_admins (user_id) values ('a8000000-0000-4000-8000-000000000004');
insert into public.directory_people (id, organization_id, first_name, last_name, profile_id) values
  ('a8000000-2000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'Tom', 'Trainer', 'a8000000-0000-4000-8000-000000000003'),
  ('a8000000-2000-4000-8000-000000000002', 'a8000000-1000-4000-8000-000000000002', 'Tom', 'Gast', 'a8000000-0000-4000-8000-000000000003');
insert into public.posts (id, organization_id, department_id, status, created_by) values
  ('a8000000-3000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'draft', 'a8000000-0000-4000-8000-000000000003');
insert into public.policy_settings (id, organization_id, scope, updated_by) values
  ('a8000000-4000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'organization', 'a8000000-0000-4000-8000-000000000001') on conflict do nothing;
insert into public.policy_reviewers (organization_id, policy_settings_id, kind, user_id, created_by)
  select organization_id, id, 'user', 'a8000000-0000-4000-8000-000000000003', 'a8000000-0000-4000-8000-000000000001'
    from public.policy_settings where organization_id = 'a8000000-1000-4000-8000-000000000001' and scope = 'organization';
insert into public.member_review_trust (organization_id, scope, user_id, granted_by) values
  ('a8000000-1000-4000-8000-000000000001', 'organization', 'a8000000-0000-4000-8000-000000000003', 'a8000000-0000-4000-8000-000000000001');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('a8000000-3100-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-3000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'a8000000-0000-4000-8000-000000000003');
insert into public.text_workshop_drafts (id, organization_id, department_id, payload, created_by) values
  ('a8000000-6000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', '{}', 'a8000000-0000-4000-8000-000000000003'),
  ('a8000000-6000-4000-8000-000000000002', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', '{}', 'a8000000-0000-4000-8000-000000000001');
insert into public.agent_conversations (id, organization_id, created_by) values
  ('a8000000-7000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003'),
  ('a8000000-7000-4000-8000-000000000002', 'a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001');
insert into public.composition_sessions (id, organization_id, department_id, communication_goal, source_material, requested_formats, style_profile_snapshot, effective_config_snapshot, target_platforms, max_characters, source_revision, input_hash, created_by, post_id) values
  ('a8000000-8000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'inform', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '["text_post"]', '{}', '{}', '{instagram}', 2200, 1, repeat('a', 64), 'a8000000-0000-4000-8000-000000000003', null),
  ('a8000000-8000-4000-8000-000000000002', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'inform', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '["text_post"]', '{}', '{}', '{instagram}', 2200, 1, repeat('b', 64), 'a8000000-0000-4000-8000-000000000003', 'a8000000-3000-4000-8000-000000000001');
insert into public.agent_messages (organization_id, conversation_id, role, content, retention_expires_at) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-7000-4000-8000-000000000001', 'user', 'Privat', now() + interval '1 day');

create function pg_temp.reasons(account text) returns text language sql as $$
  select coalesce(string_agg((entry ->> 'reason') || ':' || coalesce(entry ->> 'organizationName', '-'), ','), '')
    from jsonb_array_elements(public.account_deletion_blockers(account::uuid)) entry
$$;
create function pg_temp.remove(account text) returns void language sql as $$
  select public.delete_account(account::uuid, 'a8000000-9000-4000-8000-000000000001')
$$;

-- Hindernisse
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000001'), 'last_owner:PGTAP Loeschen', 'a temporary second owner does not replace the last owner');
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000002'), '', 'the temporary owner is free to go');
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000004'), 'platform_admin:-', 'an operator has to give up the role first');
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000003'), '', 'a coach has nothing to hand over');
insert into public.organization_profiles (organization_id, responsible_person_profile_id) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003')
  on conflict (organization_id) do update set responsible_person_profile_id = excluded.responsible_person_profile_id;
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000003'), 'responsible_person:PGTAP Loeschen', 'the person named in the imprint is needed');
select throws_ok($$select pg_temp.remove('a8000000-0000-4000-8000-000000000003')$$, 'P0001', 'account_deletion_blocked', 'negative: a blocked account is not deleted');
select is((select display_name from public.profiles where id = 'a8000000-0000-4000-8000-000000000003'), 'Tom Trainer', 'and keeps everything');
update public.organization_profiles set responsible_person_profile_id = null where organization_id = 'a8000000-1000-4000-8000-000000000001';
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope, editorial_responsible_profile_id) values
  ('a8000000-5000-4000-8000-000000000001', 'a8000000-1000-4000-8000-000000000001', 'instagram', 'ig-deletion', 'Instagram', 'organization', 'a8000000-0000-4000-8000-000000000003');
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000003'), 'editorial_responsible:PGTAP Loeschen', 'the person responsible for a channel is needed');
update public.social_connections set owner_scope = 'department', owner_department_id = 'a8000000-1100-4000-8000-000000000001' where id = 'a8000000-5000-4000-8000-000000000001';
select is(public.account_deletion_blockers('a8000000-0000-4000-8000-000000000003') #>> '{0,departmentName}', 'Fussball', 'a channel of a department names the department');
update public.social_connections set archived_at = now() where id = 'a8000000-5000-4000-8000-000000000001';
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000003'), '', 'an archived channel needs nobody');
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope, responsible_profile_id) values
  ('a8000000-5000-4000-8000-000000000002', 'a8000000-1000-4000-8000-000000000001', 'facebook', 'fb-deletion', 'Facebook', 'organization', 'a8000000-0000-4000-8000-000000000003');
update public.policy_settings set require_channel_responsible = true where organization_id = 'a8000000-1000-4000-8000-000000000001' and scope = 'organization';
select is(pg_temp.reasons('a8000000-0000-4000-8000-000000000003'), '', 'a duty nobody can hand over in the app does not hold anyone back');
update public.directory_people set is_minor = true where id = 'a8000000-2000-4000-8000-000000000001';

-- Loeschen
select lives_ok($$select pg_temp.remove('a8000000-0000-4000-8000-000000000003')$$, 'the coach deletes the account');
select results_eq(
  $$select display_name, avatar_path, deleted_at is not null from public.profiles where id = 'a8000000-0000-4000-8000-000000000003'$$,
  $$values ('Gelöschtes Konto', null::text, true)$$, 'name and picture are gone');
select is((select count(*)::int from public.organization_memberships where user_id = 'a8000000-0000-4000-8000-000000000003'), 0, 'no club membership');
select is((select count(*)::int from public.department_memberships where user_id = 'a8000000-0000-4000-8000-000000000003'), 0, 'no department membership');
select is((select count(*)::int from public.team_memberships where user_id = 'a8000000-0000-4000-8000-000000000003'), 0, 'no team membership');
select is((select count(*)::int from public.policy_reviewers where user_id = 'a8000000-0000-4000-8000-000000000003'), 0, 'no reviewer entry');
select is((select count(*)::int from public.member_review_trust where user_id = 'a8000000-0000-4000-8000-000000000003'), 0, 'no trust entry');
select results_eq(
  $$select first_name, profile_id from public.directory_people where id::text like 'a8000000-2000-%' order by id$$,
  $$values ('Tom', null::uuid), ('Tom', null::uuid)$$, 'the clubs keep the person without the account');
select is((select created_by from public.posts where id = 'a8000000-3000-4000-8000-000000000001'), 'a8000000-0000-4000-8000-000000000003'::uuid, 'the post stays unchanged');
select results_eq(
  $$select organization_id::text, actor_user_id::text, entity_id::text, metadata from public.audit_events where action = 'account.deleted' and entity_id = 'a8000000-0000-4000-8000-000000000003' order by 1$$,
  $$values ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'a8000000-0000-4000-8000-000000000003', '{}'::jsonb),
           ('a8000000-1000-4000-8000-000000000002', 'a8000000-0000-4000-8000-000000000003', 'a8000000-0000-4000-8000-000000000003', '{}'::jsonb)$$,
  'one audit entry per club, without personal data');
select is((select count(*)::int from public.organization_memberships where organization_id = 'a8000000-1000-4000-8000-000000000001'), 2, 'the other members stay');
select is((select display_name from public.profiles where id = 'a8000000-0000-4000-8000-000000000005') <> 'Gelöschtes Konto', true, 'negative: other accounts are untouched');
select ok(authz.has_minor_author('a8000000-3100-4000-8000-000000000001'), 'a post of a minor still needs the review by an adult');
select ok(not authz.is_profile_minor('a8000000-1000-4000-8000-000000000002', 'a8000000-0000-4000-8000-000000000003'), 'negative: another club learns nothing about the age');
select is((select string_agg(id::text, ',') from public.composition_sessions where created_by = 'a8000000-0000-4000-8000-000000000003'), 'a8000000-8000-4000-8000-000000000002', 'only the session of a post stays');
select ok(not authz.is_profile_minor('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001'), 'negative: nobody else counts as a minor');
select is((select string_agg(id::text, ',') from public.text_workshop_drafts where id::text like 'a8000000-6000-%'), 'a8000000-6000-4000-8000-000000000002', 'only the own drafts are gone');
select is((select string_agg(id::text, ',') from public.agent_conversations where id::text like 'a8000000-7000-%'), 'a8000000-7000-4000-8000-000000000002', 'only the own conversations are gone');
select is((select count(*)::int from public.agent_messages where conversation_id = 'a8000000-7000-4000-8000-000000000001'), 0, 'with their messages');
select is((select count(*)::int from public.social_connections where 'a8000000-0000-4000-8000-000000000003' in (responsible_profile_id, editorial_responsible_profile_id)), 0, 'no channel names the account');
select is((select array_agg(id) from public.pending_account_deletions() id where id::text like 'a8000000-%'), array['a8000000-0000-4000-8000-000000000003'::uuid], 'the access is still to be removed');
update auth.users set deleted_at = now() where id = 'a8000000-0000-4000-8000-000000000003';
select is((select count(*)::int from public.pending_account_deletions() id where id::text like 'a8000000-%'), 0, 'and is done once the auth service removed it');
select lives_ok($$select pg_temp.remove('a8000000-0000-4000-8000-000000000003')$$, 'a second call is harmless');
select is((select count(*)::int from public.audit_events where action = 'account.deleted' and entity_id = 'a8000000-0000-4000-8000-000000000003'), 2, 'and logs nothing again');

-- Ein geloeschtes Konto kommt nicht zurueck.
select throws_ok($$insert into public.organization_memberships (organization_id, user_id, role) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'organization_admin')$$, 'P0001', 'account_deleted', 'negative: no new club membership');
select throws_ok($$insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'department_admin')$$, 'P0001', 'account_deleted', 'negative: no new department membership');
select throws_ok($$insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'a8000000-1200-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003', 'team_manager')$$, 'P0001', 'account_deleted', 'negative: no new team membership');
select throws_ok($$insert into public.platform_admins (user_id) values ('a8000000-0000-4000-8000-000000000003')$$, 'P0001', 'account_deleted', 'negative: no operator role');
select throws_ok($$update public.directory_people set profile_id = 'a8000000-0000-4000-8000-000000000003' where id = 'a8000000-2000-4000-8000-000000000001'$$, 'P0001', 'account_deleted', 'negative: no person is linked again');
select throws_ok($$update public.social_connections set responsible_profile_id = 'a8000000-0000-4000-8000-000000000003' where id = 'a8000000-5000-4000-8000-000000000002'$$, 'P0001', 'account_deleted', 'negative: not responsible for a channel again');
select throws_ok($$update public.social_connections set editorial_responsible_profile_id = 'a8000000-0000-4000-8000-000000000003' where id = 'a8000000-5000-4000-8000-000000000002'$$, 'P0001', 'account_deleted', 'negative: nor for its content');
select throws_ok($$insert into public.text_workshop_drafts (id, organization_id, department_id, payload, created_by) values
  ('a8000000-6000-4000-8000-000000000003', 'a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', '{}', 'a8000000-0000-4000-8000-000000000003')$$, 'P0001', 'account_deleted', 'negative: a late draft is refused');
select throws_ok($$insert into public.composition_sessions (organization_id, department_id, communication_goal, source_material, requested_formats, style_profile_snapshot, effective_config_snapshot, target_platforms, max_characters, source_revision, input_hash, created_by) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-1100-4000-8000-000000000001', 'inform', '{"facts":{"title":"Training"},"observations":[],"quotes":[],"forbiddenTopics":[]}', '["text_post"]', '{}', '{}', '{instagram}', 2200, 1, repeat('c', 64), 'a8000000-0000-4000-8000-000000000003')$$, 'P0001', 'account_deleted', 'negative: so is a late text request');
select throws_ok($$insert into public.agent_conversations (organization_id, created_by) values
  ('a8000000-1000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000003')$$, 'P0001', 'account_deleted', 'negative: so is a late conversation');

-- Rechte
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-000000000003', true);
update public.profiles set display_name = 'Wieder da' where id = 'a8000000-0000-4000-8000-000000000003';
select set_config('request.jwt.claim.sub', 'a8000000-0000-4000-8000-000000000005', true);
update public.profiles set display_name = 'Umbenannt' where id = 'a8000000-0000-4000-8000-000000000005';
select throws_ok($$select public.delete_account('a8000000-0000-4000-8000-000000000005', gen_random_uuid())$$, '42501', null, 'negative: the browser cannot delete accounts');
select throws_ok($$select public.account_deletion_blockers('a8000000-0000-4000-8000-000000000001')$$, '42501', null, 'negative: nor ask about other accounts');
select throws_ok($$select * from public.deleted_minor_accounts$$, '42501', null, 'negative: who was a minor stays hidden');
select throws_ok($$select public.pending_account_deletions()$$, '42501', null, 'negative: nor list pending deletions');
set local role postgres;
select is((select display_name from public.profiles where id = 'a8000000-0000-4000-8000-000000000003'), 'Gelöschtes Konto', 'negative: a deleted account cannot rename itself');
select is((select display_name from public.profiles where id = 'a8000000-0000-4000-8000-000000000005'), 'Umbenannt', 'an active account still can');
select ok(has_function_privilege('service_role', 'public.delete_account(uuid,uuid)', 'execute')
  and has_function_privilege('service_role', 'public.account_deletion_blockers(uuid)', 'execute'), 'the API may call both functions');
select finish();
rollback;
