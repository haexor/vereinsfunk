begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- 2026122506: eine auf einem Foto erfasste Person verliert mit dem Kaderplatz nicht ihren Schutz,
-- und eine manuelle Veo-Zuordnung sperrt ihre Rueckennummer nach dem Loeschen des Spielers nicht.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a5000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'coach@pgtap-pb-integrity.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values ('a5000000-1000-4000-8000-000000000001', 'PGTAP PB Integrity', 'pgtap-pb-integrity');
insert into public.departments (id, organization_id, name, slug) values
  ('a5000000-1100-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'Fussball', 'fussball');
insert into public.teams (id, organization_id, department_id, name) values
  ('a5000000-1200-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'U13'),
  ('a5000000-1200-4000-8000-000000000002', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'U15');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000001', 'team_manager');
insert into public.directory_people (id, organization_id, first_name, last_name, birth_year) values
  ('a5000000-2000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'Ada', 'Arnold', 1990),
  ('a5000000-2000-4000-8000-000000000002', 'a5000000-1000-4000-8000-000000000001', 'Ben', 'Berg', 1990),
  ('a5000000-2000-4000-8000-000000000003', 'a5000000-1000-4000-8000-000000000001', 'Cem', 'Celik', 1990);
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id) values
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001'),
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000002', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001'),
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000003', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001');
insert into public.playerboard_players (id, organization_id, department_id, team_id, directory_person_id, jersey_number) values
  ('a5000000-4000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000001', 7),
  ('a5000000-4000-4000-8000-000000000002', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000002', 8),
  ('a5000000-4000-4000-8000-000000000003', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000003', 9);
insert into public.consent_records (id, organization_id, directory_person_id, scope, scope_structured, origin, signer_role, created_by)
select ('a5000000-6000-4000-8000-00000000000' || n)::uuid, 'a5000000-1000-4000-8000-000000000001', ('a5000000-2000-4000-8000-00000000000' || n)::uuid, 'Website Training',
       '{"purposes": ["website"], "platforms": null, "mediaKinds": ["photo"], "contexts": ["training"], "namingAllowed": false, "departmentIds": null}', 'paper', 'self', 'a5000000-0000-4000-8000-000000000001'
  from generate_series(1, 3) n;
insert into public.playerboard_trainings (id, organization_id, department_id, team_id, training_date, title, status) values
  ('a5000000-5000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', current_date - 1, 'Dienstag', 'saved');
insert into public.playerboard_training_photos (id, organization_id, training_id, storage_path, content_type, size_bytes, uploaded_by) values
  ('a5000000-7000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-5000-4000-8000-000000000001',
   'a5000000-1000-4000-8000-000000000001/a5000000-1200-4000-8000-000000000001/a5000000-5000-4000-8000-000000000001/p1.jpg', 'image/jpeg', 1000, 'a5000000-0000-4000-8000-000000000001');
update public.playerboard_training_photos set upload_completed_at = now() where id = 'a5000000-7000-4000-8000-000000000001';

-- Prueft das Foto als Trainer mit den genannten Personen (Endziffern der IDs).
create function pg_temp.review(variadic people integer[]) returns text language sql as $$
  select photo.consent_review_status || '/' || photo.public::text
    from public.playerboard_review_photo_consent('a5000000-7000-4000-8000-000000000001',
      (select coalesce(jsonb_agg(jsonb_build_object('directoryPersonId', 'a5000000-2000-4000-8000-00000000000' || n, 'consentRecordId', 'a5000000-6000-4000-8000-00000000000' || n)), '[]'::jsonb)
         from unnest(people) n where n > 0), true, true) photo;
$$;
create function pg_temp.review_invalid(variadic people integer[]) returns text language plpgsql as $$
declare message text; details text;
begin
  perform pg_temp.review(variadic people);
  return 'accepted';
exception when others then
  get stacked diagnostics message = message_text, details = pg_exception_detail;
  return message || ' ' || (select string_agg(right(entry->>'directoryPersonId', 1) || ':' || right(entry->>'consentRecordId', 1), ',' order by entry->>'directoryPersonId')
                              from jsonb_array_elements(details::jsonb) entry);
end;
$$;
create function pg_temp.linked() returns text language sql as $$
  select coalesce(string_agg(right(directory_person_id::text, 1), ',' order by directory_person_id), '')
    from public.playerboard_training_photo_people where photo_id = 'a5000000-7000-4000-8000-000000000001';
$$;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'a5000000-0000-4000-8000-000000000001', true);

-- 1-3: Wer im Kader steht, laesst sich weiterhin abwaehlen.
set local role authenticated;
select is(pg_temp.review(1, 2, 3), 'approved/true', 'three people with valid consents are approved');
select is(pg_temp.review(1, 2), 'approved/true', 'a squad member can be deselected');
set local role postgres;
select is(pg_temp.linked(), '1,2', 'the deselected squad member is no longer linked');

-- 4-7: Ada und Ben verlassen den Kader; ihre gueltige Einwilligung traegt das Foto weiter.
delete from public.playerboard_players where id in ('a5000000-4000-4000-8000-000000000001', 'a5000000-4000-4000-8000-000000000002');
set local role authenticated;
select is(pg_temp.review(3), 'approved/true', 'people who left the squad do not block the review while their consent is valid');
set local role postgres;
select is(pg_temp.linked(), '1,2,3', 'people who left the squad stay linked');
update public.consent_records set revoked_at = now(), revoked_by = 'self' where id = 'a5000000-6000-4000-8000-000000000001';
select is((select consent_review_status || '/' || public::text from public.playerboard_training_photos where id = 'a5000000-7000-4000-8000-000000000001'),
  'blocked/false', 'a later revocation still blocks the photo');
set local role authenticated;
select is(pg_temp.review_invalid(0), 'photo_consent_invalid 1:1', 'the revoked consent of a person who left the squad is still demanded');

-- 8-9: Ein abgelehntes Ergebnis veraendert nichts.
set local role postgres;
select is(pg_temp.linked(), '1,2,3', 'a rejected review keeps every link');
select is((select consent_review_status || '/' || public::text from public.playerboard_training_photos where id = 'a5000000-7000-4000-8000-000000000001'),
  'blocked/false', 'a rejected review leaves the photo blocked');

-- 10: Ein Platz in einer anderen Mannschaft zaehlt nicht als Kader dieses Trainings.
insert into public.playerboard_players (organization_id, department_id, team_id, directory_person_id, jersey_number) values
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000002', 'a5000000-2000-4000-8000-000000000001', 7);
set local role authenticated;
select is(pg_temp.review_invalid(3), 'photo_consent_invalid 1:1', 'a place in another squad does not lift the demand');

-- 11-12: Zurueck im Kader laesst sich die Person bewusst abwaehlen.
set local role postgres;
insert into public.playerboard_players (id, organization_id, department_id, team_id, directory_person_id, jersey_number) values
  ('a5000000-4000-4000-8000-000000000005', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-2000-4000-8000-000000000001', 7);
set local role authenticated;
select is(pg_temp.review(3), 'approved/true', 'back in the squad the person can be deselected');
set local role postgres;
select is(pg_temp.linked(), '2,3', 'only the deselected person is unlinked');

-- 13-15: Nach dem Loeschen der Verzeichnisperson ist niemand mehr zu fragen.
update public.consent_records set revoked_at = now(), revoked_by = 'self' where id = 'a5000000-6000-4000-8000-000000000002';
set local role authenticated;
select is(pg_temp.review_invalid(3), 'photo_consent_invalid 2:2', 'before the erasure the revoked consent is demanded');
set local role postgres;
delete from public.directory_people where id = 'a5000000-2000-4000-8000-000000000002';
set local role authenticated;
select is(pg_temp.review(3), 'approved/true', 'an erased person no longer blocks the review');
set local role postgres;
select is(pg_temp.linked(), '3', 'only the remaining person is linked');

-- 16-21: Veo-Zuordnungen beim Loeschen eines Spielers.
insert into public.fixtures (id, organization_id, department_id, team_id, is_home, opponent_name, kickoff_at, status) values
  ('a5000000-3000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1100-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', true, 'Gegner Nord', now() - interval '3 days', 'scheduled');
insert into public.playerboard_veo_matches (fixture_id, organization_id, team_id, veo_match_id, veo_team_id) values
  ('a5000000-3000-4000-8000-000000000001', 'a5000000-1000-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'match-a', 'veo-team');
insert into public.playerboard_veo_player_assignments (organization_id, team_id, fixture_id, veo_jersey_number, player_id, matched_manually) values
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-3000-4000-8000-000000000001', 9, 'a5000000-4000-4000-8000-000000000003', true),
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-3000-4000-8000-000000000001', 7, 'a5000000-4000-4000-8000-000000000005', true),
  ('a5000000-1000-4000-8000-000000000001', 'a5000000-1200-4000-8000-000000000001', 'a5000000-3000-4000-8000-000000000001', 11, null, true);
create function pg_temp.assignment(jersey integer) returns text language sql as $$
  select (player_id is not null)::text || '/' || matched_manually::text from public.playerboard_veo_player_assignments
   where fixture_id = 'a5000000-3000-4000-8000-000000000001' and veo_jersey_number = jersey;
$$;

set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select lives_ok($$select public.playerboard_delete_player('a5000000-4000-4000-8000-000000000003')$$, 'the API can delete a player with a manual assignment');
set local role postgres;
select is(pg_temp.assignment(9), 'false/false', 'the jersey number of the deleted player is matched automatically again');
select is(pg_temp.assignment(7), 'true/true', 'the manual assignment of another player is kept');
select is(pg_temp.assignment(11), 'false/true', 'a deliberate "not assigned" is kept');

delete from public.directory_people where id = 'a5000000-2000-4000-8000-000000000001';
select is(pg_temp.assignment(7), 'false/false', 'erasing the directory person releases the assignment as well');
select lives_ok($$delete from public.teams where id = 'a5000000-1200-4000-8000-000000000001'$$, 'a team with players and Veo assignments can still be deleted');

select * from finish();
rollback;
