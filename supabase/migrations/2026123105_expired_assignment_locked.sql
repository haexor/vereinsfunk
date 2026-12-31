-- Eine abgelaufene Zuteilung gibt keine Rechte mehr und laesst sich auch nicht mehr anpassen.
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
           added_permissions, removed_permissions, expires_at into member
      from public.organization_memberships where id = target_membership_id for update;
  elsif target_scope = 'department' then
    select organization_id, department_id, null::uuid as team_id, user_id, role::text as role,
           added_permissions, removed_permissions, expires_at into member
      from public.department_memberships where id = target_membership_id for update;
  elsif target_scope = 'team' then
    select organization_id, department_id, team_id, user_id, role::text as role,
           added_permissions, removed_permissions, expires_at into member
      from public.team_memberships where id = target_membership_id for update;
  else
    raise exception 'invalid_scope';
  end if;
  if not found then raise exception 'not_found'; end if;

  if not authz.has_scope_permission(member.organization_id, member.department_id, member.team_id, 'member.invite') then
    raise exception 'insufficient_permission';
  end if;
  if member.expires_at <= now() then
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
