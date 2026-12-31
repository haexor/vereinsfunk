-- specs/010: Rechte und Funktionen auf die Zuordnungen umstellen, alte Spalten entfernen. Die
-- Funktionen sind die bisherige letzte Fassung; geaendert ist nur die Stelle mit der Gruppe der Person.

CREATE OR REPLACE FUNCTION public.create_invitation(target_organization_id uuid, target_department_id uuid, target_team_id uuid, target_email text, target_role text, target_token_hash text, target_directory_person_id uuid DEFAULT NULL::uuid)
 RETURNS invitations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  normalized_email text := lower(trim(target_email));
  existing record;
  result public.invitations;
begin
  if not authz.can_manage_invitation(target_organization_id, target_department_id, target_team_id, target_role) then
    raise exception 'insufficient_permission';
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
              -- Der Kadereintrag bleibt als Geschichte stehen: Er allein genuegt nicht (specs/010).
              and authz.person_in_team(person.id, target_team_id)
         )
         or authz.has_organization_permission(person.organization_id, 'directory.read')
         or authz.has_person_permission(person.id, 'directory.read')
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
$function$;

CREATE OR REPLACE FUNCTION public.connect_person_account(target_person_id uuid, target_email text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  person public.directory_people;
  account_id uuid;
begin
  select * into person from public.directory_people where id = target_person_id for update;
  if not found or not (
    authz.has_organization_permission(person.organization_id, 'directory.read')
    or authz.has_person_permission(person.id, 'directory.read')
  ) then
    raise exception 'insufficient_permission';
  end if;
  if person.profile_id is not null then raise exception 'person_has_account'; end if;

  select account.id into account_id from auth.users account
   where lower(account.email) = lower(trim(target_email))
     and (
       exists (select 1 from public.organization_memberships membership
                where membership.organization_id = person.organization_id and membership.user_id = account.id
                  and authz.has_organization_permission(membership.organization_id, 'member.invite'))
       or exists (select 1 from public.department_memberships membership
                where membership.organization_id = person.organization_id and membership.user_id = account.id
                  and authz.has_department_permission(membership.department_id, 'member.invite'))
       or exists (select 1 from public.team_memberships membership
                where membership.organization_id = person.organization_id and membership.user_id = account.id
                  and (authz.has_team_permission(membership.team_id, 'member.invite')
                       or (membership.role = 'player' and authz.has_team_permission(membership.team_id, 'player.invite'))))
     );
  if account_id is null then raise exception 'account_not_found'; end if;

  update public.directory_people set profile_id = account_id where id = person.id;
  return account_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.person_profile(target_person_id uuid, period text DEFAULT 'season'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  person public.directory_people;
  organization_timezone text;
  caller uuid := auth.uid();
  visible boolean;
  team_rows jsonb := '[]'::jsonb;
  squad record;
  ranking record;
  from_date date;
begin
  if period not in ('season', 'all') then
    raise exception 'invalid_period';
  end if;
  if caller is null then
    return null;
  end if;

  select * into person from public.directory_people where id = target_person_id;
  if not found then
    return null;
  end if;

  visible := exists (
      select 1 from public.playerboard_players player
       where player.organization_id = person.organization_id
         and player.directory_person_id = person.id
         and authz.can_view_playerboard_stats(player.team_id)
    )
    or authz.has_organization_permission(person.organization_id, 'directory.read')
    or authz.has_person_permission(person.id, 'directory.read');
  if not visible then
    return null;
  end if;

  select organization.timezone into organization_timezone from public.organizations organization where organization.id = person.organization_id;

  for squad in
    select player.id as player_id, player.team_id, player.jersey_number, player.position, player.active,
           team.name as team_name, team.department_id
      from public.playerboard_players player
      join public.teams team on team.organization_id = player.organization_id and team.id = player.team_id
     where player.organization_id = person.organization_id
       and player.directory_person_id = person.id
       and authz.can_view_playerboard_stats(player.team_id)
     order by player.active desc, team.name, team.id
  loop
    from_date := null;
    if period = 'season' then
      from_date := authz.current_season_start(
        authz.resolve_playerboard_setting(person.organization_id, squad.department_id, squad.team_id, 'season_start')::date,
        (now() at time zone organization_timezone)::date
      );
    end if;

    -- Ein inaktiver Spieler ohne Punkte im Zeitraum steht nicht in der Rangliste: Platz null, 0 Punkte.
    select rows.rank, rows.total, rows.category_totals into ranking
      from authz.playerboard_ranking_rows(squad.team_id, from_date, null) rows
     where rows.player_id = squad.player_id;

    team_rows := team_rows || jsonb_build_array(jsonb_build_object(
      'teamId', squad.team_id,
      'teamName', squad.team_name,
      'playerId', squad.player_id,
      'jerseyNumber', squad.jersey_number,
      'position', squad.position,
      'active', squad.active,
      'isSelf', person.profile_id is not null and person.profile_id = caller,
      'rank', ranking.rank,
      'total', coalesce(ranking.total, 0),
      'categoryTotals', coalesce(ranking.category_totals, '{}'::jsonb),
      'veoMatches', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'fixtureId', mapped.fixture_id,
                 'kickoffAt', fixture.kickoff_at,
                 'opponentName', fixture.opponent_name,
                 'jerseyNumber', assignment.veo_jersey_number,
                 'stats', stats.items)
                order by fixture.kickoff_at)
          from public.playerboard_veo_player_assignments assignment
          join public.playerboard_veo_matches mapped
            on mapped.organization_id = person.organization_id
           and mapped.team_id = squad.team_id
           and mapped.fixture_id = assignment.fixture_id
          join public.fixtures fixture
            on fixture.organization_id = person.organization_id
           and fixture.team_id = squad.team_id
           and fixture.id = mapped.fixture_id
          cross join lateral (
            select jsonb_object_agg(stat.stat_type, stat.value) as items
              from public.playerboard_veo_player_stats stat
             where stat.organization_id = person.organization_id
               and stat.team_id = squad.team_id
               and stat.fixture_id = assignment.fixture_id
               and stat.assignment_id = assignment.id
          ) stats
         where assignment.organization_id = person.organization_id
           and assignment.team_id = squad.team_id
           and assignment.player_id = squad.player_id
           and (from_date is null or (fixture.kickoff_at at time zone organization_timezone)::date >= from_date)
           and stats.items is not null
      ), '[]'::jsonb)
    ));
  end loop;

  return jsonb_build_object(
    'id', person.id,
    'organizationId', person.organization_id,
    'firstName', person.first_name,
    'lastName', person.last_name,
    'status', person.status,
    'teams', team_rows
  );
end;
$function$;

CREATE OR REPLACE FUNCTION authz.can_read_consent_evidence_object(target_organization_id uuid, target_consent_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when not exists (
      select 1 from public.consent_records record
      where record.organization_id = target_organization_id and record.id = target_consent_id
    ) then false
    else authz.has_organization_permission(target_organization_id, 'consent.manage') or coalesce((
      select authz.has_person_permission(record.directory_person_id, 'consent.manage')
      from public.consent_records record
      where record.organization_id = target_organization_id and record.id = target_consent_id
        and record.directory_person_id is not null
    ), false)
  end;
$function$;

CREATE OR REPLACE FUNCTION public.playerboard_create_player(target_team_id uuid, target_first_name text, target_last_name text, target_birth_year integer, target_is_minor boolean, target_email text, target_jersey_number integer, target_position text, target_created_by uuid)
 RETURNS playerboard_players
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  team public.teams;
  person_id uuid;
  result public.playerboard_players;
begin
  select * into team from public.teams where id = target_team_id;
  if not found then
    raise exception 'team_not_found';
  end if;
  insert into public.directory_people (organization_id, first_name, last_name, birth_year, is_minor, status, email)
  values (team.organization_id, btrim(target_first_name), btrim(target_last_name), target_birth_year,
          coalesce(target_is_minor, false), 'active', nullif(lower(btrim(target_email)), ''))
  returning id into person_id;
  insert into public.directory_person_assignments (organization_id, person_id, department_id, team_id)
  values (team.organization_id, person_id, team.department_id, team.id);
  insert into public.playerboard_players (organization_id, department_id, team_id, directory_person_id, jersey_number, position, created_by)
  values (team.organization_id, team.department_id, team.id, person_id, target_jersey_number, nullif(btrim(target_position), ''), target_created_by)
  returning * into result;
  return result;
end;
$function$;

alter policy directory_people_select on public.directory_people using (
  authz.has_organization_permission(organization_id, 'directory.read')
  or authz.has_person_permission(id, 'directory.read')
);
alter policy playerboard_players_insert on public.playerboard_players with check (
  authz.has_playerboard_team_permission(team_id, 'training.manage')
  and exists (
    select 1 from public.directory_people person
     where person.organization_id = playerboard_players.organization_id
       and person.id = playerboard_players.directory_person_id
       and authz.person_in_team(person.id, playerboard_players.team_id)
  )
);
alter table public.directory_people drop column team_id, drop column department_id;

-- Ein Trainer darf niemanden wieder aktivieren, der nicht mehr zur Mannschaft gehoert.
alter policy playerboard_players_update on public.playerboard_players with check (
  authz.has_playerboard_team_permission(team_id, 'training.manage')
  and (not active or authz.person_in_team(directory_person_id, team_id))
);
-- Offene Anfragen sieht jede Abteilung der Person, nicht nur die, unter der sie angelegt wurde (research.md R5).
alter policy consent_requests_select on public.consent_requests using (
  authz.has_department_permission(department_id, 'consent.manage')
  or authz.has_person_permission(directory_person_id, 'consent.manage')
);
