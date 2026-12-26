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
  failed_publication record;
  moved_count integer;
  is_channel_refused boolean := false;
begin
  post := authz.lock_post_for_publishing(target_post_id);
  if post.status not in ('scheduled', 'partially_published') then raise exception 'invalid_status'; end if;

  update public.publications set scheduled_for = new_time, schedule_revision = schedule_revision + 1
   where organization_id = post.organization_id and post_version_id = post.current_version_id and status = 'queued';
  get diagnostics moved_count = row_count;

  -- Ein gescheiterter Kanal geht denselben Weg wie beim ersten Mal, samt Medien-, Kanal- und
  -- Kontingentpruefung. Darf der Beitrag dort nicht mehr erscheinen, bleibt der Kanal gescheitert und
  -- haelt die anderen nicht auf.
  for failed_publication in
    select id, social_connection_id from public.publications
     where organization_id = post.organization_id and post_version_id = post.current_version_id and status = 'failed'
     order by social_connection_id
  loop
    begin
      update public.publications set status = 'cancelled' where id = failed_publication.id;
      update public.posts set status = 'approved' where id = post.id;
      perform public.schedule_publication(post.current_version_id, failed_publication.social_connection_id, new_time);
      moved_count := moved_count + 1;
    exception when raise_exception then
      if sqlerrm <> 'channel_not_allowed' then raise; end if;
      is_channel_refused := true;
    end;
  end loop;
  if moved_count = 0 then
    if is_channel_refused then raise exception 'channel_not_allowed'; end if;
    raise exception 'invalid_status';
  end if;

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

-- Darf auf diesem Kanal noch gesendet werden? Verbindung, Freigabe des Kanals und verantwortliche Person
-- wie in schedule_publication. Anders als dort zaehlt action_required nicht als Absage: Den Stand
-- bekommt ein Kanal schon sieben Tage vor Ablauf seines Zugangs, senden kann er dann noch.
create or replace function authz.channel_accepts_post(target_connection_id uuid, target_post_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.posts post
      join public.social_connections connection
        on connection.organization_id = post.organization_id and connection.id = target_connection_id
     where post.id = target_post_id
       and connection.status <> 'disconnected' and connection.archived_at is null
       and exists (
         select 1 from public.channel_scopes grant_row
          where grant_row.organization_id = post.organization_id and grant_row.social_connection_id = connection.id and grant_row.can_schedule
            and (
              grant_row.scope = 'organization'
              or (grant_row.scope = 'department' and grant_row.department_id = post.department_id)
              or (grant_row.scope = 'team' and post.team_id is not null and grant_row.team_id = post.team_id)
            )
       )
       and (
         connection.responsible_profile_id is not null
         or not exists (
           select 1 from public.policy_settings policy
            where policy.organization_id = post.organization_id and policy.scope = 'organization' and policy.require_channel_responsible
         )
       )
  );
$$;
revoke all on function authz.channel_accepts_post(uuid, uuid) from public, anon, authenticated;

-- Wie in 2026122501, dazu: Startzeit und Kanal unter der Sperre pruefen und den Beitrag nach einer Absage
-- aus allen Kanaelen ableiten.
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
  select publication.id, publication.organization_id, publication.post_version_id, publication.social_connection_id,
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
      -- Nach erneuter Freigabe derselben Fassung sind alle Kanaele wieder frei.
      if found then
        update public.publications set status = 'cancelled'
         where organization_id = target.organization_id and post_version_id = target.post_version_id and status = 'failed';
      end if;
    end if;
    perform public.settle_post_publications(target.post_id);
    return refusal;
  end if;

  -- Hier sendet der Worker, ohne dass noch jemand hinsieht. 'failed' statt 'cancelled', damit der Beitrag
  -- bei "Braucht dich" steht.
  if not authz.channel_accepts_post(target.social_connection_id, target.post_id) then
    update public.publications set status = 'failed'
     where id = target.id and status = 'queued' and (scheduled_for is null or scheduled_for <= now());
    if found then
      insert into public.publication_attempts (organization_id, publication_id, attempt_number, status, error_class)
        values (
          target.organization_id, target.id,
          (select coalesce(max(attempt.attempt_number), 0) + 1 from public.publication_attempts attempt where attempt.publication_id = target.id),
          'failed', 'channel_not_allowed'
        );
      perform public.settle_post_publications(target.post_id);
      return 'channel_not_allowed';
    end if;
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

-- Der Widerruf einer Einwilligung storniert wartende Kanaele (invalidate_approval_after_consent_revocation,
-- 2026080801). Davor sperren wir die Beitraege, in derselben Reihenfolge wie claim_publication_for_execution,
-- danach leiten wir ihren Stand neu ab. AFTER-Trigger feuern in der Reihenfolge ihrer Namen.
create or replace function public.settle_posts_for_consent_revocation() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  affected_post_id uuid;
begin
  for affected_post_id in
    select post.id from public.posts post
     where post.organization_id = new.organization_id and exists (
       select 1
         from public.face_regions face
         join public.media_derivatives derivative
           on derivative.organization_id = face.organization_id and derivative.media_asset_id = face.media_asset_id
         join public.post_media media
           on media.organization_id = derivative.organization_id and media.media_derivative_id = derivative.id
         join public.post_versions version
           on version.organization_id = media.organization_id and version.id = media.post_version_id
        where version.post_id = post.id and face.organization_id = new.organization_id and face.consent_record_id = new.id
     )
     order by post.id
       for update of post
  loop
    if tg_when = 'AFTER' then perform public.settle_post_publications(affected_post_id); end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.settle_posts_for_consent_revocation() from public, anon, authenticated;
create trigger lock_posts_before_consent_revocation before update on public.consent_records
  for each row when (new.revoked_at is not null and old.revoked_at is distinct from new.revoked_at)
  execute function public.settle_posts_for_consent_revocation();
create trigger settle_posts_after_consent_revocation after update on public.consent_records
  for each row when (new.revoked_at is not null and old.revoked_at is distinct from new.revoked_at)
  execute function public.settle_posts_for_consent_revocation();

commit;
