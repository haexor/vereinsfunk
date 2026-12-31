begin;

-- specs/011: Eine Person loescht ihr eigenes Konto. Die Profilzeile bleibt ohne Angaben stehen, weil
-- Beitraege, Freigaben und das Protokoll des Vereins auf sie verweisen. Den Zugang selbst entfernt
-- danach die API im Auth-Dienst.
alter table public.profiles add column deleted_at timestamptz;

-- Ein schon ausgestelltes Zugangstoken gilt nach dem Loeschen noch bis zu einer Stunde.
alter policy profiles_update_self on public.profiles
  using (id = auth.uid() and deleted_at is null)
  with check (id = auth.uid() and deleted_at is null);

-- Was zuerst uebergeben werden muss. "last_owner" zaehlt wie prevent_last_owner_removal().
create function public.account_deletion_blockers(target uuid) returns jsonb
language sql volatile security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'reason', blocker.reason, 'organizationId', blocker.organization_id, 'organizationName', organization.name
         ) order by organization.name nulls first, blocker.organization_id, blocker.reason), '[]'::jsonb)
    from (
      select 'last_owner' as reason, own.organization_id
        from public.organization_memberships own
       where own.user_id = target and own.role = 'organization_owner'
         and not exists (
           select 1 from public.organization_memberships other
            where other.organization_id = own.organization_id and other.role = 'organization_owner'
              and other.id <> own.id and other.expires_at is null
         )
      union
      select 'responsible_person', profile.organization_id
        from public.organization_profiles profile
       where profile.responsible_person_profile_id = target
      union
      select 'editorial_responsible', connection.organization_id
        from public.social_connections connection
       where connection.editorial_responsible_profile_id = target and connection.archived_at is null
      union
      select 'platform_admin', null::uuid
        from public.platform_admins admin
       where admin.user_id = target
    ) blocker
    left join public.organizations organization on organization.id = blocker.organization_id
$$;

create function public.delete_account(target uuid, correlation uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  affected uuid;
begin
  -- Die Sperre haelt neue Mitgliedschaften auf (reject_deleted_account).
  perform 1 from public.profiles where id = target and deleted_at is null for update;
  if not found then return; end if;

  -- Loeschen zwei Inhaber gleichzeitig ihr Konto, sieht der zweite den ersten nicht mehr.
  perform 1 from public.organization_memberships membership
    where membership.role = 'organization_owner' and membership.organization_id in (
      select own.organization_id from public.organization_memberships own
       where own.user_id = target and own.role = 'organization_owner')
    order by membership.id for update;

  if public.account_deletion_blockers(target) <> '[]'::jsonb then
    raise exception 'account_deletion_blocked';
  end if;

  for affected in
    select organization_id from public.organization_memberships where user_id = target
    union select organization_id from public.department_memberships where user_id = target
    union select organization_id from public.team_memberships where user_id = target
    union select organization_id from public.directory_people where profile_id = target
    order by 1
  loop
    insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
      values (affected, target, 'account.deleted', 'profiles', target, correlation, '{}');
  end loop;

  delete from public.team_memberships where user_id = target;
  delete from public.department_memberships where user_id = target;
  delete from public.organization_memberships where user_id = target;
  delete from public.policy_reviewers where user_id = target;
  delete from public.member_review_trust where user_id = target;
  update public.directory_people set profile_id = null where profile_id = target;
  update public.profiles
     set display_name = 'Gelöschtes Konto', avatar_path = null, deleted_at = now()
   where id = target;
end;
$$;

-- Mit dem noch gueltigen Token laesst sich sonst eine Einladung annehmen oder ein Verein anlegen.
create function public.reject_deleted_account() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  account uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
  if account is null then return new; end if;
  -- Erst auf eine laufende Loeschung warten, dann in einer neuen Anweisung ihren Stand lesen.
  perform 1 from public.profiles where id = account for key share;
  if exists (select 1 from public.profiles where id = account and deleted_at is not null) then
    raise exception 'account_deleted';
  end if;
  return new;
end;
$$;

create trigger organization_memberships_reject_deleted_account
  before insert or update of user_id on public.organization_memberships
  for each row execute function public.reject_deleted_account('user_id');
create trigger department_memberships_reject_deleted_account
  before insert or update of user_id on public.department_memberships
  for each row execute function public.reject_deleted_account('user_id');
create trigger team_memberships_reject_deleted_account
  before insert or update of user_id on public.team_memberships
  for each row execute function public.reject_deleted_account('user_id');
create trigger platform_admins_reject_deleted_account
  before insert or update of user_id on public.platform_admins
  for each row execute function public.reject_deleted_account('user_id');
create trigger directory_people_reject_deleted_account
  before insert or update of profile_id on public.directory_people
  for each row execute function public.reject_deleted_account('profile_id');

revoke all on function public.account_deletion_blockers(uuid) from public, anon, authenticated;
revoke all on function public.delete_account(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reject_deleted_account() from public, anon, authenticated;
grant execute on function public.account_deletion_blockers(uuid) to service_role;
grant execute on function public.delete_account(uuid, uuid) to service_role;

commit;
