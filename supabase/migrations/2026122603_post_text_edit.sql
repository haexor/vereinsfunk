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
  -- Dieselbe Sperre wie claim_publication_for_execution und die Einplanungs-RPCs.
  select * into post from public.posts where id = target_post_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (
    authz.has_department_permission(post.department_id, 'post.edit')
    or (post.team_id is not null and authz.has_team_permission(post.team_id, 'post.edit'))
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.edit'))
    -- Wer den Beitrag geschrieben hat, darf ihn auch ohne post.edit weiter aendern.
    or (
      exists (select 1 from public.post_versions version where version.organization_id = post.organization_id and version.post_id = post.id and version.created_by_user_id = auth.uid())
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
    -- Die Pruefung fuer minderjaehrige Verfassende haengt an der Person der Fassung. Aendert eine
    -- erwachsene Person den Text, bleibt sie ueber dieses Kennzeichen erhalten.
    case when authz.is_profile_minor(post.organization_id, previous.created_by_user_id) and not 'minor' = any(previous.safety_flags)
      then previous.safety_flags || 'minor'::text else previous.safety_flags end,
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

commit;
