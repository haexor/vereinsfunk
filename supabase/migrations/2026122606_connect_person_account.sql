-- Plan 061: Hat eine Adresse in der Gruppe schon ein Konto, geht keine Einladung mehr raus
-- (already_a_member). Dann verbindet diese Funktion das Konto mit der Person, zum Beispiel das der Eltern
-- mit dem zweiten Kind. Gesucht wird nur unter Konten, denen der Aufrufer Aufgaben geben darf: Jede andere
-- Adresse sieht wie eine unbekannte aus.
create function public.connect_person_account(target_person_id uuid, target_email text) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  person public.directory_people;
  account_id uuid;
begin
  select * into person from public.directory_people where id = target_person_id for update;
  if not found or not (
    authz.has_organization_permission(person.organization_id, 'directory.read')
    or (person.department_id is not null and authz.has_department_permission(person.department_id, 'directory.read'))
    or (person.team_id is not null and authz.has_team_permission(person.team_id, 'directory.read'))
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
                  and authz.has_team_permission(membership.team_id, 'member.invite'))
     );
  if account_id is null then raise exception 'account_not_found'; end if;

  update public.directory_people set profile_id = account_id where id = person.id;
  return account_id;
end;
$$;
revoke all on function public.connect_person_account(uuid, text) from public, anon;
grant execute on function public.connect_person_account(uuid, text) to authenticated;
