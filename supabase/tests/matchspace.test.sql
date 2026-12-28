begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

set local role postgres;

-- specs/007-matchspace-modul: Modul 'matchspace' und seine Rechte.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('57000000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated', 'matchspace' || n || '@pgtap.local', '', '{}', '{}', now(), now()
from generate_series(1, 4) n;

insert into public.organizations (id, name, slug) values ('57000000-1000-4000-8000-000000000001', 'PGTAP Matchspace', 'pgtap-matchspace');
insert into public.departments (id, organization_id, name, slug) values ('57000000-1100-4000-8000-000000000001', '57000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values ('57000000-1200-4000-8000-000000000001', '57000000-1000-4000-8000-000000000001', '57000000-1100-4000-8000-000000000001', 'U13');
-- 1 Trainer, 2 Spieler, 3 Zuschauer der Mannschaft; 4 Jugendleitung der Abteilung.
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role)
select '57000000-1000-4000-8000-000000000001', '57000000-1100-4000-8000-000000000001', '57000000-1200-4000-8000-000000000001', ('57000000-0000-4000-8000-00000000000' || n)::uuid, r::public.team_role
from (values (1, 'team_manager'), (2, 'player'), (3, 'viewer')) v(n, r);
insert into public.department_memberships (organization_id, department_id, user_id, role)
values ('57000000-1000-4000-8000-000000000001', '57000000-1100-4000-8000-000000000001', '57000000-0000-4000-8000-000000000004', 'department_admin');

create function pg_temp.may(user_number integer, permission text) returns boolean language sql as $$
  select set_config('request.jwt.claim.sub', '57000000-0000-4000-8000-00000000000' || user_number, true);
  select authz.has_team_permission('57000000-1200-4000-8000-000000000001', permission);
$$;

select ok(pg_temp.may(1, 'matchspace.view') and pg_temp.may(1, 'matchspace.manage') and pg_temp.may(1, 'matchspace.delete'), 'a coach may view, manage and delete');
select ok(pg_temp.may(2, 'matchspace.view'), 'a player may view');
select ok(not pg_temp.may(2, 'matchspace.manage') and not pg_temp.may(2, 'matchspace.delete'), 'a player may neither manage nor delete');
select ok(pg_temp.may(2, 'training.view'), 'a player keeps training.view');
select ok(not pg_temp.may(3, 'matchspace.view'), 'a viewer of the team may not view');
select ok(pg_temp.may(4, 'matchspace.delete'), 'the department leadership may delete in its teams');
select ok('matchspace.view' = any(authz.role_permissions('player')) and not 'matchspace.manage' = any(authz.role_permissions('player')), 'role_permissions gives a player only the view');
select ok(array['matchspace.view', 'matchspace.manage', 'matchspace.delete'] <@ authz.role_permissions('organization_admin'), 'role_permissions gives the club leadership all three');
select ok(authz.module_enabled('57000000-1000-4000-8000-000000000001', null, null, 'matchspace'), 'without a plan or a selection the module is on');

select * from finish();
rollback;
