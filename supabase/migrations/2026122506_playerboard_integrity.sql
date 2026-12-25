begin;

-- Fotopruefung: wie 2026100802, zusaetzlich mit den erfassten Personen, die den Kader verlassen haben.
create or replace function public.playerboard_review_photo_consent(
  target_photo_id uuid, target_people jsonb, all_recognizable_people_listed boolean, make_public boolean
) returns public.playerboard_training_photos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  photo public.playerboard_training_photos;
  training public.playerboard_trainings;
  entry jsonb;
  person_id uuid;
  consent_id uuid;
  invalid jsonb := '[]'::jsonb;
  departed record;
  kept_people uuid[] := '{}';
  result public.playerboard_training_photos;
begin
  select * into photo from public.playerboard_training_photos where id = target_photo_id for update;
  if not found then
    raise exception 'photo_not_found';
  end if;
  select * into training from public.playerboard_trainings
   where organization_id = photo.organization_id and id = photo.training_id;
  if not (
    authz.has_playerboard_team_permission(training.team_id, 'training.manage')
    or (authz.module_enabled(training.organization_id, training.department_id, training.team_id, 'playerboard')
        and authz.has_department_permission(training.department_id, 'consent.manage'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  if not coalesce(all_recognizable_people_listed, false) then
    raise exception 'recognizable_people_not_confirmed';
  end if;
  if coalesce(jsonb_typeof(target_people), '') <> 'array' then
    raise exception 'invalid_people';
  end if;
  if (select count(*) from jsonb_array_elements(target_people)) <>
     (select count(distinct value->>'directoryPersonId') from jsonb_array_elements(target_people)) then
    raise exception 'invalid_people';
  end if;

  for entry in select value from jsonb_array_elements(target_people) loop
    person_id := (entry->>'directoryPersonId')::uuid;
    consent_id := (entry->>'consentRecordId')::uuid;
    if person_id is null or consent_id is null
       or not exists (select 1 from public.directory_people p where p.organization_id = photo.organization_id and p.id = person_id)
       or not authz.playerboard_photo_consent_valid(consent_id, person_id, training.department_id) then
      invalid := invalid || jsonb_build_object('directoryPersonId', entry->'directoryPersonId', 'consentRecordId', entry->'consentRecordId');
    end if;
  end loop;

  -- Wer nicht mehr im Kader dieser Mannschaft steht, fehlt in der Personenauswahl und damit auch in
  -- target_people. Das heisst nicht, dass die Person nicht mehr zu sehen ist: ihre erfasste
  -- Einwilligung wird weiter verlangt, und solange sie gilt, bleibt die Zuordnung bestehen.
  for departed in
    select linked.directory_person_id, linked.consent_record_id
      from public.playerboard_training_photo_people linked
     where linked.photo_id = photo.id
       and not exists (select 1 from public.playerboard_players player
                        where player.organization_id = photo.organization_id and player.team_id = training.team_id
                          and player.directory_person_id = linked.directory_person_id)
       and not exists (select 1 from jsonb_array_elements(target_people) listed
                        where (listed.value->>'directoryPersonId')::uuid = linked.directory_person_id)
  loop
    if authz.playerboard_photo_consent_valid(departed.consent_record_id, departed.directory_person_id, training.department_id) then
      kept_people := kept_people || departed.directory_person_id;
    else
      invalid := invalid || jsonb_build_object('directoryPersonId', departed.directory_person_id, 'consentRecordId', departed.consent_record_id);
    end if;
  end loop;
  if jsonb_array_length(invalid) > 0 then
    raise exception 'photo_consent_invalid' using detail = invalid::text;
  end if;

  delete from public.playerboard_training_photo_people where photo_id = photo.id and directory_person_id <> all(kept_people);
  insert into public.playerboard_training_photo_people (organization_id, photo_id, directory_person_id, consent_record_id)
    select photo.organization_id, photo.id, (value->>'directoryPersonId')::uuid, (value->>'consentRecordId')::uuid
      from jsonb_array_elements(target_people);

  update public.playerboard_training_photos set
    consent_review_status = 'approved',
    all_recognizable_people_listed = true,
    consent_reviewed_by = auth.uid(),
    consent_reviewed_at = now(),
    public = coalesce(make_public, false)
  where id = photo.id
  returning * into result;
  return result;
end;
$$;
revoke all on function public.playerboard_review_photo_consent(uuid, jsonb, boolean, boolean) from public;
grant execute on function public.playerboard_review_photo_consent(uuid, jsonb, boolean, boolean) to authenticated;

-- Beim Loeschen eines Spielers setzt der Fremdschluessel nur player_id auf null; matched_manually
-- blieb true, und die Rueckennummer galt fuer jeden weiteren Abgleich als bewusst "Nicht zugeordnet".
-- BEFORE DELETE, weil die Zeilen nach dem SET NULL nicht mehr zum Spieler gehoeren. Ein bewusstes
-- "Nicht zugeordnet" hat schon vorher keine player_id und bleibt unberuehrt.
create or replace function public.playerboard_release_manual_veo_assignments() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.playerboard_veo_player_assignments
     set player_id = null, matched_manually = false
   where organization_id = old.organization_id and team_id = old.team_id and player_id = old.id;
  return old;
end;
$$;
revoke all on function public.playerboard_release_manual_veo_assignments() from public, anon, authenticated;

drop trigger if exists playerboard_players_release_manual_veo on public.playerboard_players;
create trigger playerboard_players_release_manual_veo
  before delete on public.playerboard_players
  for each row execute function public.playerboard_release_manual_veo_assignments();

commit;
