-- Plan 061: Zugang gibt man von der Seite der Person aus, auf jeder Ebene. Bisher ging das nur fuer den
-- Kader einer Mannschaft (Paket 052). Der Fehlername bleibt, damit API und Datenbank in beliebiger
-- Reihenfolge ausgeliefert werden koennen. accept_invitation verknuepft das Konto unveraendert.
alter table public.invitations drop constraint invitations_directory_person_team_check;

create or replace function public.create_invitation(
  target_organization_id uuid,
  target_department_id uuid,
  target_team_id uuid,
  target_email text,
  target_role text,
  target_token_hash text,
  target_directory_person_id uuid default null
) returns public.invitations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_email text := lower(trim(target_email));
  existing record;
  result public.invitations;
begin
  if target_team_id is not null then
    if not authz.has_team_permission(target_team_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  elsif target_department_id is not null then
    if not authz.has_department_permission(target_department_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  else
    if not authz.has_organization_permission(target_organization_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  end if;
  if not authz.can_assign_role(target_organization_id, target_department_id, target_team_id, target_role) then
    raise exception 'insufficient_permission';
  end if;
  if not authz.resolve_policy_flag(target_organization_id, target_department_id, target_team_id, 'invite_allowed') then
    raise exception 'insufficient_permission';
  end if;
  -- Aus dem Kader dieser Mannschaft, oder jemand, dessen Angaben der Einladende lesen darf
  -- (dieselbe Regel wie directory_people_select, das hier wegen security definer nicht greift).
  if target_directory_person_id is not null and not exists (
    select 1 from public.directory_people person
     where person.organization_id = target_organization_id
       and person.id = target_directory_person_id
       and (
         exists (
           select 1 from public.playerboard_players player
            where player.organization_id = target_organization_id
              and player.team_id = target_team_id
              and player.directory_person_id = person.id
         )
         or authz.has_organization_permission(person.organization_id, 'directory.read')
         or (person.department_id is not null and authz.has_department_permission(person.department_id, 'directory.read'))
         or (person.team_id is not null and authz.has_team_permission(person.team_id, 'directory.read'))
       )
  ) then
    raise exception 'directory_person_not_in_team';
  end if;

  select * into existing from public.invitations
    where organization_id = target_organization_id
      and email = normalized_email
      and department_id is not distinct from target_department_id
      and team_id is not distinct from target_team_id
      and accepted_at is null
      and revoked_at is null
    for update;

  if found then
    if existing.expires_at >= now() then
      raise exception 'invitation_already_open';
    end if;
    delete from public.invitations where id = existing.id;
  end if;

  perform authz.register_invitation_send(target_organization_id, target_department_id, target_team_id, normalized_email);

  begin
    insert into public.invitations (organization_id, department_id, team_id, email, role, token_hash, invited_by, expires_at, directory_person_id)
      values (target_organization_id, target_department_id, target_team_id, normalized_email, target_role, target_token_hash, auth.uid(), now() + interval '14 days', target_directory_person_id)
      returning * into result;
  exception when unique_violation then
    raise exception 'invitation_already_open';
  end;

  return result;
end;
$$;
