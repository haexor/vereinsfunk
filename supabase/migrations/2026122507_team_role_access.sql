begin;

-- Wer ausschliesslich eine Mannschaftsrolle hat, besitzt post.submit bzw. member.invite/member.remove
-- (authz.has_team_permission), scheiterte aber an Pruefungen, die nur Abteilung und Verein kannten:
--   * team_memberships_select zeigte einer Mannschaftsleitung nur die eigene Zeile. Mitglieder der
--     Mannschaft liessen sich deshalb weder auflisten noch aendern oder entfernen, und das erlaubte
--     Hinzufuegen brach ab: INSERT ... RETURNING verlangt, dass die neue Zeile auch sichtbar ist.
--   * teams_select_member zeigte die Zeile der eigenen Mannschaft nicht. Dadurch fehlte sie in den
--     Listen der Richtlinien und Pruefregeln und in den Fakten eines Spiels. Sichtbar wird nur die
--     eigene Mannschaft, weder die Abteilung noch andere Mannschaften.
--   * request_approval pruefte post.submit nie auf der Mannschaft des Posts. Rumpf unveraendert aus
--     2026101910, ergaenzt um diese Pruefung.
alter policy team_memberships_select on public.team_memberships
  using (
    user_id = auth.uid()
    or authz.has_department_permission(department_id, 'department.manage')
    or authz.has_team_permission(team_id, 'member.invite')
  );
alter policy teams_select_member on public.teams
  using (authz.is_department_member(department_id) or authz.has_team_membership(id));

create or replace function public.request_approval(
  target_post_version_id uuid
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  version record;
  post record;
  existing_request record;
  new_request_id uuid;
  stage jsonb;
  stages jsonb := '[]'::jsonb;
  route_row record;
  position_counter integer := 0;
  new_stage_id uuid;
  first_stage_id uuid;
  total_minimum_approvals integer := 0;
  any_minor_stage boolean := false;
  effective_self_approval_allowed boolean;
  effective_allow_same_reviewer boolean;
  any_review_required boolean;
  contains_minors boolean;
  author_is_minor boolean;
begin
  select * into version from public.post_versions where id = target_post_version_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into post from public.posts where id = version.post_id and organization_id = version.organization_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (
    authz.has_department_permission(post.department_id, 'post.submit')
    or (post.team_id is not null and authz.has_team_permission(post.team_id, 'post.submit'))
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.submit'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  -- Die Route wird aus Merkmalen DIESER Version abgeleitet, die Freigabe gilt aber fuer den Post --
  -- eine alte Version darf deshalb keine Freigabe fuer die aktuelle erzeugen (Kopfkommentar).
  if version.id is distinct from post.current_version_id then
    raise exception 'version_not_current';
  end if;

  if post.status = 'awaiting_approval' then
    select id into existing_request
    from public.approval_requests
    where organization_id = post.organization_id and post_version_id = version.id
    order by created_at desc, id desc
    limit 1;
    if found then
      return jsonb_build_object(
        'postId', post.id,
        'approvalRequestId', existing_request.id,
        'status', 'awaiting_approval',
        'alreadyRequested', true
      );
    end if;
  end if;

  if post.status not in ('draft_ready', 'rendering', 'changes_requested') then
    raise exception 'invalid_status';
  end if;

  select
    coalesce(bool_and(coalesce(self_approval_allowed, true)), true),
    coalesce(bool_and(coalesce(allow_same_reviewer_across_stages, true)), true),
    coalesce(bool_or(coalesce(review_required, false)), false)
  into effective_self_approval_allowed, effective_allow_same_reviewer, any_review_required
  from public.policy_settings
  where organization_id = post.organization_id
    and (
      scope = 'organization'
      or (scope = 'department' and department_id = post.department_id)
      or (scope = 'team' and post.team_id is not null and team_id = post.team_id)
    );

  contains_minors := 'minor' = any(coalesce(version.safety_flags, '{}'));
  author_is_minor := authz.is_profile_minor(post.organization_id, version.created_by_user_id);

  for route_row in select * from authz.resolve_review_route(target_post_version_id) loop
    position_counter := position_counter + 1;
    stage := jsonb_build_object(
      'position', position_counter, 'scope', route_row.scope,
      'scopeDepartmentId', route_row.scope_department_id, 'scopeTeamId', route_row.scope_team_id,
      'label', route_row.label, 'mode', route_row.mode, 'minimumApprovals', route_row.minimum_approvals,
      'isMinorStage', route_row.is_minor_stage,
      'reviewerSnapshot', (select coalesce(jsonb_agg(jsonb_build_object('userId', uid)), '[]'::jsonb) from unnest(route_row.reviewer_user_ids) uid),
      'deadlineHours', route_row.deadline_hours
    );
    stages := stages || jsonb_build_array(stage);
  end loop;

  perform authz.assert_valid_stage_list(
    post.organization_id, version.created_by_user_id, contains_minors, author_is_minor, any_review_required,
    effective_self_approval_allowed, stages
  );

  if jsonb_array_length(stages) = 0 then
    update public.posts set status = 'approved', updated_at = now() where id = post.id;
    return jsonb_build_object('postId', post.id, 'status', 'approved', 'stages', '[]'::jsonb, 'alreadyRequested', false);
  end if;

  insert into public.approval_requests (
    organization_id, post_id, post_version_id, required_approvals, requires_minor_approval,
    self_approval_allowed, allow_same_reviewer_across_stages
  ) values (
    post.organization_id, post.id, version.id, 1, false,
    effective_self_approval_allowed, effective_allow_same_reviewer
  ) returning id into new_request_id;

  for stage in select * from jsonb_array_elements(stages) order by (value->>'position')::integer loop
    total_minimum_approvals := total_minimum_approvals + (stage->>'minimumApprovals')::integer;
    any_minor_stage := any_minor_stage or (stage->>'isMinorStage')::boolean;
    insert into public.approval_stages (
      organization_id, approval_request_id, position, scope, scope_department_id, scope_team_id,
      label, mode, minimum_approvals, is_minor_stage, reviewer_snapshot, status, deadline_hours,
      opened_at, deadline_at
    ) values (
      post.organization_id, new_request_id, (stage->>'position')::integer,
      (stage->>'scope')::public.policy_scope, (stage->>'scopeDepartmentId')::uuid, (stage->>'scopeTeamId')::uuid,
      stage->>'label', (stage->>'mode')::public.review_mode, (stage->>'minimumApprovals')::integer,
      (stage->>'isMinorStage')::boolean, coalesce(stage->'reviewerSnapshot', '[]'::jsonb),
      case when (stage->>'position')::integer = 1 then 'open' else 'pending' end,
      (stage->>'deadlineHours')::integer,
      case when (stage->>'position')::integer = 1 then now() else null end,
      case when (stage->>'position')::integer = 1 and stage->>'deadlineHours' is not null
        then now() + ((stage->>'deadlineHours')::integer || ' hours')::interval else null end
    ) returning id into new_stage_id;
    if (stage->>'position')::integer = 1 then first_stage_id := new_stage_id; end if;
  end loop;

  update public.approval_requests set required_approvals = total_minimum_approvals, requires_minor_approval = any_minor_stage where id = new_request_id;
  update public.posts set status = 'awaiting_approval', updated_at = now() where id = post.id;

  return jsonb_build_object('postId', post.id, 'approvalRequestId', new_request_id, 'status', 'awaiting_approval', 'firstStageId', first_stage_id, 'alreadyRequested', false);
end;
$$;

commit;
