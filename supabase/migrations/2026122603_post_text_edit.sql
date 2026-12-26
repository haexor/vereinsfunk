-- Plan 060, PR 4: Eine Person aendert Titel und Text eines Beitrags. Daraus wird eine neue Fassung
-- (ADR-003), wie beim Uebernehmen eines KI-Vorschlags (accept_text_generation_candidate).
begin;

create or replace function public.change_post_text(
  target_post_id uuid, expected_version_id uuid, new_title text, new_caption text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  post public.posts;
  previous public.post_versions;
  new_version_id uuid;
  approval_is_invalidated boolean;
begin
  -- Erst die Freigaben, dann der Beitrag: dieselbe Reihenfolge wie decide_approval_stage.
  perform 1 from public.approval_requests where post_id = target_post_id order by id for update;
  -- Dieselbe Sperre wie claim_publication_for_execution und die Einplanungs-RPCs.
  select * into post from public.posts where id = target_post_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (
    authz.has_department_permission(post.department_id, 'post.edit')
    or (post.team_id is not null and authz.has_team_permission(post.team_id, 'post.edit'))
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.edit'))
    -- Wer den Beitrag geschrieben oder den Vorschlag dazu erzeugt hat, darf ihn auch ohne post.edit weiter aendern.
    or (
      (
        exists (select 1 from public.post_versions version where version.organization_id = post.organization_id and version.post_id = post.id and version.created_by_user_id = auth.uid())
        or exists (select 1 from public.composition_sessions session where session.organization_id = post.organization_id and session.post_id = post.id and session.created_by = auth.uid())
      )
      and (
        authz.has_department_permission(post.department_id, 'post.create')
        or (post.team_id is not null and authz.has_team_permission(post.team_id, 'post.create'))
        or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.create'))
      )
    )
  ) then
    raise exception 'insufficient_permission';
  end if;
  if post.current_version_id is null or expected_version_id is distinct from post.current_version_id then
    raise exception 'version_not_current';
  end if;
  -- Dieselben Grenzen wie ChangePostTextRequestSchema.
  if btrim(new_caption) = '' or length(new_caption) > 10000 or length(new_title) > 200 then raise exception 'invalid_text'; end if;

  select coalesce((
    select request.invalidated_at is not null from public.approval_requests request
     where request.organization_id = post.organization_id and request.post_version_id = post.current_version_id
     order by request.created_at desc, request.id desc limit 1
  ), false) into approval_is_invalidated;
  -- Bei einem eingeplanten Beitrag zuerst die Planung aufheben. Gilt seine Freigabe nicht mehr,
  -- erscheint er ohnehin nicht.
  if not (post.status in ('draft_ready', 'changes_requested', 'awaiting_approval', 'approved') or (post.status = 'scheduled' and approval_is_invalidated))
    or exists (
      select 1 from public.publications publication
        join public.post_versions version on version.organization_id = publication.organization_id and version.id = publication.post_version_id
       where version.organization_id = post.organization_id and version.post_id = post.id
         and publication.status in ('uploading', 'processing', 'published', 'unknown', 'action_required')
    )
  then
    raise exception 'invalid_status';
  end if;

  select * into previous from public.post_versions where id = post.current_version_id;
  insert into public.post_versions (
    organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, title, caption,
    alt_text, safety_flags, media_origin, ai_generated_video_duration_seconds, created_by_type, created_by_user_id
  ) values (
    post.organization_id, post.id, (select max(version_number) + 1 from public.post_versions where post_id = post.id),
    previous.source_facts_snapshot, previous.effective_config_snapshot, btrim(new_title), btrim(new_caption), previous.alt_text,
    previous.safety_flags,
    previous.media_origin, previous.ai_generated_video_duration_seconds, 'user', auth.uid()
  ) returning id into new_version_id;
  insert into public.post_media (organization_id, post_version_id, media_derivative_id, position, role, alt_text)
    select media.organization_id, new_version_id, media.media_derivative_id, media.position, media.role, media.alt_text
      from public.post_media media where media.organization_id = post.organization_id and media.post_version_id = previous.id;

  update public.publications publication set status = 'cancelled'
    from public.post_versions version
   where version.organization_id = publication.organization_id and version.id = publication.post_version_id
     and version.organization_id = post.organization_id and version.post_id = post.id and publication.status in ('queued', 'failed');
  update public.approval_requests set invalidated_at = now(), updated_at = now()
   where organization_id = post.organization_id and post_id = post.id and invalidated_at is null;
  update public.posts set current_version_id = new_version_id, status = 'draft_ready', scheduled_for = null, updated_at = now() where id = post.id;

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
    values (post.organization_id, auth.uid(), 'post.text_changed', 'posts', post.id, gen_random_uuid(),
      jsonb_build_object('postVersionId', new_version_id, 'previousVersionId', previous.id));
  return new_version_id;
end;
$$;
revoke all on function public.change_post_text(uuid, uuid, text, text) from public, anon;
grant execute on function public.change_post_text(uuid, uuid, text, text) to authenticated;

-- Aendert eine erwachsene Person den Text einer minderjaehrigen, ist sie Verfasserin der neuen Fassung.
-- Der Schutz (2026081601) darf damit nicht entfallen: Er gilt, sobald eine Fassung bis zu dieser von einer
-- minderjaehrigen Person stammt. Die drei Funktionen darunter sind bis auf diese Abfrage unveraendert
-- (2026081601, 2026122507, 2026122601).
create or replace function authz.has_minor_author(target_post_version_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.post_versions target
      join public.post_versions version
        on version.organization_id = target.organization_id and version.post_id = target.post_id and version.version_number <= target.version_number
     where target.id = target_post_version_id and authz.is_profile_minor(version.organization_id, version.created_by_user_id)
  );
$$;
revoke all on function authz.has_minor_author(uuid) from public, anon, authenticated;

create or replace function authz.resolve_review_route(target_post_version_id uuid)
returns table (
  sort_order integer,
  scope public.policy_scope,
  scope_department_id uuid,
  scope_team_id uuid,
  label text,
  mode public.review_mode,
  minimum_approvals integer,
  is_minor_stage boolean,
  reviewer_user_ids uuid[],
  deadline_hours integer
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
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
        where reviewer.policy_settings_id = dept_row.id and reviewer.kind = 'organization_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.department_memberships membership
          on membership.department_id = reviewer.target_department_id and membership.role = reviewer.role::public.department_role
          and (membership.expires_at is null or membership.expires_at > now())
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
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'organization_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.department_memberships membership
          on membership.department_id = reviewer.target_department_id and membership.role = reviewer.role::public.department_role
          and (membership.expires_at is null or membership.expires_at > now())
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'department_role'
      union all
      select membership.user_id from public.policy_reviewers reviewer
        join public.team_memberships membership
          on membership.team_id = reviewer.target_team_id and membership.role = reviewer.role::public.team_role
          and (membership.expires_at is null or membership.expires_at > now())
        where reviewer.policy_settings_id = team_row.id and reviewer.kind = 'team_role'
    ) uid(uid)
    where team_row.id is not null
  ),
  approvers as (
    -- 'any_with_permission': jede Person, die JETZT post.approve im Scope oder einer aeusseren Ebene
    -- haelt -- ORG_ROLES_WITH_APPROVE/DEPARTMENT_ROLES_WITH_APPROVE oben, kaskadierend wie
    -- has_team_permission -> has_department_permission -> has_organization_permission.
    select array_agg(distinct user_id) as user_ids from (
      select user_id from public.organization_memberships
        where organization_id = v.organization_id
          and role in ('organization_owner', 'organization_admin', 'social_manager')
          and (expires_at is null or expires_at > now())
      union all
      select user_id from public.department_memberships
        where department_id = v.department_id
          and role in ('department_admin', 'approver')
          and (expires_at is null or expires_at > now())
    ) org_and_dept
  ),
  org_approvers as (
    select array_agg(distinct user_id) as user_ids from public.organization_memberships
      where organization_id = v.organization_id
        and role in ('organization_owner', 'organization_admin', 'social_manager')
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
          else (select user_ids from approvers)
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
$$;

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
  author_is_minor := authz.has_minor_author(version.id);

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

create or replace function public.reresolve_approval_route(
  target_approval_request_id uuid, reason text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  request record;
  version record;
  post record;
  route_row record;
  new_stage jsonb;
  new_stages jsonb := '[]'::jsonb;
  stages_before jsonb := '[]'::jsonb;
  effective_self_approval_allowed boolean;
  any_review_required boolean;
  contains_minors boolean;
  author_is_minor boolean;
  first_open_stage_id uuid;
  matched_stage_id uuid;
  matched_status text;
  has_decisions boolean;
  stage jsonb;
  loop_index integer := 0;
  post_status public.post_status := 'awaiting_approval';
begin
  select * into request from public.approval_requests where id = target_approval_request_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into version from public.post_versions where id = request.post_version_id for update;
  select * into post from public.posts where id = request.post_id and organization_id = request.organization_id for update;
  if not found then raise exception 'not_found'; end if;
  if post.status <> 'awaiting_approval' then
    raise exception 'invalid_status';
  end if;
  if request.post_version_id is distinct from post.current_version_id then
    raise exception 'version_not_current';
  end if;
  -- Org-Zweig wie in request_approval/schedule_publication (2026082504): posts.department_id darf
  -- null sein, und authz.has_department_permission(null, ...) ist false -- ohne diesen Zweig waere
  -- die Neuaufloesung als einzige Stufe des Freigabewegs auf Vereinsebene fuer NIEMANDEN erreichbar.
  if not (
    authz.has_department_permission(post.department_id, 'department.manage')
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'department.manage'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  if version.created_by_user_id = auth.uid() then
    raise exception 'author_cannot_reresolve';
  end if;
  if char_length(btrim(reason)) < 10 then
    raise exception 'reason_required';
  end if;

  -- invalidated_at wird NICHT als Abbruchgrund geprueft -- eine invalidierte Freigabe darf gerade
  -- DESHALB neu aufgeloest werden (Plan, "Ergebnis": "invalidated_at bekommt damit erstmals eine
  -- Wirkung im Lesepfad"); sie wird unten explizit auf null zurueckgesetzt.

  -- Eine rejected-Stufe schliesst die Neuaufloesung ganz aus (Plan, "Entschiedene Fragen" Punkt 3):
  -- eine Ablehnung ist eine inhaltliche Aussage ueber die Version, der reguläre Weg ist eine neue
  -- Post-Version, nicht dieselbe Version mit anderen Pruefern erneut vorzulegen.
  if exists (select 1 from public.approval_stages where approval_request_id = request.id and status = 'rejected') then
    raise exception 'route_has_rejected_stage';
  end if;

  select
    coalesce(bool_and(coalesce(self_approval_allowed, true)), true),
    coalesce(bool_or(coalesce(review_required, false)), false)
  into effective_self_approval_allowed, any_review_required
  from public.policy_settings
  where organization_id = post.organization_id
    and (
      scope = 'organization'
      or (scope = 'department' and department_id = post.department_id)
      or (scope = 'team' and post.team_id is not null and team_id = post.team_id)
    );
  contains_minors := 'minor' = any(coalesce(version.safety_flags, '{}'));
  author_is_minor := authz.has_minor_author(version.id);

  -- Redigierte Projektion des bisherigen Zustands, VOR jeder Aenderung -- ohne Pruefer-IDs (Plan,
  -- "Datenmodell").
  select coalesce(jsonb_agg(jsonb_build_object(
    'position', s.position, 'label', s.label, 'scope', s.scope, 'status', s.status,
    'reviewerCount', jsonb_array_length(s.reviewer_snapshot)
  ) order by s.position), '[]'::jsonb) into stages_before
  from public.approval_stages s where s.approval_request_id = request.id;

  -- Neue Route ableiten und in dieselbe jsonb-Form wie request_approval bringen -- Reihenfolge aus
  -- authz.resolve_review_route (sort_order) bleibt durch den einfachen Verkettungs-Loop erhalten.
  for route_row in select * from authz.resolve_review_route(request.post_version_id) loop
    new_stage := jsonb_build_object(
      'scope', route_row.scope, 'scopeDepartmentId', route_row.scope_department_id, 'scopeTeamId', route_row.scope_team_id,
      'label', route_row.label, 'mode', route_row.mode, 'minimumApprovals', route_row.minimum_approvals,
      'isMinorStage', route_row.is_minor_stage,
      'reviewerSnapshot', (select coalesce(jsonb_agg(jsonb_build_object('userId', uid)), '[]'::jsonb) from unnest(route_row.reviewer_user_ids) uid),
      'deadlineHours', route_row.deadline_hours
    );
    new_stages := new_stages || jsonb_build_array(new_stage);
  end loop;

  -- Gueltigkeit der neuen Route pruefen -- Guertel und Hosentraeger, obwohl sie jetzt selbst
  -- berechnet ist (Plan, Schritt 6). Position hier ist nur die vorlaeufige 1..n-Nummerierung fuer
  -- die Struktur-/Luecken-Pruefung in assert_valid_stage_list, nicht die endgueltige.
  select coalesce(jsonb_agg(elem || jsonb_build_object('position', rn)), '[]'::jsonb)
    into new_stages
  from (select elem, row_number() over () as rn from jsonb_array_elements(new_stages) elem) numbered;
  perform authz.assert_valid_stage_list(
    post.organization_id, version.created_by_user_id, contains_minors, author_is_minor, any_review_required,
    effective_self_approval_allowed, new_stages
  );

  -- Ab hier werden mehrere Positionen derselben Anfrage verschoben -- Eindeutigkeitspruefung bis
  -- zum Ende dieser Transaktion (Funktionsaufruf) verschieben, siehe Kommentar oben der Funktion.
  set constraints public.approval_stages_approval_request_id_position_key deferred;

  -- Jede neue Stufe gegen eine noch bestehende Stufe DESSELBEN Schluessels (scope,
  -- scope_department_id, scope_team_id, is_minor_stage) zuordnen -- "position" ist dafuer bewusst
  -- NICHT der Schluessel (Plan, "Fachliches Modell": "Die Zuordnung alt zu neu laeuft nicht ueber
  -- position"). Seit dieser Migration koennen zwei is_minor_stage=true-Kandidaten GLEICHZEITIG
  -- existieren (Medien-Minderjaehrigenschutz UND Minderjaehrige-Verfasser:in-Stufe, beide
  -- scope='organization', scope_department_id/scope_team_id null) -- ohne weiteres Merkmal waere der
  -- Schluessel fuer beide identisch. label unterscheidet sie zuverlaessig: fuer beide Minderjaehrigen-
  -- stufen ist es ein fest verdrahtetes Literal (nicht wie bei regulaeren Stufen aus
  -- policy_settings.review_stage_label konfigurierbar), fuer regulaere Stufen aendert die
  -- Zusatzbedingung (not s.is_minor_stage or ...) nichts am bisherigen Verhalten.
  for stage in select * from jsonb_array_elements(new_stages) loop
    loop_index := loop_index + 1;

    -- Doppelte Stufen derselben Ebene sind ein Datenfehler (Plan, "Schluessel doppelt"): raten statt
    -- abzubrechen wuerde eine der beiden Stufen mit ihrer alten Position stehen lassen oder je nach
    -- Entscheidungslage stillschweigend entfernen.
    if (
      select count(*) from public.approval_stages s
      where s.approval_request_id = request.id
        and s.status in ('satisfied', 'pending', 'open', 'stalled')
        and s.scope = (stage->>'scope')::public.policy_scope
        and s.scope_department_id is not distinct from (stage->>'scopeDepartmentId')::uuid
        and s.scope_team_id is not distinct from (stage->>'scopeTeamId')::uuid
        and s.is_minor_stage = (stage->>'isMinorStage')::boolean
        and (not s.is_minor_stage or s.label = stage->>'label')
    ) > 1 then
      raise exception 'ambiguous_stage_mapping';
    end if;

    select id, status into matched_stage_id, matched_status
    from public.approval_stages s
    where s.approval_request_id = request.id
      and s.status in ('satisfied', 'pending', 'open', 'stalled')
      and s.scope = (stage->>'scope')::public.policy_scope
      and s.scope_department_id is not distinct from (stage->>'scopeDepartmentId')::uuid
      and s.scope_team_id is not distinct from (stage->>'scopeTeamId')::uuid
      and s.is_minor_stage = (stage->>'isMinorStage')::boolean
      and (not s.is_minor_stage or s.label = stage->>'label')
    limit 1;

    if found and matched_status = 'satisfied' then
      -- Bleibt unveraendert, samt approval_decisions (Plan, "Fachliches Modell") -- nur die
      -- Position wird unten in der Endnummerierung neu vergeben.
      update public.approval_stages set position = loop_index where id = matched_stage_id;
    elsif found then
      select exists (select 1 from public.approval_decisions where approval_stage_id = matched_stage_id) into has_decisions;
      if has_decisions then
        -- open/stalled MIT Entscheidungen: reviewer_snapshot wird um den neu aufgeloesten Kreis
        -- ERWEITERT, sonst nichts an der Stufe selbst geaendert (Plan, "Fachliches Modell").
        update public.approval_stages set
          reviewer_snapshot = (
            select jsonb_agg(distinct entry) from (
              select jsonb_array_elements(reviewer_snapshot) as entry from public.approval_stages where id = matched_stage_id
              union
              select jsonb_array_elements(coalesce(stage->'reviewerSnapshot', '[]'::jsonb))
            ) merged
          ),
          position = loop_index, status = 'pending', opened_at = null, deadline_at = null, updated_at = now()
        where id = matched_stage_id;
      else
        -- pending/open/stalled OHNE Entscheidungen: wird ersetzt (Plan, "Fachliches Modell").
        update public.approval_stages set
          label = stage->>'label', mode = (stage->>'mode')::public.review_mode,
          minimum_approvals = (stage->>'minimumApprovals')::integer,
          reviewer_snapshot = coalesce(stage->'reviewerSnapshot', '[]'::jsonb),
          deadline_hours = (stage->>'deadlineHours')::integer,
          position = loop_index, status = 'pending', opened_at = null, deadline_at = null, updated_at = now()
        where id = matched_stage_id;
      end if;
    else
      -- Neue Stufe, die es vorher nicht gab (Plan, "Fachliches Modell").
      insert into public.approval_stages (
        organization_id, approval_request_id, position, scope, scope_department_id, scope_team_id,
        label, mode, minimum_approvals, is_minor_stage, reviewer_snapshot, status, deadline_hours
      ) values (
        post.organization_id, request.id, loop_index,
        (stage->>'scope')::public.policy_scope, (stage->>'scopeDepartmentId')::uuid, (stage->>'scopeTeamId')::uuid,
        stage->>'label', (stage->>'mode')::public.review_mode, (stage->>'minimumApprovals')::integer,
        (stage->>'isMinorStage')::boolean, coalesce(stage->'reviewerSnapshot', '[]'::jsonb), 'pending',
        (stage->>'deadlineHours')::integer
      );
    end if;
  end loop;

  -- Uebrig gebliebene pending/open/stalled-Stufen ohne Entscheidung, deren Ebene die neue Route gar
  -- nicht mehr enthaelt (z. B. Team stellt review_required ab): es gibt nichts, womit sie "ersetzt"
  -- werden koennten -- sie entfallen ersatzlos. Stufen MIT Entscheidung bleiben immer stehen (oben
  -- bereits durch den Match abgedeckt, wenn ihre Ebene noch existiert; existiert sie nicht mehr,
  -- verhindert das rejected/skip-Muster ohnehin keinen Datenverlust, da approval_decisions nie durch
  -- diese Bereinigung geloescht wird -- sie betrifft ausschliesslich entscheidungslose Stufen).
  delete from public.approval_stages s
  where s.approval_request_id = request.id
    and s.status in ('pending', 'open', 'stalled')
    and not exists (select 1 from public.approval_decisions d where d.approval_stage_id = s.id)
    and not exists (
      select 1 from jsonb_array_elements(new_stages) ns
      where (ns->>'scope')::public.policy_scope = s.scope
        and (ns->>'scopeDepartmentId')::uuid is not distinct from s.scope_department_id
        and (ns->>'scopeTeamId')::uuid is not distinct from s.scope_team_id
        and (ns->>'isMinorStage')::boolean = s.is_minor_stage
        and (not s.is_minor_stage or (ns->>'label') = s.label)
    );

  -- Endgueltige, lueckenlose Nummerierung: erfuellte/uebersprungene/abgelehnte zuerst in ihrer
  -- bisherigen relativen Reihenfolge (ihr "position"-Wert wurde oben nie angefasst), danach der Rest
  -- in der neuen Routen-Reihenfolge (oben je per loop_index gesetzt) -- ein einziges
  -- UPDATE...FROM, keine schrittweise Verschiebung, dank des oben deferrierten Constraints sicher
  -- auch bei Zwischenkollisionen.
  with ranked as (
    select id, row_number() over (
      order by
        case status when 'satisfied' then 0 when 'skipped' then 1 when 'rejected' then 2 else 3 end,
        position
    ) as final_position
    from public.approval_stages where approval_request_id = request.id
  )
  update public.approval_stages s set position = ranked.final_position
  from ranked where ranked.id = s.id;

  -- Genau eine Stufe oeffnen: die niedrigste, die weder erfuellt noch uebersprungen noch abgelehnt
  -- ist (Plan, Schritt 9) -- nach dem Reset oben ist das immer 'pending'.
  select id into first_open_stage_id from public.approval_stages
    where approval_request_id = request.id and status = 'pending'
    order by position limit 1;
  if first_open_stage_id is not null then
    update public.approval_stages set
      status = 'open',
      opened_at = now(),
      deadline_at = case when deadline_hours is not null then now() + (deadline_hours || ' hours')::interval else null end
    where id = first_open_stage_id;
  end if;

  -- Bleibt keine Stufe offen, koennte niemand den Beitrag je entscheiden. Ohne noetige Pruefung oder
  -- mit lauter gueltigen Entscheidungen ist er freigegeben, wie bei request_approval ohne Stufen.
  -- Hat sich seit den Entscheidungen etwas geaendert und verlangt eine Richtlinie weiter eine Pruefung,
  -- zaehlen die alten nicht: Der Beitrag geht zurueck und braucht eine neue Einreichung.
  -- Eine offene Stufe mit Entscheidungen bleibt stehen und haelt ihn in der Freigabe.
  if not exists (
    select 1 from public.approval_stages where approval_request_id = request.id and status in ('pending', 'open', 'stalled')
  ) then
    post_status := case
      when request.invalidated_at is not null and jsonb_array_length(new_stages) > 0 then 'changes_requested'
      else 'approved'
    end;
    update public.posts set status = post_status, updated_at = now() where id = post.id;
  end if;

  update public.approval_requests set
    required_approvals = (select coalesce(sum(minimum_approvals), 1) from public.approval_stages where approval_request_id = request.id),
    requires_minor_approval = (select coalesce(bool_or(is_minor_stage), false) from public.approval_stages where approval_request_id = request.id),
    invalidated_at = case when post_status = 'changes_requested' then request.invalidated_at end,
    updated_at = now()
  where id = request.id;

  insert into public.approval_route_changes (organization_id, approval_request_id, changed_by, reason, stages_before)
  values (post.organization_id, request.id, auth.uid(), reason, stages_before);

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
  values (
    post.organization_id, auth.uid(), 'approval_route.reresolved', 'approval_request', request.id, gen_random_uuid(),
    jsonb_build_object('reason', reason, 'stagesBefore', stages_before, 'stagesAfter', new_stages, 'postStatus', post_status)
  );

  return jsonb_build_object(
    'postId', post.id, 'approvalRequestId', request.id, 'status', post_status,
    'firstStageId', first_open_stage_id
  );
end;
$$;

-- Bis auf die Pruefung auf text_changed_by_person unveraendert (2026122501).
create or replace function public.accept_text_generation_candidate(
  p_candidate_id uuid, p_actor_user_id uuid, p_media_derivative_ids uuid[] default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  candidate public.generation_candidates%rowtype;
  session_row public.composition_sessions%rowtype;
  post_row public.posts%rowtype;
  version_id uuid;
  next_version_number integer;
  media_derivative_id uuid;
  media_position integer;
  cancelled_publication_id uuid;
  acceptance_correlation_id uuid := gen_random_uuid();
begin
  select * into candidate from public.generation_candidates where id = p_candidate_id for update;
  if not found then raise exception 'generation_candidate_not_found'; end if;
  select * into session_row from public.composition_sessions where id = candidate.composition_session_id and organization_id = candidate.organization_id for update;
  if not found then raise exception 'composition_session_not_found'; end if;
  if not exists (
    select 1 from public.organization_memberships membership
      where membership.organization_id = candidate.organization_id and membership.user_id = p_actor_user_id and (membership.expires_at is null or membership.expires_at > now())
    union all
    select 1 from public.department_memberships membership
      where membership.department_id = session_row.department_id and membership.user_id = p_actor_user_id and (membership.expires_at is null or membership.expires_at > now())
    union all
    select 1 from public.team_memberships membership
      where membership.team_id = session_row.team_id and membership.user_id = p_actor_user_id and (membership.expires_at is null or membership.expires_at > now())
  ) then raise exception 'generation_candidate_forbidden'; end if;
  if candidate.status = 'accepted' then return jsonb_build_object('postVersionId', candidate.accepted_post_version_id, 'alreadyAccepted', true); end if;
  if candidate.status <> 'ready' or candidate.generated_content is null then raise exception 'generation_candidate_not_ready'; end if;
  if candidate.provider_configuration_id is null or candidate.provider_model_id is null or candidate.provider_parameter_hash is null or candidate.prompt_template_version is null then raise exception 'generation_candidate_missing_provenance'; end if;
  -- Tiefenverteidigung: die Zod-Grenze (mediaAssetIds.max(10)) ist keine Sicherheitsgrenze, ein
  -- Service-Role-Aufruf koennte sie umgehen. Dieselbe Obergrenze wie der CHECK auf position.
  if p_media_derivative_ids is not null and coalesce(array_length(p_media_derivative_ids, 1), 0) > 10 then
    raise exception 'too_many_media_derivatives';
  end if;
  if p_media_derivative_ids is not null then
    foreach media_derivative_id in array p_media_derivative_ids loop
      if not exists (
        select 1 from public.media_derivatives where id = media_derivative_id and organization_id = candidate.organization_id and status = 'ready'
      ) then
        raise exception 'invalid_media_derivative';
      end if;
    end loop;
  end if;

  if session_row.post_id is null then
    insert into public.posts (organization_id, department_id, team_id, status, created_by)
    values (session_row.organization_id, session_row.department_id, session_row.team_id, 'draft_ready', p_actor_user_id)
    returning * into post_row;
    update public.composition_sessions set post_id = post_row.id, updated_at = now() where id = session_row.id;
  else
    select * into post_row from public.posts where id = session_row.post_id and organization_id = session_row.organization_id for update;
    -- action_required heisst: der Ausgang beim Anbieter ist unklar, der Beitrag kann dort schon stehen.
    if post_row.status in ('publishing', 'published') or exists (
      select 1 from public.publications publication
        join public.post_versions version
          on version.organization_id = publication.organization_id and version.id = publication.post_version_id
       where version.organization_id = post_row.organization_id and version.post_id = post_row.id
         and publication.status in ('uploading', 'processing', 'published', 'unknown', 'action_required')
    ) then
      raise exception 'invalid_status';
    end if;
    -- Hat eine Person den Text geaendert (change_post_text), ersetzt ihn kein Vorschlag.
    if exists (select 1 from public.post_versions version where version.id = post_row.current_version_id and version.created_by_type = 'user') then
      raise exception 'text_changed_by_person';
    end if;
    for cancelled_publication_id in
      update public.publications publication set status = 'cancelled'
        from public.post_versions version
       where version.organization_id = publication.organization_id and version.id = publication.post_version_id
         and version.organization_id = post_row.organization_id and version.post_id = post_row.id
         and publication.status = 'queued'
      returning publication.id
    loop
      insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
        values (post_row.organization_id, p_actor_user_id, 'publication.cancelled', 'publications', cancelled_publication_id,
          acceptance_correlation_id, jsonb_build_object('reason', 'post_version_replaced', 'candidateId', candidate.id));
    end loop;
    update public.approval_requests set invalidated_at = now(), updated_at = now()
      where post_id = post_row.id and organization_id = post_row.organization_id and invalidated_at is null;
  end if;
  select coalesce(max(version_number), 0) + 1 into next_version_number from public.post_versions where post_id = post_row.id;
  insert into public.post_versions (
    organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot,
    title, caption, call_to_action, hashtags, alt_text, safety_flags, created_by_type, created_by_user_id
  ) values (
    session_row.organization_id, post_row.id, next_version_number, session_row.source_material, session_row.effective_config_snapshot,
    coalesce(candidate.generated_content->>'headline', ''), coalesce(candidate.generated_content->>'caption', ''),
    coalesce(candidate.generated_content->>'callToAction', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(candidate.generated_content->'hashtags', '[]'::jsonb))), '{}'),
    coalesce(candidate.generated_content->>'altText', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(candidate.generated_content->'safetyFlags', '[]'::jsonb))), '{}'),
    'llm', p_actor_user_id
  ) returning id into version_id;
  update public.posts set current_version_id = version_id, status = 'draft_ready', scheduled_for = null, updated_at = now() where id = post_row.id;
  if p_media_derivative_ids is not null then
    media_position := 0;
    foreach media_derivative_id in array p_media_derivative_ids loop
      insert into public.post_media (organization_id, post_version_id, media_derivative_id, position, role)
      values (session_row.organization_id, version_id, media_derivative_id, media_position, case when media_position = 0 then 'primary' else 'slide' end)
      on conflict (post_version_id, position) do nothing;
      media_position := media_position + 1;
    end loop;
  end if;
  insert into public.post_generation_provenance (
    organization_id, post_version_id, composition_session_id, generation_candidate_id, style_profile_snapshot,
    prompt_template_version, provider_model_id, provider_configuration_id, provider_parameter_hash, input_hash
  ) values (
    session_row.organization_id, version_id, session_row.id, candidate.id, session_row.style_profile_snapshot,
    candidate.prompt_template_version, candidate.provider_model_id, candidate.provider_configuration_id,
    candidate.provider_parameter_hash, session_row.input_hash
  );
  update public.generation_candidates set status = 'accepted', accepted_post_version_id = version_id, updated_at = now() where id = candidate.id;
  update public.composition_sessions set status = 'accepted', updated_at = now() where id = session_row.id;
  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
    values (session_row.organization_id, p_actor_user_id, 'text_generation.candidate_accepted', 'post_version', version_id, acceptance_correlation_id, jsonb_build_object('candidateId', candidate.id, 'sessionId', session_row.id));
  return jsonb_build_object('postId', post_row.id, 'postVersionId', version_id, 'alreadyAccepted', false);
end;
$$;

commit;
