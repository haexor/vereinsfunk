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

-- Auch wieder aktivieren zaehlt als Aufnahme. Ein Trigger statt der Update-Regel: Ein noch aktiver
-- Eintrag einer ausgetretenen Person bleibt pflegbar, und die Regel sieht den alten Stand nicht.
create function public.playerboard_block_left_reactivation()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if exists (select 1 from public.directory_people where id = new.directory_person_id and status = 'left') then
    raise exception 'directory_person_left' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.playerboard_block_left_reactivation() from public;
create trigger playerboard_players_block_left_reactivation
  before update of active on public.playerboard_players
  for each row when (new.active and not old.active)
  execute function public.playerboard_block_left_reactivation();
