begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- 2026122605: Zugang fuer jede Person, die der Einladende im Verzeichnis sieht, nicht nur fuer den Kader.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', '{}', '{}', now(), now()
    from (values
      ('b1000000-0000-4000-8000-000000000001', 'owner@pgtap-access.local'),
      ('b1000000-0000-4000-8000-000000000002', 'coach@pgtap-access.local'),
      ('b1000000-0000-4000-8000-000000000003', 'mia@pgtap-access.local'),
      ('b1000000-0000-4000-8000-000000000004', 'viewer@pgtap-access.local')) as account(id, email);
insert into public.organizations (id, name, slug) values
  ('b1000000-1000-4000-8000-000000000001', 'PGTAP Zugang', 'pgtap-zugang'),
  ('b1000000-1000-4000-8000-000000000002', 'PGTAP Fremd', 'pgtap-zugang-fremd');
insert into public.departments (id, organization_id, name, slug) values
  ('b1000000-1100-4000-8000-000000000001', 'b1000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values
  ('b1000000-1200-4000-8000-000000000001', 'b1000000-1000-4000-8000-000000000001', 'b1000000-1100-4000-8000-000000000001', 'U13'),
  ('b1000000-1200-4000-8000-000000000002', 'b1000000-1000-4000-8000-000000000001', 'b1000000-1100-4000-8000-000000000001', 'U15');
insert into public.organization_memberships (organization_id, user_id, role) values
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'organization_owner'),
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000004', 'organization_viewer');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-1100-4000-8000-000000000001', 'b1000000-1200-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000002', 'team_manager');
insert into public.directory_people (id, organization_id, first_name, last_name, profile_id) values
  ('b1000000-2000-4000-8000-000000000001', 'b1000000-1000-4000-8000-000000000001', 'Mia', 'Eigene', null),
  ('b1000000-2000-4000-8000-000000000002', 'b1000000-1000-4000-8000-000000000001', 'Noa', 'Nachbar', null),
  ('b1000000-2000-4000-8000-000000000003', 'b1000000-1000-4000-8000-000000000002', 'Kim', 'Fremd', null),
  ('b1000000-2000-4000-8000-000000000004', 'b1000000-1000-4000-8000-000000000001', 'Sam', 'Verbunden', 'b1000000-0000-4000-8000-000000000004');
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000001', 'b1000000-1100-4000-8000-000000000001', 'b1000000-1200-4000-8000-000000000001'),
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000002', 'b1000000-1100-4000-8000-000000000001', 'b1000000-1200-4000-8000-000000000002');

create function pg_temp.invite(team uuid, person uuid, address text, role text, token text) returns uuid language sql as $$
  select (public.create_invitation('b1000000-1000-4000-8000-000000000001',
    case when team is null then null else 'b1000000-1100-4000-8000-000000000001'::uuid end, team, address, role, encode(extensions.digest(token, 'sha256'), 'hex'), person)).id
$$;
grant execute on function pg_temp.invite(uuid, uuid, text, text, text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000002', true);

select lives_ok(
  $$select pg_temp.invite('b1000000-1200-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000001', 'mia@pgtap-access.local', 'player', 'mia')$$,
  'a coach invites a person of the own team who is not in the squad');
select throws_ok(
  $$select pg_temp.invite('b1000000-1200-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000002', 'noa@pgtap-access.local', 'player', 'noa')$$,
  'P0001', 'directory_person_not_in_team', 'negative: a coach cannot invite a person of another team');
select throws_ok(
  $$select pg_temp.invite('b1000000-1200-4000-8000-000000000002', 'b1000000-2000-4000-8000-000000000002', 'noa@pgtap-access.local', 'player', 'noa')$$,
  'P0001', 'insufficient_permission', 'negative: a coach cannot invite into another team');
select throws_ok(
  $$select pg_temp.invite(null, 'b1000000-2000-4000-8000-000000000001', 'mia@pgtap-access.local', 'organization_viewer', 'mia2')$$,
  'P0001', 'insufficient_permission', 'negative: a coach cannot give a role above the own team');

select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
select lives_ok(
  $$select pg_temp.invite(null, 'b1000000-2000-4000-8000-000000000002', 'noa@pgtap-access.local', 'organization_viewer', 'noa')$$,
  'the owner invites a person for the whole club');
select throws_ok(
  $$select pg_temp.invite(null, 'b1000000-2000-4000-8000-000000000003', 'kim@pgtap-access.local', 'organization_viewer', 'kim')$$,
  'P0001', 'directory_person_not_in_team', 'negative: a person of another club cannot be invited');
select throws_ok(
  $$select pg_temp.invite(null, 'b1000000-2000-4000-8000-000000000002', 'noa@pgtap-access.local', 'organization_owner', 'noa3')$$,
  'P0001', 'insufficient_permission', 'negative: nobody gives away the ownership by invitation');

select public.set_policy_setting('b1000000-1000-4000-8000-000000000001', 'team', 'b1000000-1100-4000-8000-000000000001', 'b1000000-1200-4000-8000-000000000002', 'invite_allowed', false);
select throws_ok(
  $$select pg_temp.invite('b1000000-1200-4000-8000-000000000002', 'b1000000-2000-4000-8000-000000000002', 'noa@pgtap-access.local', 'player', 'noa4')$$,
  'P0001', 'insufficient_permission', 'negative: a team that must not invite cannot invite a person either');

select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000003', true);
select lives_ok($$select public.accept_invitation('mia')$$, 'the invited person accepts');
set local role postgres;
select is((select profile_id from public.directory_people where id = 'b1000000-2000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000003'::uuid,
  'accepting connects the account with the person');

-- Eine Person behaelt das Konto, das sie schon hat.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000001', true);
select pg_temp.invite('b1000000-1200-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000004', 'coach@pgtap-access.local', 'viewer', 'sam');
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000002', true);
select lives_ok($$select public.accept_invitation('sam')$$, 'a second account can accept a role');
set local role postgres;
select is((select profile_id from public.directory_people where id = 'b1000000-2000-4000-8000-000000000004'), 'b1000000-0000-4000-8000-000000000004'::uuid,
  'negative: accepting never replaces the account a person already has');

-- Ein Konto, das in der Gruppe schon eine Aufgabe hat, laesst sich nicht einladen, aber verbinden:
-- etwa das der Eltern mit dem zweiten Kind.
insert into public.directory_people (id, organization_id, first_name, last_name) values
  ('b1000000-2000-4000-8000-000000000005', 'b1000000-1000-4000-8000-000000000001', 'Ben', 'Eigene');
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
  ('b1000000-1000-4000-8000-000000000001', 'b1000000-2000-4000-8000-000000000005', 'b1000000-1100-4000-8000-000000000001', 'b1000000-1200-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000003', true);
select throws_ok($$select public.connect_person_account('b1000000-2000-4000-8000-000000000005', 'mia@pgtap-access.local')$$,
  'P0001', 'insufficient_permission', 'negative: a player cannot connect anyone');
select set_config('request.jwt.claim.sub', 'b1000000-0000-4000-8000-000000000002', true);
select throws_ok($$select public.connect_person_account('b1000000-2000-4000-8000-000000000002', 'mia@pgtap-access.local')$$,
  'P0001', 'insufficient_permission', 'negative: a coach cannot connect a person of another team');
select throws_ok($$select public.connect_person_account('b1000000-2000-4000-8000-000000000005', 'viewer@pgtap-access.local')$$,
  'P0001', 'account_not_found', 'negative: an account outside the own team looks like an unknown one');
select throws_ok($$select public.connect_person_account('b1000000-2000-4000-8000-000000000005', 'nobody@pgtap-access.local')$$,
  'P0001', 'account_not_found', 'negative: an unknown address');
select is(public.connect_person_account('b1000000-2000-4000-8000-000000000005', ' Mia@pgtap-access.local '), 'b1000000-0000-4000-8000-000000000003'::uuid,
  'a coach connects a sibling with the account the team already knows');
select throws_ok($$select public.connect_person_account('b1000000-2000-4000-8000-000000000005', 'coach@pgtap-access.local')$$,
  'P0001', 'person_has_account', 'negative: an account is never replaced');
set local role postgres;
select is((select count(*)::integer from public.directory_people where profile_id = 'b1000000-0000-4000-8000-000000000003'), 2, 'both children keep the account');

select * from finish();
rollback;
