-- specs/010: Der Abgleich schreibt Person und Zuordnung zusammen. In zwei Anfragen bliebe bei einem
-- Fehler dazwischen eine Person ohne Gruppe zurueck, oder ein Wechsel haette nur die alte entfernt.

-- Ersetzt die Zuordnung dieser Quelle. Von Hand gesetzte und die anderer Quellen bleiben.
create function public.set_source_assignment(
  target_organization_id uuid, target_person_id uuid, target_source_id uuid, target_department_id uuid, target_team_id uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.directory_person_assignments where person_id = target_person_id and source_id = target_source_id;
  -- Dieselbe Zuordnung von Hand bleibt, was sie ist.
  insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id, source_id)
    values (target_organization_id, target_person_id, target_department_id, target_team_id, target_source_id)
    on conflict (person_id, department_id, team_id) do nothing;
end;
$$;

create function public.create_source_person(person jsonb, target_department_id uuid, target_team_id uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  created public.directory_people;
begin
  insert into public.directory_people (
    organization_id, first_name, last_name, birth_year, is_minor, status, joined_at, left_at, email,
    source_id, external_id, source_updated_at
  )
  select organization_id, first_name, last_name, birth_year, is_minor, status, joined_at, left_at, email,
         source_id, external_id, source_updated_at
    from jsonb_populate_record(null::public.directory_people, person)
  returning * into created;
  if target_department_id is not null then
    perform public.set_source_assignment(created.organization_id, created.id, created.source_id, target_department_id, target_team_id);
  end if;
  return created.id;
end;
$$;

revoke all on function public.set_source_assignment(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_source_person(jsonb, uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_source_assignment(uuid, uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.create_source_person(jsonb, uuid, uuid) to service_role;
