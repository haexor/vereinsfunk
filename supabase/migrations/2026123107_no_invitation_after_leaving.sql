-- Wer ausgetreten ist, bekommt ueber keine mit der Person verknuepfte Einladung mehr einen Zugang.
-- Einladungen ohne directory_person_id bleiben moeglich (eine Familienadresse gehoert oft mehreren,
-- ein Abgleich ueber die E-Mail traefe die Falschen). Der Trigger deckt
-- Anlegen (create_invitation), erneutes Senden (resend_invitation, neuer token_hash) und Annehmen
-- (accept_invitation, setzt accepted_at) ab; beim Annehmen rollt damit auch die Mitgliedschaft
-- zurueck. Zurueckziehen bleibt moeglich.
create function authz.block_invitation_for_left_person() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (
    select 1 from public.directory_people person
     where person.organization_id = new.organization_id
       and person.id = new.directory_person_id
       and person.status = 'left'
  ) then
    raise exception 'directory_person_left';
  end if;
  return new;
end;
$$;

revoke all on function authz.block_invitation_for_left_person() from public;

create trigger invitations_block_left_person
  before insert or update of token_hash, accepted_at on public.invitations
  for each row execute function authz.block_invitation_for_left_person();
