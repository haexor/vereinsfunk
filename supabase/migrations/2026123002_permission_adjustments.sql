begin;

-- specs/008-module-permissions: die Rolle einer Mitgliedschaft ist eine Vorlage, einzelne Rechte
-- kommen hinzu oder werden abgezogen. "Admin" ist das Paar member.invite + member.remove.

CREATE OR REPLACE FUNCTION authz.role_permissions(role text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select case role
    when 'organization_owner' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite']
    when 'organization_admin' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite']
    when 'social_manager' then array['post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','analytics.view']
    when 'billing_admin' then array['billing.manage','analytics.view']
    when 'organization_viewer' then array['analytics.view']
    when 'department_admin' then array['department.manage','member.invite','member.remove','team.manage','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite']
    when 'editor' then array['post.create','post.edit','post.submit','analytics.view']
    when 'approver' then array['post.approve','analytics.view']
    when 'contributor' then array['post.create','post.submit']
    when 'viewer' then array['analytics.view']
    when 'team_manager' then array['post.create','post.edit','post.submit','analytics.view','player.invite','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage','matchspace.view','matchspace.manage','matchspace.delete']
    when 'player' then array['training.view','matchspace.view']
    else array[]::text[]
  end;
$function$;

create or replace function authz.membership_permissions(role text, added text[], removed text[]) returns text[]
language sql immutable set search_path = pg_catalog as $$
  select coalesce(array_agg(distinct permission), array[]::text[])
    from unnest(authz.role_permissions(role) || added) as permission
   where not (permission = any(removed));
$$;
revoke all on function authz.membership_permissions(text, text[], text[]) from public;

create or replace function authz.valid_adjustments(role text, added text[], removed text[]) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select added <@ authz.role_permissions('organization_owner')
     and removed <@ authz.role_permissions('organization_owner')
     -- FR-011: Abrechnung haengt allein an der Rolle. Ein Abzug waere fuer jemanden ohne das Recht
     -- wieder aufhebbar und damit eine Vergabe.
     and not ('billing.manage' = any(added || removed))
     and not (added && removed)
     and ('member.invite' = any(added)) = ('member.remove' = any(added))
     and ('member.invite' = any(removed)) = ('member.remove' = any(removed))
     and (role <> 'organization_owner' or removed = '{}');
$$;
-- Die Check-Constraints werden mit den Rechten des Einfuegenden ausgewertet.
grant execute on function authz.valid_adjustments(text, text[], text[]) to authenticated, service_role;
grant execute on function authz.role_permissions(text) to authenticated, service_role;

alter table public.organization_memberships
  add column added_permissions text[] not null default '{}',
  add column removed_permissions text[] not null default '{}',
  add constraint organization_memberships_adjustments check (authz.valid_adjustments(role::text, added_permissions, removed_permissions));
-- Das Einfuegerecht galt fuer die ganze Tabelle; damit haette sich jemand Zusatzrechte mitgeben koennen.
revoke insert on public.organization_memberships from authenticated;
grant insert (id, organization_id, user_id, role, expires_at, created_at, updated_at) on public.organization_memberships to authenticated;

alter table public.department_memberships
  add column added_permissions text[] not null default '{}',
  add column removed_permissions text[] not null default '{}',
  add constraint department_memberships_adjustments check (authz.valid_adjustments(role::text, added_permissions, removed_permissions));
-- Das Einfuegerecht galt fuer die ganze Tabelle; damit haette sich jemand Zusatzrechte mitgeben koennen.
revoke insert on public.department_memberships from authenticated;
grant insert (id, organization_id, department_id, user_id, role, expires_at, created_at, updated_at) on public.department_memberships to authenticated;

alter table public.team_memberships
  add column added_permissions text[] not null default '{}',
  add column removed_permissions text[] not null default '{}',
  add constraint team_memberships_adjustments check (authz.valid_adjustments(role::text, added_permissions, removed_permissions));
-- Das Einfuegerecht galt fuer die ganze Tabelle; damit haette sich jemand Zusatzrechte mitgeben koennen.
revoke insert on public.team_memberships from authenticated;
grant insert (id, organization_id, department_id, team_id, user_id, role, expires_at, created_at, updated_at) on public.team_memberships to authenticated;

alter table public.invitations
  add column added_permissions text[] not null default '{}'
  check (authz.valid_adjustments(role, added_permissions, '{}'));

-- Bestand: Trainer behalten die Admin-Rolle, ebenso offene Trainer-Einladungen. Neue bekommen sie nicht.
update public.team_memberships set added_permissions = array['member.invite','member.remove']
 where role = 'team_manager';
update public.invitations set added_permissions = array['member.invite','member.remove']
 where role = 'team_manager' and team_id is not null and accepted_at is null and revoked_at is null;

CREATE OR REPLACE FUNCTION authz.has_organization_permission(target_organization_id uuid, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.organization_memberships membership
    where membership.organization_id = target_organization_id
      and membership.user_id = auth.uid()
      and (membership.expires_at is null or membership.expires_at > now())
      and permission = any(authz.membership_permissions(membership.role::text, membership.added_permissions, membership.removed_permissions))
  );
$function$;

CREATE OR REPLACE FUNCTION authz.has_department_permission(target_department_id uuid, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.department_memberships membership
    where membership.department_id = target_department_id
      and membership.user_id = auth.uid()
      and (membership.expires_at is null or membership.expires_at > now())
      and permission = any(authz.membership_permissions(membership.role::text, membership.added_permissions, membership.removed_permissions))
  ) or exists (
    select 1 from public.departments department
    where department.id = target_department_id
      and authz.has_organization_permission(department.organization_id, permission)
  );
$function$;

CREATE OR REPLACE FUNCTION authz.has_team_permission(target_team_id uuid, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.team_memberships membership
    where membership.team_id = target_team_id
      and membership.user_id = auth.uid()
      and (membership.expires_at is null or membership.expires_at > now())
      and permission = any(authz.membership_permissions(membership.role::text, membership.added_permissions, membership.removed_permissions))
  ) or exists (
    select 1 from public.teams team
    where team.id = target_team_id
      and authz.has_department_permission(team.department_id, permission)
  );
$function$;

create or replace function authz.has_scope_permission(
  target_organization_id uuid, target_department_id uuid, target_team_id uuid, permission text
) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when target_team_id is not null then authz.has_team_permission(target_team_id, permission)
    when target_department_id is not null then authz.has_department_permission(target_department_id, permission)
    else authz.has_organization_permission(target_organization_id, permission)
  end;
$$;
revoke all on function authz.has_scope_permission(uuid, uuid, uuid, text) from public;

-- Vergeben: nur, was man selbst hat. Raenge entfallen.
create or replace function authz.can_assign_role(
  target_organization_id uuid, target_department_id uuid, target_team_id uuid, role text
) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select role <> 'organization_owner'
    and not exists (
      select 1 from unnest(authz.role_permissions(role)) as granted(permission)
       where not authz.has_scope_permission(target_organization_id, target_department_id, target_team_id, granted.permission)
    );
$$;

-- Entziehen: gegen die wirksamen Rechte der betroffenen Mitgliedschaft. billing.manage zaehlt nicht,
-- damit die Vereinsverwaltung die Abrechnungsrolle entfernen kann -- ausser beim Inhaber.
create or replace function authz.can_remove_role(
  target_organization_id uuid, target_department_id uuid, target_team_id uuid,
  role text, added text[], removed text[]
) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (
    select 1 from unnest(authz.membership_permissions(role, added, removed)) as held(permission)
     where (held.permission <> 'billing.manage' or role = 'organization_owner')
       and not authz.has_scope_permission(target_organization_id, target_department_id, target_team_id, held.permission)
  );
$$;
revoke all on function authz.can_remove_role(uuid, uuid, uuid, text, text[], text[]) from public;
grant execute on function authz.can_remove_role(uuid, uuid, uuid, text, text[], text[]) to authenticated, service_role;

alter policy organization_memberships_delete on public.organization_memberships using (
  authz.has_organization_permission(organization_id, 'member.remove')
  and authz.can_remove_role(organization_id, null, null, role::text, added_permissions, removed_permissions));
alter policy department_memberships_delete on public.department_memberships using (
  authz.has_department_permission(department_id, 'member.remove')
  and authz.can_remove_role(organization_id, department_id, null, role::text, added_permissions, removed_permissions));
alter policy team_memberships_delete on public.team_memberships using (
  authz.has_team_permission(team_id, 'member.remove')
  and authz.can_remove_role(organization_id, department_id, team_id, role::text, added_permissions, removed_permissions));

CREATE OR REPLACE FUNCTION public.change_membership_role(target_scope text, target_membership_id uuid, target_role text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  member_added text[];
  member_removed text[];
  member_organization_id uuid;
  member_department_id uuid;
  member_team_id uuid;
  member_user_id uuid;
  member_current_role text;
  member_expires_at timestamptz;
  new_membership_id uuid;
  new_expires_at timestamptz;
begin
  if target_scope = 'organization' then
    select organization_id, user_id, role::text, expires_at, added_permissions, removed_permissions into member_organization_id, member_user_id, member_current_role, member_expires_at, member_added, member_removed
      from public.organization_memberships where id = target_membership_id for update;
  elsif target_scope = 'department' then
    select organization_id, department_id, user_id, role::text, expires_at, added_permissions, removed_permissions into member_organization_id, member_department_id, member_user_id, member_current_role, member_expires_at, member_added, member_removed
      from public.department_memberships where id = target_membership_id for update;
  elsif target_scope = 'team' then
    select organization_id, department_id, team_id, user_id, role::text, expires_at, added_permissions, removed_permissions into member_organization_id, member_department_id, member_team_id, member_user_id, member_current_role, member_expires_at, member_added, member_removed
      from public.team_memberships where id = target_membership_id for update;
  else
    raise exception 'invalid_scope';
  end if;

  if not found then
    raise exception 'not_found';
  end if;

  if target_scope = 'organization' then
    if not authz.has_organization_permission(member_organization_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  elsif target_scope = 'department' then
    if not authz.has_department_permission(member_department_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  else
    if not authz.has_team_permission(member_team_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  end if;
  if not authz.can_remove_role(member_organization_id, member_department_id, member_team_id, member_current_role, member_added, member_removed) then
    raise exception 'insufficient_permission';
  end if;
  if not authz.can_assign_role(member_organization_id, member_department_id, member_team_id, target_role) then
    raise exception 'insufficient_permission';
  end if;

  if target_scope = 'organization' then
    delete from public.organization_memberships where id = target_membership_id;
    insert into public.organization_memberships (organization_id, user_id, role, expires_at)
      values (member_organization_id, member_user_id, target_role::public.organization_role, member_expires_at)
      returning id, expires_at into new_membership_id, new_expires_at;
  elsif target_scope = 'department' then
    delete from public.department_memberships where id = target_membership_id;
    insert into public.department_memberships (organization_id, department_id, user_id, role, expires_at)
      values (member_organization_id, member_department_id, member_user_id, target_role::public.department_role, member_expires_at)
      returning id, expires_at into new_membership_id, new_expires_at;
  else
    delete from public.team_memberships where id = target_membership_id;
    insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, expires_at)
      values (member_organization_id, member_department_id, member_team_id, member_user_id, target_role::public.team_role, member_expires_at)
      returning id, expires_at into new_membership_id, new_expires_at;
  end if;

  return jsonb_build_object(
    'membershipId', new_membership_id,
    'userId', member_user_id,
    'role', target_role,
    'expiresAt', new_expires_at,
    'fromRole', member_current_role
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_membership_expiry(target_scope text, target_membership_id uuid, target_expires_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  member_added text[];
  member_removed text[];
  member_organization_id uuid;
  member_department_id uuid;
  member_team_id uuid;
  member_role text;
begin
  if target_scope = 'organization' then
    select organization_id, role::text, added_permissions, removed_permissions into member_organization_id, member_role, member_added, member_removed
      from public.organization_memberships where id = target_membership_id for update;
  elsif target_scope = 'department' then
    select organization_id, department_id, role::text, added_permissions, removed_permissions into member_organization_id, member_department_id, member_role, member_added, member_removed
      from public.department_memberships where id = target_membership_id for update;
  elsif target_scope = 'team' then
    select organization_id, department_id, team_id, role::text, added_permissions, removed_permissions into member_organization_id, member_department_id, member_team_id, member_role, member_added, member_removed
      from public.team_memberships where id = target_membership_id for update;
  else
    raise exception 'invalid_scope';
  end if;
  if not found then
    raise exception 'not_found';
  end if;

  if target_scope = 'organization' then
    if not authz.has_organization_permission(member_organization_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  elsif target_scope = 'department' then
    if not authz.has_department_permission(member_department_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  else
    if not authz.has_team_permission(member_team_id, 'member.invite') then raise exception 'insufficient_permission'; end if;
  end if;
  if not authz.can_remove_role(member_organization_id, member_department_id, member_team_id, member_role, member_added, member_removed) then
    raise exception 'insufficient_permission';
  end if;

  -- prevent_last_owner_removal() greift nur bei einem echten DELETE -- eine Befristung entfernt
  -- die Zeile nie, sie laesst sie nur irgendwann als abgelaufen gelten (dieselbe Semantik wie
  -- expires_at is null or expires_at > now() ueberall sonst). Ohne diese Pruefung koennte ein
  -- organization_owner sich selbst befristen und den Verein dadurch eigentuemerlos zuruecklassen,
  -- ohne dass der DELETE-Trigger je greift (beim Review gefunden).
  if target_scope = 'organization' and member_role = 'organization_owner' and target_expires_at is not null then
    if not exists (
      select 1 from public.organization_memberships
      where organization_id = member_organization_id
        and role = 'organization_owner'
        and id <> target_membership_id
        and expires_at is null
    ) then
      raise exception 'the last organization_owner cannot be removed';
    end if;
  end if;

  if target_scope = 'organization' then
    update public.organization_memberships set expires_at = target_expires_at where id = target_membership_id;
  elsif target_scope = 'department' then
    update public.department_memberships set expires_at = target_expires_at where id = target_membership_id;
  else
    update public.team_memberships set expires_at = target_expires_at where id = target_membership_id;
  end if;

  return jsonb_build_object('membershipId', target_membership_id, 'expiresAt', target_expires_at);
end;
$function$;

drop function authz.can_remove_role(uuid, uuid, uuid, text);
drop function authz.actor_max_role_rank(uuid, uuid, uuid);
drop function authz.role_rank(text);

-- Einladungen: member.invite, oder player.invite fuer Spieler der eigenen Mannschaft.
create or replace function authz.can_manage_invitation(
  target_organization_id uuid, target_department_id uuid, target_team_id uuid, role text
) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select authz.has_scope_permission(target_organization_id, target_department_id, target_team_id, 'member.invite')
    or (target_team_id is not null and role = 'player' and authz.has_team_permission(target_team_id, 'player.invite'));
$$;
revoke all on function authz.can_manage_invitation(uuid, uuid, uuid, text) from public;
grant execute on function authz.can_manage_invitation(uuid, uuid, uuid, text) to authenticated, service_role;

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
$function$;

CREATE OR REPLACE FUNCTION public.resend_invitation(target_invitation_id uuid, target_token_hash text)
 RETURNS invitations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  invitation record;
  result public.invitations;
begin
  select * into invitation from public.invitations where id = target_invitation_id for update;
  if not found or invitation.accepted_at is not null or invitation.revoked_at is not null then
    raise exception 'not_found';
  end if;

  if not authz.can_manage_invitation(invitation.organization_id, invitation.department_id, invitation.team_id, invitation.role) then
    raise exception 'insufficient_permission';
  end if;

  perform authz.register_invitation_send(invitation.organization_id, invitation.department_id, invitation.team_id, invitation.email);

  update public.invitations
    set token_hash = target_token_hash,
        expires_at = now() + interval '14 days',
        last_sent_at = now(),
        send_count = least(send_count + 1, 10)
    where id = target_invitation_id
    returning * into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.accept_invitation(raw_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  invitation record;
  actor_email text;
  actor_profile_id uuid;
begin
  actor_profile_id := auth.uid();
  if actor_profile_id is null then
    raise exception 'accept_invitation requires an authenticated user';
  end if;

  select * into invitation from public.invitations
    where token_hash = encode(extensions.digest(raw_token, 'sha256'), 'hex')
    for update;

  if not found
    or invitation.accepted_at is not null
    or invitation.revoked_at is not null
    or invitation.expires_at < now()
  then
    raise exception 'invitation_not_found_or_expired';
  end if;

  select email into actor_email from auth.users where id = actor_profile_id;
  if actor_email is null or lower(actor_email) <> lower(invitation.email) then
    raise exception 'invitation_email_mismatch';
  end if;

  if invitation.team_id is not null then
    insert into public.team_memberships (organization_id, department_id, team_id, user_id, role, added_permissions)
      values (invitation.organization_id, invitation.department_id, invitation.team_id, actor_profile_id, invitation.role::public.team_role, invitation.added_permissions)
      on conflict (team_id, user_id, role) do nothing;
  elsif invitation.department_id is not null then
    insert into public.department_memberships (organization_id, department_id, user_id, role)
      values (invitation.organization_id, invitation.department_id, actor_profile_id, invitation.role::public.department_role)
      on conflict (department_id, user_id, role) do nothing;
  else
    insert into public.organization_memberships (organization_id, user_id, role)
      values (invitation.organization_id, actor_profile_id, invitation.role::public.organization_role)
      on conflict (organization_id, user_id, role) do nothing;
  end if;

  -- Paket 052: Konto mit der Kader-Person verknuepfen, ohne eine bestehende Verknuepfung zu
  -- ueberschreiben.
  if invitation.directory_person_id is not null then
    update public.directory_people set profile_id = actor_profile_id
     where organization_id = invitation.organization_id and id = invitation.directory_person_id and profile_id is null;
  end if;

  update public.invitations set accepted_at = now() where id = invitation.id;

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id)
    values (invitation.organization_id, actor_profile_id, 'invitation.accepted', 'invitations', invitation.id, gen_random_uuid());

  return jsonb_build_object(
    'organizationId', invitation.organization_id,
    'departmentId', invitation.department_id,
    'teamId', invitation.team_id,
    'role', invitation.role
  );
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
                  and (authz.has_team_permission(membership.team_id, 'member.invite')
                       or (membership.role = 'player' and authz.has_team_permission(membership.team_id, 'player.invite'))))
     );
  if account_id is null then raise exception 'account_not_found'; end if;

  update public.directory_people set profile_id = account_id where id = person.id;
  return account_id;
end;
$function$;

alter policy invitations_select_admin on public.invitations
  using (authz.can_manage_invitation(organization_id, department_id, team_id, role));
alter policy invitations_update on public.invitations
  using (authz.can_manage_invitation(organization_id, department_id, team_id, role))
  with check (authz.can_manage_invitation(organization_id, department_id, team_id, role)
    and authz.can_assign_role(organization_id, department_id, team_id, role));
alter policy team_memberships_select on public.team_memberships
  using (
    user_id = auth.uid()
    or authz.has_department_permission(department_id, 'department.manage')
    or authz.has_team_permission(team_id, 'member.invite')
    or authz.has_team_permission(team_id, 'player.invite')
  );

-- Angepasste Zuteilungen erscheinen als Objekt, unveraenderte weiter als Rollenname.
create or replace function authz.grant_json(role text, added text[], removed text[]) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select case when added = '{}' and removed = '{}' then to_jsonb(role)
    else jsonb_build_object('role', role, 'added', added, 'removed', removed) end;
$$;
revoke all on function authz.grant_json(text, text[], text[]) from public;

CREATE OR REPLACE FUNCTION authz.membership_scopes()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(org_scope order by org_scope->>'organizationName'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'organizationId', organization.id,
      'organizationName', organization.name,
      'organizationTimezone', organization.timezone,
      'organizationRoles', (
        select coalesce(jsonb_agg(authz.grant_json(org_membership.role::text, org_membership.added_permissions, org_membership.removed_permissions) order by org_membership.role), '[]'::jsonb)
        from public.organization_memberships org_membership
        where org_membership.organization_id = organization.id
          and org_membership.user_id = auth.uid()
          and (org_membership.expires_at is null or org_membership.expires_at > now())
      ),
      'departments', (
        select coalesce(jsonb_agg(department_scope order by department_scope->>'name'), '[]'::jsonb)
        from (
          select jsonb_build_object(
            'id', department.id,
            'name', department.name,
            'roles', (
              select coalesce(jsonb_agg(authz.grant_json(department_membership.role::text, department_membership.added_permissions, department_membership.removed_permissions) order by department_membership.role), '[]'::jsonb)
              from public.department_memberships department_membership
              where department_membership.department_id = department.id
                and department_membership.user_id = auth.uid()
                and (department_membership.expires_at is null or department_membership.expires_at > now())
            ),
            'teams', (
              select coalesce(jsonb_agg(team_scope order by team_scope->>'name'), '[]'::jsonb)
              from (
                select jsonb_build_object(
                  'id', team.id,
                  'name', team.name,
                  'roles', (
                    select coalesce(jsonb_agg(authz.grant_json(team_membership.role::text, team_membership.added_permissions, team_membership.removed_permissions) order by team_membership.role), '[]'::jsonb)
                    from public.team_memberships team_membership
                    where team_membership.team_id = team.id
                      and team_membership.user_id = auth.uid()
                      and (team_membership.expires_at is null or team_membership.expires_at > now())
                  )
                ) as team_scope
                from public.teams team
                where team.department_id = department.id
                  and (authz.is_department_member(department.id) or authz.has_team_membership(team.id))
              ) team_rows
            )
          ) as department_scope
          from public.departments department
          where department.organization_id = organization.id
            and (
              authz.is_department_member(department.id)
              or exists (
                select 1 from public.teams team
                where team.department_id = department.id and authz.has_team_membership(team.id)
              )
            )
        ) department_rows
      )
    ) as org_scope
    from public.organizations organization
    where authz.is_organization_member(organization.id)
      or exists (
        select 1 from public.departments department
        where department.organization_id = organization.id
          and (
            authz.is_department_member(department.id)
            or exists (
              select 1 from public.teams team
              where team.department_id = department.id and authz.has_team_membership(team.id)
            )
          )
      )
  ) org_rows;
$function$;

CREATE OR REPLACE FUNCTION authz.resolve_review_route(target_post_version_id uuid)
 RETURNS TABLE(sort_order integer, scope policy_scope, scope_department_id uuid, scope_team_id uuid, label text, mode review_mode, minimum_approvals integer, is_minor_stage boolean, reviewer_user_ids uuid[], deadline_hours integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v record;
  org_row public.policy_settings;
  dept_row public.policy_settings;
  team_row public.policy_settings;
  allow_review_exemptions boolean;
  contains_minors boolean;
  author_is_minor boolean;
  org_trust_req text;
  dept_trust_req text;
  team_trust_req text;
  not_expired constant text := '(expires_at is null or expires_at > now())';
begin
  select version.id as version_id, version.created_by_user_id, version.safety_flags,
         post.id as post_id, post.organization_id, post.department_id, post.team_id
    into v
  from public.post_versions version
  join public.posts post on post.id = version.post_id and post.organization_id = version.organization_id
  where version.id = target_post_version_id;
  if not found then
    raise exception 'not_found';
  end if;

  contains_minors := 'minor' = any(coalesce(v.safety_flags, '{}'::text[]));

  -- Verfasserin/Verfasser laut Vereinsverzeichnis minderjaehrig? Kein Zusammenhang mit
  -- contains_minors (das betrifft abgebildete Personen im Medium, nicht die Verfasserin/den
  -- Verfasser der Version).
  author_is_minor := authz.has_minor_author(v.version_id);

  -- "scope" ist unqualifiziert mehrdeutig: RETURNS TABLE(..., scope, ...) legt eine gleichnamige
  -- PL/pgSQL-Variable an, die die Spalte policy_settings.scope/member_review_trust.scope sonst
  -- verdeckt -- deshalb ab hier immer tabellenqualifiziert.
  select * into org_row from public.policy_settings
    where organization_id = v.organization_id and policy_settings.scope = 'organization';
  select * into dept_row from public.policy_settings
    where organization_id = v.organization_id and policy_settings.scope = 'department' and department_id = v.department_id;
  if v.team_id is not null then
    select * into team_row from public.policy_settings
      where organization_id = v.organization_id and policy_settings.scope = 'team' and team_id = v.team_id;
  end if;

  allow_review_exemptions := coalesce(org_row.allow_review_exemptions, true);

  -- Vertrauenseinstellungen des AUTORS (nicht des Aufrufers) je Ebene -- abgelaufene Befreiungen
  -- zaehlen nicht mehr (dieselbe Ablauflogik wie bei Mitgliedschaften), hoechstens eine Zeile je
  -- Ebene durch member_review_trust_unique.
  select review_requirement into org_trust_req from public.member_review_trust
    where organization_id = v.organization_id and user_id = v.created_by_user_id and member_review_trust.scope = 'organization'
      and (expires_at is null or expires_at > now());
  select review_requirement into dept_trust_req from public.member_review_trust
    where organization_id = v.organization_id and user_id = v.created_by_user_id and member_review_trust.scope = 'department'
      and department_id = v.department_id and (expires_at is null or expires_at > now());
  if v.team_id is not null then
    select review_requirement into team_trust_req from public.member_review_trust
      where organization_id = v.organization_id and user_id = v.created_by_user_id and member_review_trust.scope = 'team'
        and team_id = v.team_id and (expires_at is null or expires_at > now());
  end if;
  org_trust_req := coalesce(org_trust_req, 'inherit');
  dept_trust_req := coalesce(dept_trust_req, 'inherit');
  team_trust_req := coalesce(team_trust_req, 'inherit');

  return query
  with reviewers as (
    -- 'named': policy_reviewers je aufgeloester Zeile. kind='user' wird UNGEPRUEFT uebernommen
    -- (auch wenn die Person inzwischen ausgetreten ist) -- exakt wie resolveReviewers()
    -- (packages/domain): die nachgelagerte authz.assert_valid_stage_list prueft Mitgliedschaft und
    -- lehnt sonst mit invalid_reviewer_snapshot ab, statt hier still eine leere Stufe zu erzeugen.
    select org_row.id as policy_settings_id, array_agg(distinct uid) filter (where uid is not null) as user_ids
    from (
      select reviewer.user_id as uid from public.policy_reviewers reviewer
        where reviewer.policy_settings_id = org_row.id and reviewer.kind = 'user'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.organization_memberships membership
          on membership.organization_id = v.organization_id and membership.role = reviewer.role::public.organization_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = org_row.id and reviewer.kind = 'organization_role'
    ) reviewer_ids
    where org_row.id is not null
    union all
    select dept_row.id, array_agg(distinct uid) filter (where uid is not null)
    from (
      select reviewer.user_id from public.policy_reviewers reviewer
        where reviewer.policy_settings_id = dept_row.id and reviewer.kind = 'user'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.organization_memberships membership
          on membership.organization_id = v.organization_id and membership.role = reviewer.role::public.organization_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = dept_row.id and reviewer.kind = 'organization_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.department_memberships membership
          on membership.department_id = reviewer.target_department_id and membership.role = reviewer.role::public.department_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = dept_row.id and reviewer.kind = 'department_role'
    ) uid(uid)
    where dept_row.id is not null
    union all
    select team_row.id, array_agg(distinct uid) filter (where uid is not null)
    from (
      select reviewer.user_id from public.policy_reviewers reviewer
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'user'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.organization_memberships membership
          on membership.organization_id = v.organization_id and membership.role = reviewer.role::public.organization_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'organization_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.department_memberships membership
          on membership.department_id = reviewer.target_department_id and membership.role = reviewer.role::public.department_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'department_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.team_memberships membership
          on membership.team_id = reviewer.target_team_id and membership.role = reviewer.role::public.team_role
          and (membership.expires_at is null or membership.expires_at > now())
          and not ('post.approve' = any(membership.removed_permissions))
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'team_role'
    ) uid(uid)
    where team_row.id is not null
  ),
  approvers as (
    -- 'any_with_permission': jede Person, die JETZT post.approve im Scope oder einer aeusseren Ebene
    -- haelt, einschliesslich einzelner Zusaetze und Abzuege.
    select array_agg(distinct user_id) as user_ids from (
      select user_id from public.organization_memberships
        where organization_id = v.organization_id
          and 'post.approve' = any(authz.membership_permissions(role::text, added_permissions, removed_permissions))
          and (expires_at is null or expires_at > now())
      union all
      select user_id from public.department_memberships
        where department_id = v.department_id
          and 'post.approve' = any(authz.membership_permissions(role::text, added_permissions, removed_permissions))
          and (expires_at is null or expires_at > now())
    ) org_and_dept
  ),
  team_approvers as (
    select array_agg(distinct user_id) as user_ids from (
      select unnest(coalesce((select user_ids from approvers), '{}'::uuid[])) as user_id
      union all
      select user_id from public.team_memberships
        where team_id = v.team_id
          and 'post.approve' = any(authz.membership_permissions(role::text, added_permissions, removed_permissions))
          and (expires_at is null or expires_at > now())
    ) with_team
  ),
  org_approvers as (
    select array_agg(distinct user_id) as user_ids from public.organization_memberships
      where organization_id = v.organization_id
        and 'post.approve' = any(authz.membership_permissions(role::text, added_permissions, removed_permissions))
        and (expires_at is null or expires_at > now())
  ),
  adult_org_approvers as (
    -- Wie org_approvers, aber ohne Personen, die laut Vereinsverzeichnis selbst minderjaehrig sind
    -- -- "mindestens ein Erwachsener muss freigeben" waere sonst durch eine minderjaehrige Person mit
    -- Vereinsrolle unterlaufbar (das Rollenmodell schliesst das organisatorisch nicht aus). Filtert
    -- die bereits von org_approvers ermittelte Menge, statt organization_memberships ein zweites Mal
    -- mit derselben Rollen-/Ablaufbedingung abzufragen -- eine kuenftige Aenderung der Rollenliste
    -- muss so nur an einer Stelle gepflegt werden.
    select array_agg(distinct uid) as user_ids
    from unnest(coalesce((select user_ids from org_approvers), '{}'::uuid[])) uid
    where not authz.is_profile_minor(v.organization_id, uid)
  ),
  candidates as (
    select
      0 as sort_order, 'team'::public.policy_scope as scope, v.department_id as scope_department_id, v.team_id as scope_team_id,
      coalesce(team_row.review_stage_label, 'Team') as label,
      coalesce(team_row.review_mode, 'any_with_permission')::public.review_mode as mode,
      coalesce(team_row.review_minimum_approvals, 1) as minimum_approvals,
      false as is_minor_stage,
      coalesce(
        case when team_row.review_mode = 'named'
          then (select user_ids from reviewers where policy_settings_id = team_row.id)
          else (select user_ids from team_approvers)
        end, '{}'::uuid[]
      ) as reviewer_user_ids,
      team_row.review_deadline_hours as deadline_hours
    where v.team_id is not null and team_row.review_required is true
      and (
        team_trust_req = 'always'
        or not (allow_review_exemptions and (team_trust_req = 'waived' or dept_trust_req = 'waived' or org_trust_req = 'waived'))
      )
    union all
    select
      10, 'department', v.department_id, null,
      coalesce(dept_row.review_stage_label, 'Abteilung'),
      coalesce(dept_row.review_mode, 'any_with_permission')::public.review_mode,
      coalesce(dept_row.review_minimum_approvals, 1),
      false,
      coalesce(
        case when dept_row.review_mode = 'named'
          then (select user_ids from reviewers where policy_settings_id = dept_row.id)
          else (select user_ids from approvers)
        end, '{}'::uuid[]
      ),
      dept_row.review_deadline_hours
    where dept_row.review_required is true
      and (
        dept_trust_req = 'always'
        or not (allow_review_exemptions and (dept_trust_req = 'waived' or org_trust_req = 'waived'))
      )
    union all
    select
      15, 'organization', null, null,
      'Minderjährigenschutz', 'any_with_permission'::public.review_mode, 1, true,
      coalesce((select user_ids from org_approvers), '{}'::uuid[]),
      null
    where contains_minors
    union all
    select
      16, 'organization', null, null,
      'Minderjährige:r Verfasser:in', 'any_with_permission'::public.review_mode, 1, true,
      coalesce((select user_ids from adult_org_approvers), '{}'::uuid[]),
      null
    where author_is_minor
    union all
    select
      20, 'organization', null, null,
      coalesce(org_row.review_stage_label, 'Verein'),
      coalesce(org_row.review_mode, 'any_with_permission')::public.review_mode,
      coalesce(org_row.review_minimum_approvals, 1),
      false,
      coalesce(
        case when org_row.review_mode = 'named'
          then (select user_ids from reviewers where policy_settings_id = org_row.id)
          else (select user_ids from org_approvers)
        end, '{}'::uuid[]
      ),
      org_row.review_deadline_hours
    where org_row.review_required is true
      and (org_trust_req = 'always' or not (allow_review_exemptions and org_trust_req = 'waived'))
  )
  select c.sort_order, c.scope, c.scope_department_id, c.scope_team_id, c.label, c.mode,
         c.minimum_approvals, c.is_minor_stage, c.reviewer_user_ids, c.deadline_hours
  from candidates c
  order by c.sort_order;
end;
$function$;

create or replace function public.set_membership_permissions(
  target_scope text, target_membership_id uuid,
  new_added text[], new_removed text[], expected_added text[], expected_removed text[]
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  member record;
begin
  if target_scope = 'organization' then
    select organization_id, null::uuid as department_id, null::uuid as team_id, user_id, role::text as role,
           added_permissions, removed_permissions into member
      from public.organization_memberships where id = target_membership_id for update;
  elsif target_scope = 'department' then
    select organization_id, department_id, null::uuid as team_id, user_id, role::text as role,
           added_permissions, removed_permissions into member
      from public.department_memberships where id = target_membership_id for update;
  elsif target_scope = 'team' then
    select organization_id, department_id, team_id, user_id, role::text as role,
           added_permissions, removed_permissions into member
      from public.team_memberships where id = target_membership_id for update;
  else
    raise exception 'invalid_scope';
  end if;
  if not found then raise exception 'not_found'; end if;

  if not authz.has_scope_permission(member.organization_id, member.department_id, member.team_id, 'member.invite') then
    raise exception 'insufficient_permission';
  end if;
  -- Vorher und nachher darf die Zuteilung nichts enthalten, was der Handelnde nicht selbst hat.
  if not authz.can_remove_role(member.organization_id, member.department_id, member.team_id, member.role,
           member.added_permissions, member.removed_permissions)
     or not authz.can_remove_role(member.organization_id, member.department_id, member.team_id, member.role,
           new_added, new_removed) then
    raise exception 'insufficient_permission';
  end if;
  if not authz.valid_adjustments(member.role, new_added, new_removed) then
    raise exception 'invalid_adjustment';
  end if;
  if not coalesce(member.added_permissions <@ expected_added and expected_added <@ member.added_permissions
      and member.removed_permissions <@ expected_removed and expected_removed <@ member.removed_permissions, false) then
    raise exception 'conflict';
  end if;

  if target_scope = 'organization' then
    update public.organization_memberships set added_permissions = new_added, removed_permissions = new_removed where id = target_membership_id;
  elsif target_scope = 'department' then
    update public.department_memberships set added_permissions = new_added, removed_permissions = new_removed where id = target_membership_id;
  else
    update public.team_memberships set added_permissions = new_added, removed_permissions = new_removed where id = target_membership_id;
  end if;

  return jsonb_build_object(
    'membershipId', target_membership_id, 'organizationId', member.organization_id, 'userId', member.user_id,
    'added', new_added, 'removed', new_removed,
    'previousAdded', member.added_permissions, 'previousRemoved', member.removed_permissions);
end;
$$;
revoke all on function public.set_membership_permissions(text, uuid, text[], text[], text[], text[]) from public;
grant execute on function public.set_membership_permissions(text, uuid, text[], text[], text[], text[]) to authenticated;

-- Laeuft vor jeder Einladung; ein Trainer sieht die Mitglieder seiner Mannschaft ohnehin.
CREATE OR REPLACE FUNCTION public.email_has_membership(target_organization_id uuid, target_department_id uuid, target_team_id uuid, target_email text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  target_user_id uuid;
  caller_authorized boolean;
begin
  if target_team_id is not null then
    caller_authorized := authz.has_team_permission(target_team_id, 'member.invite')
      or authz.has_team_permission(target_team_id, 'player.invite');
  elsif target_department_id is not null then
    caller_authorized := authz.has_department_permission(target_department_id, 'member.invite');
  else
    caller_authorized := authz.has_organization_permission(target_organization_id, 'member.invite');
  end if;
  if not caller_authorized then
    raise exception 'insufficient_permission';
  end if;

  select id into target_user_id from auth.users where lower(email) = lower(target_email);
  if target_user_id is null then return false; end if;
  if target_team_id is not null then
    return exists (select 1 from public.team_memberships where team_id = target_team_id and user_id = target_user_id);
  elsif target_department_id is not null then
    return exists (select 1 from public.department_memberships where department_id = target_department_id and user_id = target_user_id);
  else
    return exists (select 1 from public.organization_memberships where organization_id = target_organization_id and user_id = target_user_id);
  end if;
end;
$function$;

commit;
