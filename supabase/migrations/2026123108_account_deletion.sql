begin;

-- specs/011: Eine Person loescht ihr eigenes Konto. Die Profilzeile bleibt ohne Angaben stehen, weil
-- Beitraege, Freigaben und das Protokoll des Vereins auf sie verweisen. Den Zugang selbst entfernt
-- danach die API im Auth-Dienst.
alter table public.profiles add column deleted_at timestamptz;

-- Ob jemand minderjaehrig ist, steht nur im Verzeichnis des Vereins. Nach dem Trennen braucht die
-- Freigabe eines noch offenen Beitrags diese Angabe weiterhin (is_profile_minor). Eigene Tabelle, weil
-- jede Person ihre Profilzeile aendern darf und die Angabe nur fuer diesen Verein gilt.
create table public.deleted_minor_accounts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (organization_id, profile_id)
);
alter table public.deleted_minor_accounts enable row level security;
revoke all on public.deleted_minor_accounts from public, anon, authenticated;
grant all privileges on public.deleted_minor_accounts to service_role;

create or replace function authz.is_profile_minor(target_organization_id uuid, target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.directory_people dp
    where dp.organization_id = target_organization_id
      and dp.profile_id = target_profile_id
      and dp.is_minor = true
  ) or exists (
    select 1 from public.deleted_minor_accounts deleted
    where deleted.organization_id = target_organization_id and deleted.profile_id = target_profile_id
  );
$$;

-- Ein schon ausgestelltes Zugangstoken gilt nach dem Loeschen noch bis zu einer Stunde.
alter policy profiles_update_self on public.profiles
  using (id = auth.uid() and deleted_at is null)
  with check (id = auth.uid() and deleted_at is null);

-- Was zuerst uebergeben werden muss. "last_owner" zaehlt wie prevent_last_owner_removal().
create function public.account_deletion_blockers(target uuid) returns jsonb
language sql volatile security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'reason', blocker.reason, 'organizationId', blocker.organization_id, 'organizationName', organization.name,
           'departmentId', blocker.department_id, 'departmentName', department.name
         ) order by organization.name nulls first, blocker.organization_id, blocker.reason, department.name nulls first, blocker.department_id), '[]'::jsonb)
    from (
      select 'last_owner' as reason, own.organization_id, null::uuid as department_id
        from public.organization_memberships own
       where own.user_id = target and own.role = 'organization_owner'
         and not exists (
           select 1 from public.organization_memberships other
            where other.organization_id = own.organization_id and other.role = 'organization_owner'
              and other.id <> own.id and other.expires_at is null
         )
      union
      select 'responsible_person', profile.organization_id, null
        from public.organization_profiles profile
       where profile.responsible_person_profile_id = target
      union
      -- Mit der Abteilung, der der Kanal gehoert: Nur dort darf ihn deren Leitung aendern.
      select 'editorial_responsible', connection.organization_id, connection.owner_department_id
        from public.social_connections connection
       where connection.editorial_responsible_profile_id = target and connection.archived_at is null
      union
      select 'platform_admin', null, null
        from public.platform_admins admin
       where admin.user_id = target
    ) blocker
    left join public.organizations organization on organization.id = blocker.organization_id
    left join public.departments department on department.id = blocker.department_id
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
  -- Beides sieht nur die Person selbst; Nachrichten und Vorschlaege des Assistenten folgen.
  delete from public.text_workshop_drafts where created_by = target;
  delete from public.agent_conversations where created_by = target;
  -- Vorschlaege, aus denen kein Beitrag wurde. Beitraege gehoeren dem Verein, auch angefangene.
  -- Erst die Vorschlaege sperren, in derselben Reihenfolge wie der Worker beim Abschliessen.
  perform 1 from public.generation_candidates candidate
    where candidate.composition_session_id in (
      select session.id from public.composition_sessions session where session.created_by = target and session.post_id is null)
    order by candidate.id for update;
  delete from public.composition_sessions where created_by = target and post_id is null;
  -- Kein Hindernis: Die Oberflaeche kennt dieses Feld nicht, niemand koennte es uebergeben. Verlangt der
  -- Verein eine zustaendige Person, nimmt der Kanal bis zu einem neuen Eintrag keine Beitraege an.
  update public.social_connections set responsible_profile_id = null where responsible_profile_id = target;
  -- Nur noch an archivierten Kanaelen, sonst waere es ein Hindernis.
  update public.social_connections set editorial_responsible_profile_id = null where editorial_responsible_profile_id = target;
  update public.profiles
     set display_name = 'Gelöschtes Konto', avatar_path = null, deleted_at = now()
   where id = target;
  insert into public.deleted_minor_accounts (organization_id, profile_id)
    select distinct organization_id, target from public.directory_people where profile_id = target and is_minor;
  update public.directory_people set profile_id = null where profile_id = target;
end;
$$;

-- Scheitert nach delete_account der Auth-Dienst, holt der Worker das Entfernen des Zugangs nach.
create function public.pending_account_deletions() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select profile.id from public.profiles profile
    join auth.users account on account.id = profile.id
   where profile.deleted_at is not null and account.deleted_at is null
   order by profile.deleted_at limit 100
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
-- Ein zweites Geraet speichert vielleicht gerade noch.
create trigger text_workshop_drafts_reject_deleted_account
  before insert or update of created_by on public.text_workshop_drafts
  for each row execute function public.reject_deleted_account('created_by');
create trigger composition_sessions_reject_deleted_account
  before insert or update of created_by on public.composition_sessions
  for each row execute function public.reject_deleted_account('created_by');
create trigger agent_conversations_reject_deleted_account
  before insert or update of created_by on public.agent_conversations
  for each row execute function public.reject_deleted_account('created_by');
-- Wer gleichzeitig als verantwortlich eingetragen wird, faellt sonst durch die Pruefung der Hindernisse.
create trigger organization_profiles_reject_deleted_account
  before insert or update of responsible_person_profile_id on public.organization_profiles
  for each row execute function public.reject_deleted_account('responsible_person_profile_id');
create trigger social_connections_reject_deleted_responsible
  before insert or update of responsible_profile_id on public.social_connections
  for each row execute function public.reject_deleted_account('responsible_profile_id');
create trigger social_connections_reject_deleted_editorial_responsible
  before insert or update of editorial_responsible_profile_id on public.social_connections
  for each row execute function public.reject_deleted_account('editorial_responsible_profile_id');

revoke all on function public.account_deletion_blockers(uuid) from public, anon, authenticated;
revoke all on function public.delete_account(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pending_account_deletions() from public, anon, authenticated;
revoke all on function public.reject_deleted_account() from public, anon, authenticated;
grant execute on function public.account_deletion_blockers(uuid) to service_role;
grant execute on function public.delete_account(uuid, uuid) to service_role;
grant execute on function public.pending_account_deletions() to service_role;

commit;
