-- Plan 060, PR 3: Ein Beitrag wird fuer mehrere Kanaele auf einmal eingeplant, verschoben oder
-- aufgehoben, und sein Stand ergibt sich aus allen Kanaelen. Alle Funktionen sperren den Beitrag,
-- dieselbe Zeile wie claim_publication_for_execution.
begin;

-- Darf die aufrufende Person diesen Beitrag veroeffentlichen? Dieselbe Regel wie schedule_publication.
create or replace function authz.lock_post_for_publishing(target_post_id uuid) returns public.posts
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  post public.posts;
begin
  select * into post from public.posts where id = target_post_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (
    authz.has_department_permission(post.department_id, 'post.publish')
    or (post.department_id is null and authz.has_organization_permission(post.organization_id, 'post.publish'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  return post;
end;
$$;
revoke all on function authz.lock_post_for_publishing(uuid) from public, anon, authenticated;

-- Stand des Beitrags aus allen Veroeffentlichungen seiner aktuellen Fassung. Solange etwas wartet,
-- laeuft oder ueberall gescheitert ist, bleibt er auf 'scheduled'.
create or replace function public.settle_post_publications(target_post_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  post public.posts;
  publication_count integer;
  published_count integer;
  open_count integer;
  failed_count integer;
  next_status public.post_status;
begin
  select * into post from public.posts where id = target_post_id for update;
  if not found then return 'not_found'; end if;
  if post.status not in ('scheduled', 'partially_published') then return post.status::text; end if;

  select count(*), count(*) filter (where status = 'published'), count(*) filter (where status in ('queued', 'uploading', 'processing')),
         count(*) filter (where status in ('failed', 'unknown', 'action_required'))
    into publication_count, published_count, open_count, failed_count
    from public.publications
   where organization_id = post.organization_id and post_version_id = post.current_version_id;

  next_status := case
    when publication_count = 0 or open_count > 0 then 'scheduled'
    when published_count > 0 and failed_count > 0 then 'partially_published'
    when published_count > 0 then 'published'
    when failed_count > 0 then 'scheduled'
    else 'approved'
  end;
  update public.posts
     set status = next_status, scheduled_for = case when next_status = 'approved' then null else scheduled_for end, updated_at = now()
   where id = post.id and status <> next_status;
  return next_status::text;
end;
$$;
revoke all on function public.settle_post_publications(uuid) from public, anon, authenticated;
grant execute on function public.settle_post_publications(uuid) to service_role;

-- Ohne Zeit heisst: sofort.
create or replace function public.schedule_post_publications(
  target_post_version_id uuid, target_social_connection_ids uuid[], target_scheduled_for timestamptz
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  parent_post_id uuid;
  post public.posts;
  connection_id uuid;
begin
  select post_id into parent_post_id from public.post_versions where id = target_post_version_id;
  post := authz.lock_post_for_publishing(parent_post_id);
  if post.status <> 'approved' then raise exception 'invalid_status'; end if;
  if coalesce(cardinality(target_social_connection_ids), 0) = 0 then raise exception 'channel_not_allowed'; end if;

  for connection_id in select distinct unnest(target_social_connection_ids) order by 1 loop
    -- schedule_publication prueft alles je Kanal und setzt den Beitrag dabei auf 'scheduled'.
    update public.posts set status = 'approved' where id = post.id;
    perform public.schedule_publication(target_post_version_id, connection_id, coalesce(target_scheduled_for, now()));
  end loop;

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
    values (post.organization_id, auth.uid(), 'post.scheduled', 'posts', post.id, gen_random_uuid(),
      jsonb_build_object('postVersionId', target_post_version_id, 'socialConnectionIds', target_social_connection_ids, 'scheduledFor', coalesce(target_scheduled_for, now())));
end;
$$;
revoke all on function public.schedule_post_publications(uuid, uuid[], timestamptz) from public, anon;
grant execute on function public.schedule_post_publications(uuid, uuid[], timestamptz) to authenticated;

-- Neue Zeit fuer alles, was sicher noch nirgends steht: wartende und gescheiterte Kanaele.
create or replace function public.reschedule_post_publications(target_post_id uuid, target_scheduled_for timestamptz) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  post public.posts;
  new_time timestamptz := coalesce(target_scheduled_for, now());
  failed_connection_ids uuid[];
  connection_id uuid;
  moved_count integer;
begin
  post := authz.lock_post_for_publishing(target_post_id);
  if post.status not in ('scheduled', 'partially_published') then raise exception 'invalid_status'; end if;

  update public.publications set scheduled_for = new_time, schedule_revision = schedule_revision + 1
   where organization_id = post.organization_id and post_version_id = post.current_version_id and status = 'queued';
  get diagnostics moved_count = row_count;

  -- Ein gescheiterter Kanal geht denselben Weg wie beim ersten Mal, samt Medien-, Kanal- und
  -- Kontingentpruefung.
  with released as (
    update public.publications set status = 'cancelled'
     where organization_id = post.organization_id and post_version_id = post.current_version_id and status = 'failed'
    returning social_connection_id
  )
  select array_agg(social_connection_id order by social_connection_id) into failed_connection_ids from released;
  foreach connection_id in array coalesce(failed_connection_ids, '{}') loop
    update public.posts set status = 'approved' where id = post.id;
    perform public.schedule_publication(post.current_version_id, connection_id, new_time);
  end loop;
  if moved_count = 0 and failed_connection_ids is null then raise exception 'invalid_status'; end if;

  update public.posts set scheduled_for = new_time, updated_at = now() where id = post.id;
  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
    values (post.organization_id, auth.uid(), 'post.schedule_changed', 'posts', post.id, gen_random_uuid(), jsonb_build_object('scheduledFor', new_time));
end;
$$;
revoke all on function public.reschedule_post_publications(uuid, timestamptz) from public, anon;
grant execute on function public.reschedule_post_publications(uuid, timestamptz) to authenticated;

-- Hebt auf, was noch nicht gestartet ist, und liefert den Stand des Beitrags danach.
create or replace function public.cancel_post_publications(target_post_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  post public.posts;
begin
  post := authz.lock_post_for_publishing(target_post_id);
  update public.publications set status = 'cancelled'
   where organization_id = post.organization_id and post_version_id = post.current_version_id and status in ('queued', 'failed');
  if not found then raise exception 'invalid_status'; end if;
  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id)
    values (post.organization_id, auth.uid(), 'post.schedule_cancelled', 'posts', post.id, gen_random_uuid());
  return public.settle_post_publications(post.id);
end;
$$;
revoke all on function public.cancel_post_publications(uuid) from public, anon;
grant execute on function public.cancel_post_publications(uuid) to authenticated;

-- Wie in 2026122501, dazu: Startzeit unter der Sperre pruefen und den Beitrag nach einer Absage aus
-- allen Kanaelen ableiten.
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
    perform public.settle_post_publications(target.post_id);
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
       where id = target.post_id and status = 'scheduled'
         -- Steht der Beitrag schon auf einem anderen Kanal, geht er nicht mehr zurueck.
         and not exists (
           select 1 from public.publications other
            where other.organization_id = target.organization_id and other.post_version_id = target.post_version_id
              and other.status in ('uploading', 'processing', 'published', 'unknown', 'action_required')
         );
    end if;
    perform public.settle_post_publications(target.post_id);
    return refusal;
  end if;

  -- Die Zeit steht unter derselben Sperre wie das Aendern der Zeit: Wer sie gerade verschoben hat,
  -- dessen Beitrag startet nicht mehr zur alten.
  update public.publications set status = 'uploading'
   where id = target.id and status = 'queued' and (scheduled_for is null or scheduled_for <= now());
  if not found then
    if exists (select 1 from public.publications where id = target.id and status = 'queued') then
      return 'not_due_yet';
    end if;
    return 'invalid_status';
  end if;
  return 'claimed';
end;
$$;

commit;
