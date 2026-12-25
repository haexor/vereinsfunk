begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- 2026122508: Medien im Arbeitsbereich einer Mannschaft. Sichtbar sind eigene Uploads und Medien an
-- Beitraegen der eigenen Mannschaft, nicht die uebrigen Rohmedien der Abteilung.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'b8000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'leitung@pgtap-team-media.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b8000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mitwirkend@pgtap-team-media.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b8000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'spieler@pgtap-team-media.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b8000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'andere@pgtap-team-media.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b8000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'abteilung@pgtap-team-media.local', '', '{}', '{}', now(), now());

insert into public.organizations (id, name, slug) values
  ('b8000000-1000-4000-8000-000000000001', 'PGTAP Mannschaftsmedien', 'pgtap-mannschaftsmedien'),
  ('b8000000-1000-4000-8000-000000000002', 'PGTAP Fremder Verein', 'pgtap-mannschaftsmedien-fremd');
insert into public.departments (id, organization_id, name, slug) values
  ('b8000000-1100-4000-8000-000000000001', 'b8000000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('b8000000-1100-4000-8000-000000000002', 'b8000000-1000-4000-8000-000000000002', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values
  ('b8000000-1200-4000-8000-000000000001', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'Erste'),
  ('b8000000-1200-4000-8000-000000000002', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'Zweite'),
  ('b8000000-1200-4000-8000-000000000003', 'b8000000-1000-4000-8000-000000000002', 'b8000000-1100-4000-8000-000000000002', 'Fremd');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000001', 'team_manager'),
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000002', 'contributor'),
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'player'),
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000002', 'b8000000-0000-4000-8000-000000000004', 'team_manager');
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000005', 'editor');

-- 1-3: die Reservierung haelt die Mannschaft fest und lehnt fremde Kombinationen ab.
select is(
  (select team_id from public.reserve_storage_upload('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000001',
    'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m1.jpg', 'image/jpeg', 100, 'b8000000-0000-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001')),
  'b8000000-1200-4000-8000-000000000001'::uuid, 'an upload reservation keeps the team'
);
select throws_ok(
  $$select public.reserve_storage_upload('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000009',
    'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m9.jpg', 'image/jpeg', 100, 'b8000000-0000-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000003')$$,
  '23503', null, 'media cannot reference a team of another club'
);
select throws_ok(
  $$select public.reserve_storage_upload('b8000000-1000-4000-8000-000000000001', null, 'b8000000-4000-4000-8000-000000000009',
    'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m9.jpg', 'image/jpeg', 100, 'b8000000-0000-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001')$$,
  '23514', null, 'a team needs its department'
);

-- M1 Leitung/Erste, M2 Mitwirkende/Erste (ohne Beitrag), M3 Abteilung, an einem Beitrag der Ersten,
-- M4 Abteilung ohne Beitrag, M5 Leitung/Zweite.
insert into public.media_assets (id, organization_id, department_id, team_id, bucket_id, object_path, mime_type, byte_size, upload_status, created_by) values
  ('b8000000-4000-4000-8000-000000000002', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001', 'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m2.jpg', 'image/jpeg', 100, 'ready', 'b8000000-0000-4000-8000-000000000002'),
  ('b8000000-4000-4000-8000-000000000003', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', null, 'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m3.jpg', 'image/jpeg', 100, 'ready', 'b8000000-0000-4000-8000-000000000005'),
  ('b8000000-4000-4000-8000-000000000004', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', null, 'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m4.jpg', 'image/jpeg', 100, 'ready', 'b8000000-0000-4000-8000-000000000005'),
  ('b8000000-4000-4000-8000-000000000005', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000002', 'raw-media', 'organizations/b8000000-1000-4000-8000-000000000001/m5.jpg', 'image/jpeg', 100, 'ready', 'b8000000-0000-4000-8000-000000000004');
insert into public.posts (id, organization_id, department_id, team_id, status, created_by, current_version_id) values
  ('b8000000-2000-4000-8000-000000000001', 'b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-1200-4000-8000-000000000001', 'draft_ready', 'b8000000-0000-4000-8000-000000000001', 'b8000000-3000-4000-8000-000000000001');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('b8000000-3000-4000-8000-000000000001', 'b8000000-1000-4000-8000-000000000001', 'b8000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'b8000000-0000-4000-8000-000000000001');
insert into public.media_derivatives (id, organization_id, media_asset_id, recipe, recipe_version, object_path, sha256, mime_type, byte_size, status) values
  ('b8000000-5000-4000-8000-000000000001', 'b8000000-1000-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000003', '{}', '1', 'organizations/b8000000-1000-4000-8000-000000000001/d3.jpg', repeat('a', 64), 'image/jpeg', 100, 'ready');
insert into public.post_media (organization_id, post_version_id, media_derivative_id, position, role) values
  ('b8000000-1000-4000-8000-000000000001', 'b8000000-3000-4000-8000-000000000001', 'b8000000-5000-4000-8000-000000000001', 0, 'primary');

set local role authenticated;

-- 4-8: wer sieht was.
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000001', true);
select results_eq($$select id from public.media_assets order by id$$,
  array['b8000000-4000-4000-8000-000000000001'::uuid, 'b8000000-4000-4000-8000-000000000003'], 'a team manager sees own uploads and media on team posts only');
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000002', true);
select results_eq($$select id from public.media_assets order by id$$,
  array['b8000000-4000-4000-8000-000000000002'::uuid, 'b8000000-4000-4000-8000-000000000003'], 'a team contributor sees own uploads and media on team posts only');
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000003', true);
select is((select count(*)::integer from public.media_assets), 0, 'a player sees no raw media, not even on team posts');
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000004', true);
select results_eq($$select id from public.media_assets$$,
  array['b8000000-4000-4000-8000-000000000005'::uuid], 'another team sees neither the uploads nor the post media of this team');
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000005', true);
select is((select count(*)::integer from public.media_assets), 5, 'a department member still sees every media asset of the department');

-- 9-13: Personen-Pruefung am eigenen Upload.
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000001', true);
select lives_ok($$insert into public.face_regions (organization_id, media_asset_id, x, y, width, height, source, subject_kind, created_by)
  values ('b8000000-1000-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000001', 0.1, 0.1, 0.2, 0.2, 'manual', 'adult', 'b8000000-0000-4000-8000-000000000001') returning id$$,
  'a team manager marks a face on the own upload');
select throws_ok($$insert into public.face_regions (organization_id, media_asset_id, x, y, width, height, source, subject_kind, created_by)
  values ('b8000000-1000-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000003', 0.1, 0.1, 0.2, 0.2, 'manual', 'adult', 'b8000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'a team manager cannot mark faces on department media');
select lives_ok($$delete from public.face_regions where media_asset_id = 'b8000000-4000-4000-8000-000000000001'$$, 'a team manager removes the mark again');
select isnt((select people_reviewed_at from public.confirm_media_people_review('b8000000-4000-4000-8000-000000000001', false)), null, 'a team manager confirms the review of the own upload');
select throws_ok($$select public.confirm_media_people_review('b8000000-4000-4000-8000-000000000002', false)$$, 'P0001', 'insufficient_permission', 'not of an upload by someone else');
select throws_ok($$select public.confirm_media_people_review('b8000000-4000-4000-8000-000000000004', false)$$, 'P0001', 'insufficient_permission', 'and not of department media');

-- 15: wie in der Abteilung braucht die Pruefung post.edit.
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000002', true);
select throws_ok($$select public.confirm_media_people_review('b8000000-4000-4000-8000-000000000002', false)$$, 'P0001', 'insufficient_permission', 'a contributor cannot confirm the people review');

-- 16-17: beide Funktionen bleiben der Service Role vorbehalten.
select throws_ok(
  $$select public.reserve_storage_upload('b8000000-1000-4000-8000-000000000001', 'b8000000-1100-4000-8000-000000000001', 'b8000000-4000-4000-8000-000000000009',
    'raw-media', 'x', 'image/jpeg', 100, 'b8000000-0000-4000-8000-000000000002', 'b8000000-1200-4000-8000-000000000001')$$,
  '42501', null, 'a member cannot reserve an upload directly');
select is(has_function_privilege('authenticated', 'public.create_photo_layout_media_asset(uuid, uuid, uuid, text, text, text, bigint, integer, integer, jsonb, jsonb, uuid)', 'execute'),
  false, 'a member cannot create a composed photo directly');

-- 18: ohne laufende Mannschaftsrolle endet der Zugriff auf eigene Uploads.
set local role postgres;
update public.team_memberships set expires_at = now() - interval '1 day' where user_id = 'b8000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b8000000-0000-4000-8000-000000000001', true);
select is((select count(*)::integer from public.media_assets), 0, 'an expired team role ends the access to own uploads');

-- 19-20: das Loeschen der Mannschaft laesst das Medium bei der Abteilung.
set local role postgres;
delete from public.teams where id = 'b8000000-1200-4000-8000-000000000002';
select is((select team_id from public.media_assets where id = 'b8000000-4000-4000-8000-000000000005'), null, 'deleting a team detaches its media');
select is((select department_id from public.media_assets where id = 'b8000000-4000-4000-8000-000000000005'), 'b8000000-1100-4000-8000-000000000001'::uuid, 'which stay with the department');

select * from finish();
rollback;
