begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- 2026123102/03: Eine Person kann mehreren Abteilungen und Mannschaften zugeordnet sein.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', '{}', '{}', now(), now()
    from (values
      ('a7000000-0000-4000-8000-000000000001', 'owner@pgtap-assign.local'),
      ('a7000000-0000-4000-8000-000000000002', 'coach-a@pgtap-assign.local'),
      ('a7000000-0000-4000-8000-000000000003', 'coach-b@pgtap-assign.local'),
      ('a7000000-0000-4000-8000-000000000004', 'handball@pgtap-assign.local'),
      ('a7000000-0000-4000-8000-000000000005', 'stranger@pgtap-assign.local')) as account(id, email);
insert into public.organizations (id, name, slug) values
  ('a7000000-1000-4000-8000-000000000001', 'PGTAP Zuordnung', 'pgtap-zuordnung'),
  ('a7000000-1000-4000-8000-000000000002', 'PGTAP Anderer', 'pgtap-zuordnung-anderer');
insert into public.departments (id, organization_id, name, slug) values
  ('a7000000-1100-4000-8000-000000000001', 'a7000000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('a7000000-1100-4000-8000-000000000002', 'a7000000-1000-4000-8000-000000000001', 'Handball', 'handball'),
  ('a7000000-1100-4000-8000-0000000000aa', 'a7000000-1000-4000-8000-000000000002', 'Fremd', 'fremd');
insert into public.teams (id, organization_id, department_id, name) values
  ('a7000000-1200-4000-8000-000000000001', 'a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'A-Jugend'),
  ('a7000000-1200-4000-8000-000000000002', 'a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'B-Jugend');
insert into public.organization_memberships (organization_id, user_id, role) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'organization_owner'),
  ('a7000000-1000-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000005', 'organization_owner');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000004', 'department_admin');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000002', 'team_manager'),
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000003', 'team_manager');
insert into public.directory_people (id, organization_id, first_name, last_name) values
  ('a7000000-2000-4000-8000-000000000001', 'a7000000-1000-4000-8000-000000000001', 'Ada', 'Beide'),
  ('a7000000-2000-4000-8000-000000000002', 'a7000000-1000-4000-8000-000000000001', 'Ben', 'NurA'),
  ('a7000000-2000-4000-8000-000000000003', 'a7000000-1000-4000-8000-000000000001', 'Cem', 'Ohne');
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001'),
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000002'),
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000002', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001');

select hasnt_column('public', 'directory_people', 'team_id', 'the single team column is gone');
select hasnt_column('public', 'directory_people', 'department_id', 'the single department column is gone');
select throws_ok(
  $$insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
    ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000002', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001')$$,
  '23505', null, 'negative: the same assignment exists only once');
select throws_ok(
  $$insert into public.directory_person_assignments (organization_id, person_id, department_id) values
    ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000003', 'a7000000-1100-4000-8000-0000000000aa')$$,
  '23503', null, 'negative: no department of another club');
select throws_ok(
  $$insert into public.directory_person_assignments (organization_id, person_id, department_id) values
    ('a7000000-1000-4000-8000-000000000002', 'a7000000-2000-4000-8000-000000000003', 'a7000000-1100-4000-8000-0000000000aa')$$,
  '23503', null, 'negative: no person of another club');

create function pg_temp.visible() returns text language sql as $$
  select coalesce(string_agg(first_name, ',' order by first_name), '') from public.directory_people where organization_id = 'a7000000-1000-4000-8000-000000000001'
$$;
grant execute on function pg_temp.visible() to authenticated;
set local role authenticated;

select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000002', true);
select is(pg_temp.visible(), 'Ada,Ben', 'coach A sees both people of team A');
select is((select count(*)::integer from public.directory_person_assignments where person_id = 'a7000000-2000-4000-8000-000000000001'), 1,
  'negative: coach A sees only the assignment to the own team');
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000003', true);
select is(pg_temp.visible(), 'Ada', 'coach B sees the person through the second assignment only');
select throws_ok(
  $$insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
    ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000002', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000002')$$,
  '42501', null, 'negative: clients cannot write assignments');
select throws_ok($$delete from public.directory_person_assignments$$, '42501', null, 'negative: clients cannot delete assignments');
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000004', true);
select is(pg_temp.visible(), '', 'negative: another department sees nobody');
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000005', true);
select is(pg_temp.visible(), '', 'negative: another club sees nobody');
select is((select count(*)::integer from public.directory_person_assignments), 0, 'negative: another club sees no assignment');
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000001', true);
select is(pg_temp.visible(), 'Ada,Ben,Cem', 'the owner also sees people without any assignment');

set local role postgres;
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000003', true);
select ok(authz.has_person_permission('a7000000-2000-4000-8000-000000000001', 'directory.read'), 'coach B has the right on a person of the own team');
select ok(not authz.has_person_permission('a7000000-2000-4000-8000-000000000002', 'directory.read'), 'negative: not on a person of another team');
select ok(authz.person_in_team('a7000000-2000-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000002'), 'person_in_team finds the second team');
select ok(not authz.person_in_team('a7000000-2000-4000-8000-000000000002', 'a7000000-1200-4000-8000-000000000002'), 'negative: person_in_team');

-- Kader folgt der Zuordnung, und inaktive Eintraege lassen sich nicht zurueckholen.
insert into public.playerboard_players (id, organization_id, department_id, team_id, directory_person_id) values
  ('a7000000-3000-4000-8000-000000000001', 'a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000002');
delete from public.directory_person_assignments where person_id = 'a7000000-2000-4000-8000-000000000002';
select ok(not (select active from public.playerboard_players where id = 'a7000000-3000-4000-8000-000000000001'),
  'removing the assignment deactivates the squad entry');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000002', true);
select throws_ok($$update public.playerboard_players set active = true where id = 'a7000000-3000-4000-8000-000000000001'$$,
  '42501', null, 'negative: the coach cannot reactivate a person who left the team');
select lives_ok($$update public.playerboard_players set jersey_number = 7 where id = 'a7000000-3000-4000-8000-000000000001'$$,
  'the inactive entry itself stays editable');
select throws_ok($$select public.create_invitation('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001', 'angreifer@pgtap-assign.local', 'player', 'pgtap-assign-invite', 'a7000000-2000-4000-8000-000000000002')$$,
  'P0001', 'directory_person_not_in_team', 'negative: the coach cannot invite an account for a person who left the team');

-- Kader waehlt nur aus (2026123105): kein Anlegen aus dem Kader, keine neue Aufnahme nach dem Austritt.
set local role postgres;
select hasnt_function('public', 'playerboard_create_player', 'the squad cannot create people');
update public.directory_people set status = 'left' where id = 'a7000000-2000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000002', true);
select throws_ok($$insert into public.playerboard_players (organization_id, department_id, team_id, directory_person_id) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001')$$,
  '42501', null, 'negative: someone who left the club is not added to a squad');
set local role postgres;
update public.directory_people set status = 'active' where id = 'a7000000-2000-4000-8000-000000000001';
set local role authenticated;
select lives_ok($$insert into public.playerboard_players (organization_id, department_id, team_id, directory_person_id) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-1200-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001')$$,
  'the coach adds a person of the team');
set local role postgres;
update public.playerboard_players set active = false where directory_person_id = 'a7000000-2000-4000-8000-000000000001';
update public.directory_people set status = 'left' where id = 'a7000000-2000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$update public.playerboard_players set active = true where directory_person_id = 'a7000000-2000-4000-8000-000000000001'$$,
  '42501', null, 'negative: someone who left the club is not reactivated, even without the API');
select lives_ok($$update public.playerboard_players set jersey_number = 4 where directory_person_id = 'a7000000-2000-4000-8000-000000000001'$$,
  'their squad entry stays editable');
set local role postgres;
update public.directory_people set status = 'active' where id = 'a7000000-2000-4000-8000-000000000001';
delete from public.playerboard_players where directory_person_id = 'a7000000-2000-4000-8000-000000000001';

-- Einwilligungsanfragen sieht jede Abteilung der Person.
set local role postgres;
insert into public.consent_requests (organization_id, department_id, directory_person_id, recipient_email, recipient_role, requested_scope, text_version, token_hash, expires_at, created_by, correlation_id) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001', 'eltern@pgtap-assign.local', 'guardian', '{}', 'v1', 'pgtap-assign-token', now() + interval '1 day', 'a7000000-0000-4000-8000-000000000001', 'a7000000-9000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a7000000-0000-4000-8000-000000000004', true);
select is((select count(*)::integer from public.consent_requests), 0, 'negative: a department without the person sees no request');
set local role postgres;
insert into public.directory_person_assignments (organization_id, person_id, department_id) values
  ('a7000000-1000-4000-8000-000000000001', 'a7000000-2000-4000-8000-000000000001', 'a7000000-1100-4000-8000-000000000002');
set local role authenticated;
select is((select count(*)::integer from public.consent_requests), 1, 'the second department of the person sees it');
set local role postgres;
delete from public.directory_person_assignments where department_id = 'a7000000-1100-4000-8000-000000000002';

-- Mannschaft geloescht: die Person bleibt in der Abteilung, ohne Doppel.
delete from public.teams where id = 'a7000000-1200-4000-8000-000000000002';
select is((select count(*)::integer from public.directory_person_assignments where person_id = 'a7000000-2000-4000-8000-000000000001'), 2,
  'deleting a team keeps the department assignment');
delete from public.teams where id = 'a7000000-1200-4000-8000-000000000001';
select results_eq(
  $$select department_id::text, team_id::text from public.directory_person_assignments where person_id = 'a7000000-2000-4000-8000-000000000001'$$,
  $$values ('a7000000-1100-4000-8000-000000000001', null::text)$$, 'deleting the last team leaves one department assignment');
select lives_ok($$delete from public.departments where id = 'a7000000-1100-4000-8000-000000000001'$$, 'a department with assigned people can be deleted');
select is((select count(*)::integer from public.directory_person_assignments where organization_id = 'a7000000-1000-4000-8000-000000000001'), 0,
  'deleting a department removes its assignments');
select is((select count(*)::integer from public.directory_people where organization_id = 'a7000000-1000-4000-8000-000000000001'), 3,
  'people stay when structures are deleted');

-- Waechter: SQL-Funktionen als Text fallen erst beim Aufruf auf.
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'authz') and p.prosrc ~ 'directory_people'
      and (p.prosrc ~ '\m(person|people|dp|p)\.(team_id|department_id)\M'
        or p.prosrc ~ 'insert into public\.directory_people \([^)]*(team_id|department_id)')),
  '', 'no function reads or writes the old columns of a person');

-- Der Abgleich schreibt Person und Zuordnung zusammen (2026123104).
set local role postgres;
insert into public.integration_sources (id, organization_id, provider_key, transport, display_name, enabled_domains, created_by) values
  ('a7000000-4000-4000-8000-000000000001', 'a7000000-1000-4000-8000-000000000001', 'csv', 'file', 'PGTAP Quelle', '{people}', 'a7000000-0000-4000-8000-000000000001');
insert into public.departments (id, organization_id, name, slug) values
  ('a7000000-1100-4000-8000-0000000000bb', 'a7000000-1000-4000-8000-000000000001', 'Turnen', 'turnen');
select public.create_source_person(
  '{"organization_id":"a7000000-1000-4000-8000-000000000001","first_name":"Quelle","last_name":"Kind","is_minor":true,"status":"active","source_id":"a7000000-4000-4000-8000-000000000001","external_id":"q1"}',
  'a7000000-1100-4000-8000-0000000000bb', null);
select is((select count(*)::int from public.directory_person_assignments where source_id = 'a7000000-4000-4000-8000-000000000001'), 1,
  'a source person is created with its group');
select throws_ok($$select public.create_source_person(
  '{"organization_id":"a7000000-1000-4000-8000-000000000001","first_name":"Halb","last_name":"Kind","is_minor":true,"status":"active","source_id":"a7000000-4000-4000-8000-000000000001","external_id":"q2"}',
  'a7000000-1100-4000-8000-0000000000ff', null)$$, '23503', null, 'negative: an unknown department is rejected');
select is((select count(*)::int from public.directory_people where external_id = 'q2'), 0, 'and no person without a group remains');
select ok(not has_function_privilege('authenticated', 'public.set_source_assignment(uuid,uuid,uuid,uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.create_source_person(jsonb,uuid,uuid)', 'execute'), 'negative: only the service role writes');
select finish();
rollback;
