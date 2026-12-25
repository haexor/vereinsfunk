begin;

-- Freigabe, Einplanung und Veroeffentlichung muessen sich auf dieselbe Fassung beziehen. Bisher
-- prueften nur request_approval und schedule_publication (2026101910) die aktuelle Fassung:
--   * Neuaufloesung und Entscheidung akzeptierten eine alte Fassung und schalteten damit den Beitrag
--     mit einer ungeprueften neuen Fassung frei.
--   * Nach dem Einplanen blieb eine invalidierte Freigabe folgenlos, die Einplanung wurde ausgefuehrt.
--   * Eine neue Fassung liess die Einplanung der alten stehen.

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
  author_is_minor := authz.is_profile_minor(post.organization_id, version.created_by_user_id);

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

  update public.approval_requests set
    required_approvals = (select coalesce(sum(minimum_approvals), 1) from public.approval_stages where approval_request_id = request.id),
    requires_minor_approval = (select coalesce(bool_or(is_minor_stage), false) from public.approval_stages where approval_request_id = request.id),
    invalidated_at = null,
    updated_at = now()
  where id = request.id;

  insert into public.approval_route_changes (organization_id, approval_request_id, changed_by, reason, stages_before)
  values (post.organization_id, request.id, auth.uid(), reason, stages_before);

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
  values (
    post.organization_id, auth.uid(), 'approval_route.reresolved', 'approval_request', request.id, gen_random_uuid(),
    jsonb_build_object('reason', reason, 'stagesBefore', stages_before, 'stagesAfter', new_stages)
  );

  return jsonb_build_object(
    'postId', post.id, 'approvalRequestId', request.id, 'status', 'awaiting_approval',
    'firstStageId', first_open_stage_id
  );
end;
$$;

create or replace function public.decide_approval_stage(
  target_stage_id uuid, target_decision text, target_reason text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  stage record;
  request record;
  current_version uuid;
  approvals_count integer;
  next_stage record;
begin
  if target_decision not in ('approved', 'changes_requested', 'rejected') then
    raise exception 'invalid_decision';
  end if;
  if not authz.can_decide_stage(target_stage_id) then
    raise exception 'insufficient_permission';
  end if;

  -- Erst die Anfrage, dann die Stufe, dann der Beitrag: dieselbe Reihenfolge wie
  -- reresolve_approval_route. can_decide_stage lief ohne Sperre, deshalb zaehlt der Stand danach.
  select * into request from public.approval_requests
   where id = (select approval_request_id from public.approval_stages where id = target_stage_id) for update;
  select * into stage from public.approval_stages where id = target_stage_id for update;
  if request.invalidated_at is not null then
    raise exception 'approval_invalidated';
  end if;
  if stage.status is null or stage.status not in ('open', 'stalled') then
    raise exception 'stage_not_open';
  end if;
  select current_version_id into current_version from public.posts where id = request.post_id for update;
  if request.post_version_id is distinct from current_version then
    raise exception 'version_not_current';
  end if;

  insert into public.approval_decisions (organization_id, approval_request_id, approval_stage_id, post_version_id, decided_by, decision, reason)
    values (stage.organization_id, request.id, stage.id, request.post_version_id, auth.uid(), target_decision::public.approval_decision_type, target_reason);

  if target_decision <> 'approved' then
    update public.approval_stages set status = 'rejected', closed_at = now() where id = stage.id;
    update public.approval_stages set status = 'skipped' where approval_request_id = request.id and position > stage.position and status = 'pending';
    -- Vorbestehender Fund (Paket 024, beim Schreiben der pgTAP-Tests entdeckt): ein CASE mit
    -- ausschliesslich Text-Literalen loest ohne expliziten Cast auf "text" auf, nicht auf den
    -- Zielspaltentyp -- die Zuweisung an posts.status (Enum post_status) scheiterte deshalb bei
    -- JEDER Ablehnung/Aenderungsanfrage seit Paket 011 mit einem SQL-Typfehler (500), unbemerkt, weil
    -- kein bestehender Test decide_approval_stage mit "rejected"/"changes_requested" gegen echtes
    -- Postgres ausgefuehrt hat (nur TS-seitige Tests mit gemocktem Client).
    update public.posts set status = (case when target_decision = 'changes_requested' then 'changes_requested' else 'cancelled' end)::public.post_status,
      updated_at = now() where id = request.post_id;
    return jsonb_build_object('stageId', stage.id, 'stageStatus', 'rejected', 'postStatus', case when target_decision = 'changes_requested' then 'changes_requested' else 'cancelled' end);
  end if;

  select count(*) into approvals_count from public.approval_decisions where approval_stage_id = stage.id and decision = 'approved';
  if approvals_count < stage.minimum_approvals then
    return jsonb_build_object('stageId', stage.id, 'stageStatus', 'open', 'postStatus', 'awaiting_approval');
  end if;

  update public.approval_stages set status = 'satisfied', closed_at = now() where id = stage.id;

  select * into next_stage from public.approval_stages where approval_request_id = request.id and position = stage.position + 1;
  if found then
    update public.approval_stages set
      status = 'open',
      opened_at = now(),
      deadline_at = case when deadline_hours is not null then now() + (deadline_hours || ' hours')::interval else null end
    where id = next_stage.id;
    return jsonb_build_object('stageId', stage.id, 'stageStatus', 'satisfied', 'postStatus', 'awaiting_approval', 'nextStageId', next_stage.id);
  end if;

  update public.posts set status = 'approved', updated_at = now() where id = request.post_id;
  return jsonb_build_object('stageId', stage.id, 'stageStatus', 'satisfied', 'postStatus', 'approved');
end;
$$;

create or replace function public.claim_publication_for_execution(target_publication_id uuid) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target record;
  approval_is_invalidated boolean;
  refusal text;
begin
  -- Die Sperre auf den Beitrag serialisiert gegen accept_text_generation_candidate: entweder sieht
  -- dieses die laufende Veroeffentlichung, oder hier ist die neue Fassung schon die aktuelle.
  select publication.id, publication.organization_id, publication.post_version_id,
         post.id as post_id, post.current_version_id, post.department_id, post.team_id
    into target
    from public.publications publication
    join public.post_versions version
      on version.organization_id = publication.organization_id and version.id = publication.post_version_id
    join public.posts post
      on post.organization_id = version.organization_id and post.id = version.post_id
   where publication.id = target_publication_id
     for update of post;
  if not found then
    return 'not_found';
  end if;

  perform authz.lock_organization_modules(target.organization_id);

  if not authz.module_enabled(target.organization_id, target.department_id, target.team_id, 'social_media') then
    update public.publications set status = 'cancelled' where id = target.id and status = 'queued';
    if not found then
      return 'invalid_status';
    end if;
    insert into public.publication_attempts (organization_id, publication_id, attempt_number, status, error_class)
      values (
        target.organization_id, target.id,
        (select coalesce(max(attempt.attempt_number), 0) + 1 from public.publication_attempts attempt where attempt.publication_id = target.id),
        'cancelled', 'module_disabled'
      );
    return 'module_disabled';
  end if;

  -- Dieselben Bedingungen wie beim Einplanen (schedule_publication): zwischen Einplanung und
  -- Ausfuehrung kann eine neue Fassung entstanden oder die Freigabe invalidiert worden sein.
  select latest.invalidated_at is not null into approval_is_invalidated
    from (
      select request.invalidated_at
        from public.approval_requests request
       where request.organization_id = target.organization_id and request.post_version_id = target.current_version_id
       order by request.created_at desc, request.id desc
       limit 1
    ) latest;
  approval_is_invalidated := coalesce(approval_is_invalidated, false);
  refusal := case
    when target.post_version_id is distinct from target.current_version_id then 'version_not_current'
    when approval_is_invalidated then 'approval_invalidated'
  end;
  if refusal is not null then
    update public.publications set status = 'cancelled' where id = target.id and status = 'queued';
    if not found then
      return 'invalid_status';
    end if;
    insert into public.publication_attempts (organization_id, publication_id, attempt_number, status, error_class)
      values (
        target.organization_id, target.id,
        (select coalesce(max(attempt.attempt_number), 0) + 1 from public.publication_attempts attempt where attempt.publication_id = target.id),
        'cancelled', refusal
      );
    if approval_is_invalidated then
      update public.posts set status = 'changes_requested', scheduled_for = null
       where id = target.post_id and status = 'scheduled';
    end if;
    return refusal;
  end if;

  update public.publications set status = 'uploading' where id = target.id and status = 'queued';
  if not found then
    return 'invalid_status';
  end if;
  return 'claimed';
end;
$$;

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

create or replace function public.schedule_publication(
  target_post_version_id uuid, target_social_connection_id uuid, target_scheduled_for timestamptz
) returns public.publications
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  version record;
  post record;
  connection record;
  quota_scope_key text;
  allowed_channels jsonb;
  require_responsible boolean;
  quota_row record;
  content_limit_row record;
  content_limit_found boolean;
  result public.publications;
  media_blockers text[] := '{}';
  latest_request record;
begin
  select * into version from public.post_versions where id = target_post_version_id for update;
  if not found then raise exception 'not_found'; end if;
  select * into post from public.posts where id = version.post_id and organization_id = version.organization_id for update;
  if not found then raise exception 'not_found'; end if;
  if post.status <> 'approved' then raise exception 'invalid_status'; end if;
  if not (
    authz.has_department_permission(post.department_id, 'post.publish')
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.publish'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  -- posts.status = 'approved' sagt nur, dass IRGENDEINE Version freigegeben wurde -- eingeplant
  -- werden darf nur die aktuelle, und nur solange ihre Freigabe nicht invalidiert ist. Keine Anfrage
  -- fuer diese Version = stufenloser Weg ohne Pruefpflicht (Kopfkommentar).
  if target_post_version_id is distinct from post.current_version_id then
    raise exception 'version_not_current';
  end if;
  select request.invalidated_at into latest_request
    from public.approval_requests request
   where request.organization_id = post.organization_id and request.post_version_id = target_post_version_id
   order by request.created_at desc, request.id desc
   limit 1;
  if found and latest_request.invalidated_at is not null then
    raise exception 'approval_invalidated';
  end if;

  if exists (
    select 1 from public.post_media pm
    join public.media_derivatives md on md.organization_id = pm.organization_id and md.id = pm.media_derivative_id
    join public.media_assets ma on ma.organization_id = md.organization_id and ma.id = md.media_asset_id
    where pm.organization_id = post.organization_id and pm.post_version_id = target_post_version_id
      and ma.scan_status <> 'clean'
  ) then
    media_blockers := array_append(media_blockers, 'scan_pending');
  end if;

  if exists (
    select 1 from public.post_media pm
    join public.media_derivatives md on md.organization_id = pm.organization_id and md.id = pm.media_derivative_id
    join public.media_assets ma on ma.organization_id = md.organization_id and ma.id = md.media_asset_id
    where pm.organization_id = post.organization_id and pm.post_version_id = target_post_version_id
      and ma.people_reviewed_at is null
  ) then
    media_blockers := array_append(media_blockers, 'people_review_pending');
  end if;

  if exists (
    select 1 from public.post_media pm
    join public.media_derivatives md on md.organization_id = pm.organization_id and md.id = pm.media_derivative_id
    where pm.organization_id = post.organization_id and pm.post_version_id = target_post_version_id
      and md.status <> 'ready'
  ) then
    media_blockers := array_append(media_blockers, 'derivative_stale');
  end if;

  if exists (
    select 1 from public.post_media pm
    join public.media_derivatives md on md.organization_id = pm.organization_id and md.id = pm.media_derivative_id
    join public.face_regions fr on fr.organization_id = pm.organization_id and fr.media_asset_id = md.media_asset_id
    where pm.organization_id = post.organization_id and pm.post_version_id = target_post_version_id
      and fr.decision = 'pending'
  ) then
    media_blockers := array_append(media_blockers, 'face_pending');
  end if;

  if exists (
    select 1 from public.post_media pm
    join public.media_derivatives md on md.organization_id = pm.organization_id and md.id = pm.media_derivative_id
    join public.face_regions fr on fr.organization_id = pm.organization_id and fr.media_asset_id = md.media_asset_id
    left join public.consent_records cr on cr.organization_id = fr.organization_id and cr.id = fr.consent_record_id
    left join public.directory_people dp on dp.organization_id = cr.organization_id and dp.id = cr.directory_person_id
    where pm.organization_id = post.organization_id and pm.post_version_id = target_post_version_id
      and fr.decision = 'consented'
      and (
        cr.id is null
        or cr.revoked_at is not null
        or cr.superseded_by is not null
        or (cr.valid_from is not null and now() < cr.valid_from)
        or (cr.valid_until is not null and now() > cr.valid_until)
        or (coalesce(dp.is_minor, false) and cr.signer_role is distinct from 'guardian')
      )
  ) then
    media_blockers := array_append(media_blockers, 'consent_invalid');
  end if;

  if array_length(media_blockers, 1) > 0 then
    raise exception 'media_gate_blocked: %', array_to_string(media_blockers, ',');
  end if;

  select * into connection from public.social_connections where id = target_social_connection_id and organization_id = post.organization_id;
  if not found then raise exception 'not_found'; end if;
  if connection.status <> 'active' or connection.archived_at is not null then
    raise exception 'channel_not_allowed';
  end if;

  if not exists (
    select 1 from public.channel_scopes grant_row
    where grant_row.social_connection_id = target_social_connection_id
      and grant_row.organization_id = post.organization_id
      and grant_row.can_schedule
      and (
        grant_row.scope = 'organization'
        or (grant_row.scope = 'department' and grant_row.department_id = post.department_id)
        or (grant_row.scope = 'team' and post.team_id is not null and grant_row.team_id = post.team_id)
      )
  ) then
    raise exception 'channel_not_allowed';
  end if;

  select require_channel_responsible into require_responsible
    from public.policy_settings where organization_id = post.organization_id and scope = 'organization';
  if coalesce(require_responsible, false) and connection.responsible_profile_id is null then
    raise exception 'channel_not_allowed';
  end if;

  allowed_channels := version.effective_config_snapshot->'config'->'allowedChannelIds';
  if allowed_channels is not null and jsonb_typeof(allowed_channels) = 'array'
     and not exists (select 1 from jsonb_array_elements_text(allowed_channels) value where value = target_social_connection_id::text) then
    raise exception 'channel_not_allowed';
  end if;

  quota_scope_key := post.organization_id::text;
  perform pg_advisory_xact_lock(hashtextextended(quota_scope_key, 0));

  for quota_row in
    select * from public.channel_quotas
    where organization_id = post.organization_id
      and (social_connection_id is null or social_connection_id = target_social_connection_id)
      and (
        (scope = 'organization')
        or (scope = 'department' and department_id = post.department_id)
        or (scope = 'team' and post.team_id is not null and team_id = post.team_id)
      )
  loop
    if public.count_publications_in_period(
      post.organization_id,
      case quota_row.scope when 'department' then post.department_id when 'team' then post.department_id else null end,
      case quota_row.scope when 'team' then post.team_id else null end,
      quota_row.social_connection_id, quota_row.period, now()
    ) >= quota_row.max_publications then
      raise exception 'quota_exceeded: %/%', quota_row.scope, quota_row.period;
    end if;
  end loop;

  if exists (select 1 from public.organization_subscriptions where organization_id = post.organization_id) then
    content_limit_found := false;
    for content_limit_row in
      select * from public.effective_content_limits(post.organization_id) where media_origin = version.media_origin
    loop
      content_limit_found := true;
      if content_limit_row.media_origin = 'ai_video' and version.ai_generated_video_duration_seconds is not null
         and content_limit_row.max_duration_seconds is not null
         and version.ai_generated_video_duration_seconds > content_limit_row.max_duration_seconds then
        raise exception 'content_duration_exceeded: %/%', version.media_origin, content_limit_row.max_duration_seconds;
      end if;
      if content_limit_row.max_per_month is not null
         and public.count_publications_in_period(post.organization_id, null, null, null, 'month', now(), version.media_origin) >= content_limit_row.max_per_month then
        raise exception 'content_quota_exceeded: %/%', version.media_origin, content_limit_row.max_per_month;
      end if;
    end loop;
    if not content_limit_found then
      raise exception 'content_quota_exceeded: %/0', version.media_origin;
    end if;
  end if;

  insert into public.publications (organization_id, post_version_id, social_connection_id, platform, scheduled_for, idempotency_key)
  values (
    post.organization_id, target_post_version_id, target_social_connection_id, connection.platform, target_scheduled_for,
    'publish:' || target_post_version_id::text || ':' || connection.platform || ':' || target_social_connection_id::text
  )
  -- Eine beim Ausfuehren stornierte Einplanung belegt den Schluessel weiter; nach erneuter Freigabe
  -- derselben Fassung lebt sie wieder auf, statt am eindeutigen Schluessel zu scheitern.
  on conflict (organization_id, idempotency_key) do update
    set status = 'queued', scheduled_for = excluded.scheduled_for, created_at = now(),
        schedule_revision = publications.schedule_revision + 1
    where publications.status = 'cancelled'
  returning * into result;
  if result.id is null then
    raise exception 'invalid_status';
  end if;

  update public.posts set status = 'scheduled', scheduled_for = target_scheduled_for, updated_at = now() where id = post.id;

  return result;
end;
$$;

-- Festhaengen kann nur, was noch entschieden werden kann: offene Stufen alter Fassungen und bereits
-- weitergezogener Beitraege blieben sonst fuer immer in der Liste. reresolve_approval_route lehnt
-- beides ab.
create or replace view public.stalled_approval_requests
  with (security_invoker = true) as
select
  request.id,
  request.organization_id,
  request.post_id,
  request.post_version_id,
  request.invalidated_at,
  bool_or(stage.deadline_at is not null and stage.deadline_at < now()) as is_overdue
from public.approval_requests request
join public.approval_stages stage
  on stage.approval_request_id = request.id and stage.organization_id = request.organization_id
join public.posts post
  on post.organization_id = request.organization_id and post.id = request.post_id
  and post.current_version_id = request.post_version_id
where stage.status in ('open', 'stalled')
  and post.status = 'awaiting_approval'
group by request.id, request.organization_id, request.post_id, request.post_version_id, request.invalidated_at
having request.invalidated_at is not null
  or bool_or(stage.deadline_at is not null and stage.deadline_at < now());

-- Nachtrag fuer den Bestand: posts.scheduled_for wurde nie gesetzt, posts.status blieb nach der
-- Veroeffentlichung auf 'scheduled'. Nur die aktuelle Fassung zaehlt, und der Termin nur, wenn es
-- genau eine offene Einplanung gibt.
update public.posts post set scheduled_for = planned.scheduled_for
  from (
    select publication.organization_id, publication.post_version_id, min(publication.scheduled_for) as scheduled_for
      from public.publications publication
     where publication.status = 'queued'
     group by publication.organization_id, publication.post_version_id
    having count(*) = 1
  ) planned
 where post.organization_id = planned.organization_id and post.current_version_id = planned.post_version_id
   and post.status = 'scheduled' and post.scheduled_for is null and planned.scheduled_for is not null;

-- Der Statustrigger datiert seinen Eintrag auf jetzt; die Auswertung zaehlte dann alle alten
-- Beitraege am Tag der Migration. Deshalb traegt der Eintrag den Zeitpunkt des geglueckten Versuchs,
-- und Beitraege ohne belegten Zeitpunkt bleiben unangetastet.
do $$
declare
  published record;
begin
  for published in
    select post.id, min(attempt.created_at) as published_at, min(publication.scheduled_for) as scheduled_for
      from public.posts post
      join public.publications publication
        on publication.organization_id = post.organization_id and publication.post_version_id = post.current_version_id
      join public.publication_attempts attempt
        on attempt.organization_id = publication.organization_id and attempt.publication_id = publication.id
     where post.status = 'scheduled' and publication.status = 'published' and attempt.status = 'published'
     group by post.id
  loop
    update public.posts set status = 'published', scheduled_for = coalesce(scheduled_for, published.scheduled_for) where id = published.id;
    update public.post_status_events set occurred_at = published.published_at
     where post_id = published.id and to_status = 'published' and occurred_at = now();
  end loop;
end;
$$;

commit;
