begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

set local role postgres;

-- specs/012-card-creator: Kartentabellen gehoeren allein der API, Rechte und Modul gelten wie bei den anderen.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('12000000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated', 'karten' || n || '@pgtap.local', '', '{}', '{}', now(), now()
from generate_series(1, 5) n;

-- Verein 1 und 2 mit je einer Abteilung, Mannschaft und Person.
insert into public.organizations (id, name, slug)
select ('12000000-1000-4000-8000-00000000000' || n)::uuid, 'PGTAP Karten ' || n, 'pgtap-karten-' || n from generate_series(1, 2) n;
insert into public.departments (id, organization_id, name, slug)
select ('12000000-1100-4000-8000-00000000000' || n)::uuid, ('12000000-1000-4000-8000-00000000000' || n)::uuid, 'Fussball', 'fussball' from generate_series(1, 2) n;
insert into public.teams (id, organization_id, department_id, name)
select ('12000000-1200-4000-8000-00000000000' || n)::uuid, ('12000000-1000-4000-8000-00000000000' || n)::uuid, ('12000000-1100-4000-8000-00000000000' || n)::uuid, 'U13' from generate_series(1, 2) n;
insert into public.directory_people (id, organization_id, first_name, last_name)
select ('12000000-1300-4000-8000-00000000000' || n)::uuid, ('12000000-1000-4000-8000-00000000000' || n)::uuid, 'Kim', 'Karte' from generate_series(1, 2) n;

-- 1 Trainer, 2 Spieler, 3 Zuschauer der Mannschaft; 4 Jugendleitung; 5 Trainer im anderen Verein.
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role)
select ('12000000-1000-4000-8000-00000000000' || club)::uuid, ('12000000-1100-4000-8000-00000000000' || club)::uuid, ('12000000-1200-4000-8000-00000000000' || club)::uuid, ('12000000-0000-4000-8000-00000000000' || n)::uuid, r::public.team_role
from (values (1, 'team_manager', 1), (2, 'player', 1), (3, 'viewer', 1), (5, 'team_manager', 2)) v(n, r, club);
insert into public.department_memberships (organization_id, department_id, user_id, role)
values ('12000000-1000-4000-8000-000000000001', '12000000-1100-4000-8000-000000000001', '12000000-0000-4000-8000-000000000004', 'department_admin');

create function pg_temp.may(user_number integer, permission text) returns boolean language sql as $$
  select set_config('request.jwt.claim.sub', '12000000-0000-4000-8000-00000000000' || user_number, true);
  select authz.has_team_permission('12000000-1200-4000-8000-000000000001', permission);
$$;

select ok(pg_temp.may(1, 'card.view') and pg_temp.may(1, 'card.manage'), 'a coach may view and edit cards of the team');
select ok(pg_temp.may(2, 'card.view'), 'a player may view');
select ok(not pg_temp.may(2, 'card.manage'), 'a player may not edit');
select ok(not pg_temp.may(3, 'card.view'), 'a viewer of the team may not view');
select ok(pg_temp.may(4, 'card.manage'), 'the department leadership may edit in its teams');
select ok(not pg_temp.may(5, 'card.view') and not pg_temp.may(5, 'card.manage'), 'a coach of another club may neither view nor edit');
select ok(pg_temp.may(1, 'matchspace.delete') and pg_temp.may(1, 'player.invite'), 'the earlier permissions of a coach remain');
select ok(authz.module_enabled('12000000-1000-4000-8000-000000000001', null, null, 'card_creator'), 'without a plan or a selection the module is on');
select is((select array_agg(key order by key) from public.subscription_plans where 'card_creator' = any(included_modules)), array['free', 'premium'], 'the test plan and premium include the module');

-- Karte, Version, Foto und Rahmen in Verein 1.
insert into public.player_cards (id, organization_id, department_id, team_id, directory_person_id, card_type, draft, updated_by)
values ('12000000-1400-4000-8000-000000000001', '12000000-1000-4000-8000-000000000001', '12000000-1100-4000-8000-000000000001', '12000000-1200-4000-8000-000000000001', '12000000-1300-4000-8000-000000000001', 'player', '{}', '12000000-0000-4000-8000-000000000001');
insert into public.player_card_versions (id, organization_id, card_id, number, content, created_by)
values ('12000000-1500-4000-8000-000000000001', '12000000-1000-4000-8000-000000000001', '12000000-1400-4000-8000-000000000001', 1, '{"name":"Kim"}', '12000000-0000-4000-8000-000000000001');
insert into public.card_photos (organization_id, directory_person_id, original_path, width, height, size_bytes)
values ('12000000-1000-4000-8000-000000000001', '12000000-1300-4000-8000-000000000001', 'a.jpg', 800, 1000, 700);
insert into public.card_frames (organization_id, name, storage_path, font_color, rights_confirmed_by)
values ('12000000-1000-4000-8000-000000000001', 'Pokal', 'a.png', '#ffffff', '12000000-0000-4000-8000-000000000001');

select is((select draft_revision from public.player_cards), 1, 'a new draft starts at revision 1');
select throws_ok($$insert into public.player_cards (organization_id, department_id, team_id, directory_person_id, card_type, draft)
  select organization_id, department_id, team_id, directory_person_id, card_type, draft from public.player_cards$$, '23505', null, 'one card per team, person and type');
select throws_ok($$insert into public.player_cards (organization_id, department_id, team_id, directory_person_id, card_type, draft)
  select organization_id, department_id, team_id, directory_person_id, 'icon', draft from public.player_cards$$, '23514', null, 'an unknown card type is refused');

-- Kein Verweis ueber Vereinsgrenzen.
select throws_ok($$insert into public.player_cards (organization_id, department_id, team_id, directory_person_id, card_type, draft)
  values ('12000000-1000-4000-8000-000000000001', '12000000-1100-4000-8000-000000000001', '12000000-1200-4000-8000-000000000001', '12000000-1300-4000-8000-000000000002', 'player', '{}')$$, '23503', null, 'a card cannot show a person of another club');
select throws_ok($$insert into public.player_cards (organization_id, department_id, team_id, directory_person_id, card_type, draft)
  values ('12000000-1000-4000-8000-000000000001', '12000000-1100-4000-8000-000000000002', '12000000-1200-4000-8000-000000000002', '12000000-1300-4000-8000-000000000001', 'player', '{}')$$, '23503', null, 'a card cannot belong to a team of another club');
select throws_ok($$insert into public.player_card_versions (organization_id, card_id, number, content)
  values ('12000000-1000-4000-8000-000000000002', '12000000-1400-4000-8000-000000000001', 2, '{}')$$, '23503', null, 'a version stays in the club of its card');
select throws_ok($$insert into public.card_photos (organization_id, directory_person_id, original_path, width, height, size_bytes)
  values ('12000000-1000-4000-8000-000000000002', '12000000-1300-4000-8000-000000000001', 'b.jpg', 800, 1000, 700)$$, '23503', null, 'a photo stays in the club of its person');

-- Kartenfotos zaehlen zum Speicher des Vereins. Sie gehoeren zur Person, nicht zu einer Mannschaft.
select is(public.storage_usage_bytes('12000000-1000-4000-8000-000000000001'), 700::bigint, 'card photos count towards the storage of the club');
select is((select card_photos from public.storage_usage_breakdown('12000000-1000-4000-8000-000000000001')), 700::bigint, 'the breakdown names them');
select is(public.storage_usage_bytes('12000000-1000-4000-8000-000000000001', '12000000-1100-4000-8000-000000000001'), 0::bigint, 'but not towards a department');
insert into public.organization_subscriptions (organization_id, plan_key, storage_bytes_override, override_reason, override_by, override_at)
values ('12000000-1000-4000-8000-000000000001', 'free', 1000, 'Test', '12000000-0000-4000-8000-000000000001', now());
select lives_ok($$select public.add_card_photo('12000000-1600-4000-8000-000000000001', '12000000-1000-4000-8000-000000000001', '12000000-1300-4000-8000-000000000001', 'c.webp', null, 800, 1000, 300, null, null)$$, 'a photo may fill the storage');
select throws_ok($$select public.add_card_photo('12000000-1600-4000-8000-000000000002', '12000000-1000-4000-8000-000000000001', '12000000-1300-4000-8000-000000000001', 'd.webp', null, 800, 1000, 1, null, null)$$, 'P0001', 'storage_limit_reached: organization/1000/1000', 'but not exceed it');
select lives_ok($$select public.add_card_photo('12000000-1600-4000-8000-000000000002', '12000000-1000-4000-8000-000000000001', '12000000-1300-4000-8000-000000000001', 'd.webp', null, 800, 1000, 200, null, '12000000-1600-4000-8000-000000000001')$$, 'unless it replaces a photo at least as large');

-- Versionen sind unveraenderlich.
select throws_ok($$update public.player_card_versions set content = '{"name":"Max"}'$$, 'P0001', 'card_version_immutable', 'the content of a version cannot change');
select throws_ok($$update public.player_card_versions set created_by = '12000000-0000-4000-8000-000000000002'$$, 'P0001', 'card_version_immutable', 'the author of a version cannot change');
select lives_ok($$update public.player_card_versions set created_by = null$$, 'removing the author account leaves the version in place');

select throws_ok($$insert into public.card_frames (organization_id, name, storage_path, font_color, rights_confirmed_by)
  values ('12000000-1000-4000-8000-000000000001', 'Pokal', 'b.png', 'white', '12000000-0000-4000-8000-000000000001')$$, '23514', null, 'the font colour is a hex value');

-- Auch der Trainer der eigenen Mannschaft kommt nur ueber die API an Karten.
select is((select count(*)::integer from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
  and relname in ('player_cards', 'player_card_versions', 'card_photos', 'card_frames')), 4, 'row level security is on for all card tables');
select is((select count(*)::integer from pg_policies where schemaname = 'public' and tablename in ('player_cards', 'player_card_versions', 'card_photos', 'card_frames')), 0, 'no policy opens a card table');
select set_config('request.jwt.claim.sub', '12000000-0000-4000-8000-000000000001', true);
set local role authenticated;
select throws_ok('select 1 from public.player_cards', '42501', null, 'a signed-in coach cannot read cards directly');
select throws_ok('select 1 from public.player_card_versions', '42501', null, 'nor versions');
select throws_ok('select 1 from public.card_photos', '42501', null, 'nor photos');
select throws_ok('select 1 from public.card_frames', '42501', null, 'nor frames');
select throws_ok('update public.player_cards set draft_revision = 2', '42501', null, 'nor write a card');
set local role service_role;
select is((select count(*)::integer from public.player_cards), 1, 'the API reads cards');
set local role postgres;

select is((select array_agg(id order by id) from storage.buckets where id in ('card-frames', 'card-photos') and not public), array['card-frames', 'card-photos'], 'both buckets are private');

-- Mit der Person verschwinden Karte, Versionen und Fotos.
delete from public.directory_people where id = '12000000-1300-4000-8000-000000000001';
select is((select count(*)::integer from public.player_cards) + (select count(*)::integer from public.player_card_versions), 0, 'deleting the person deletes cards and versions');
select is((select count(*)::integer from public.card_photos), 0, 'and photos');

select * from finish();
rollback;
