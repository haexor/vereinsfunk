-- specs/010 US2: Personen entstehen nur unter "Mitglieder" und durch den Abgleich. Der Kader
-- verweist nur noch auf sie.
drop function public.playerboard_create_player(uuid, text, text, integer, boolean, text, integer, text, uuid);

-- Wer ausgetreten ist, wird in keinen Kader mehr aufgenommen. Bestehende Eintraege bleiben.
alter policy playerboard_players_insert on public.playerboard_players with check (
  authz.has_playerboard_team_permission(team_id, 'training.manage')
  and exists (
    select 1 from public.directory_people person
     where person.organization_id = playerboard_players.organization_id
       and person.id = playerboard_players.directory_person_id
       and person.status <> 'left'
       and authz.person_in_team(person.id, playerboard_players.team_id)
  )
);
