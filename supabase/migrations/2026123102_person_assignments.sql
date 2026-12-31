-- specs/010: Eine Person kann mehreren Abteilungen und Mannschaften zugeordnet sein. Diese Migration
-- legt die Zuordnungen an und uebernimmt den Bestand; 2026123103 stellt die Rechte um und entfernt
-- die alten Spalten.
create table public.directory_person_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  person_id uuid not null,
  department_id uuid not null,
  team_id uuid,
  -- null: von Hand gesetzt. Sonst ersetzt nur der Abgleich dieser Quelle die Zuordnung.
  source_id uuid,
  created_at timestamptz not null default now(),
  unique nulls not distinct (person_id, department_id, team_id),
  foreign key (organization_id, person_id) references public.directory_people(organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) references public.departments(organization_id, id) on delete cascade,
  foreign key (organization_id, department_id, team_id) references public.teams(organization_id, department_id, id),
  foreign key (organization_id, source_id) references public.integration_sources(organization_id, id) on delete set null (source_id)
);
create index directory_person_assignments_scope_idx on public.directory_person_assignments(organization_id, department_id, team_id);

-- Mannschaft geloescht: Die Person bleibt in der Abteilung. Wird die Abteilung selbst geloescht,
-- ist sie hier schon unsichtbar, und die Zuordnung geht mit.
create function authz.release_team_assignments() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.departments where id = old.department_id) then
    delete from public.directory_person_assignments where team_id = old.id;
  else
    delete from public.directory_person_assignments gone
     where gone.team_id = old.id
       and exists (select 1 from public.directory_person_assignments kept
                    where kept.person_id = gone.person_id and kept.department_id = old.department_id and kept.team_id is null);
    update public.directory_person_assignments set team_id = null where team_id = old.id;
  end if;
  return old;
end;
$$;
revoke all on function authz.release_team_assignments() from public;
create trigger release_team_assignments before delete on public.teams
  for each row execute function authz.release_team_assignments();

-- Wer nicht mehr zur Mannschaft gehoert, ist in ihrem Kader inaktiv, egal wer die Zuordnung entfernt. Punkte bleiben.
create function authz.deactivate_unassigned_players() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.team_id is not null and (tg_op = 'DELETE' or new.team_id is distinct from old.team_id) then
    update public.playerboard_players set active = false
     where team_id = old.team_id and directory_person_id = old.person_id and active;
  end if;
  return null;
end;
$$;
revoke all on function authz.deactivate_unassigned_players() from public;
create trigger deactivate_unassigned_players after update or delete on public.directory_person_assignments
  for each row execute function authz.deactivate_unassigned_players();

-- Bestand: die bisherige Gruppe jeder Person, mit ihrer Quelle.
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id, source_id)
  select person.organization_id, person.id, coalesce(team.department_id, person.department_id), team.id, person.source_id
    from public.directory_people person
    left join public.teams team on team.organization_id = person.organization_id and team.id = person.team_id
   where coalesce(team.department_id, person.department_id) is not null;

-- Dazu jede Mannschaft, in deren Kader die Person aktiv ist. Ein inaktiver Eintrag ist Geschichte; sonst
-- saehen Trainer die Angaben Ehemaliger wieder.
insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id)
  select distinct player.organization_id, player.directory_person_id, team.department_id, team.id
    from public.playerboard_players player
    join public.teams team on team.organization_id = player.organization_id and team.id = player.team_id
   where player.active
  on conflict (person_id, department_id, team_id) do nothing;

alter table public.directory_person_assignments enable row level security;
alter table public.directory_person_assignments force row level security;
revoke all on public.directory_person_assignments from anon, authenticated;
grant select on public.directory_person_assignments to authenticated;
grant all privileges on public.directory_person_assignments to service_role;

-- Wer nur ein Recht auf einer Gruppe hat, sieht nur die Zuordnungen dieser Gruppe.
create policy directory_person_assignments_select on public.directory_person_assignments for select to authenticated using (
  authz.has_organization_permission(organization_id, 'directory.read')
  or authz.has_department_permission(department_id, 'directory.read')
  or (team_id is not null and authz.has_team_permission(team_id, 'directory.read'))
);

-- Ein Recht auf einer Person: im Verein oder in irgendeiner ihrer Zuordnungen.
create function authz.has_person_permission(target_person_id uuid, permission text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.directory_people person
     where person.id = target_person_id and authz.has_organization_permission(person.organization_id, permission)
  ) or exists (
    select 1 from public.directory_person_assignments assignment
     where assignment.person_id = target_person_id
       and (authz.has_department_permission(assignment.department_id, permission)
         or (assignment.team_id is not null and authz.has_team_permission(assignment.team_id, permission)))
  );
$$;
create function authz.person_in_team(target_person_id uuid, target_team_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.directory_person_assignments assignment
     where assignment.person_id = target_person_id and assignment.team_id = target_team_id
  );
$$;
revoke all on function authz.has_person_permission(uuid, text) from public;
revoke all on function authz.person_in_team(uuid, uuid) from public;
grant execute on function authz.has_person_permission(uuid, text) to authenticated, service_role;
grant execute on function authz.person_in_team(uuid, uuid) to authenticated, service_role;
