begin;

-- Mannschaft als Arbeitsbereich: wer nur eine Mannschaftsrolle hat, soll dort Beitraege mit Fotos
-- anlegen koennen. media_assets kannte bisher nur Verein und Abteilung, ein Upload liess sich der
-- Mannschaft also nicht zuordnen.
--
-- Rohe Medien bleiben privat (ADR-004): die Mannschaft sieht NICHT alle Medien der Abteilung und auch
-- nicht alle Uploads der Mannschaft, sondern nur
--   * die eigenen, solange die Person dort Beitraege anlegen darf, und
--   * die, die an einem Beitrag der Mannschaft haengen -- ebenfalls nur mit post.create, damit die
--     Rollen player und viewer keine Rohfotos sehen.
-- Fuer Abteilung und Verein aendert sich nichts.
alter table public.media_assets
  add column team_id uuid,
  add constraint media_assets_team_needs_department check (team_id is null or department_id is not null),
  add constraint media_assets_team_fkey foreign key (organization_id, department_id, team_id)
    references public.teams(organization_id, department_id, id) on delete set null (team_id);
create index media_assets_team_idx on public.media_assets (team_id, created_at desc) where team_id is not null;
create index media_derivatives_asset_idx on public.media_derivatives (media_asset_id);
create index post_media_derivative_idx on public.post_media (media_derivative_id);

-- security definer: post_media_select und derivatives_select verlangen eine Vereinsrolle.
create function authz.can_use_team_post_media(target_media_asset_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.media_derivatives derivative
      join public.post_media media
        on media.organization_id = derivative.organization_id and media.media_derivative_id = derivative.id
      join public.post_versions version
        on version.organization_id = media.organization_id and version.id = media.post_version_id
      join public.posts post
        on post.organization_id = version.organization_id and post.id = version.post_id
     where derivative.media_asset_id = target_media_asset_id
       and post.team_id is not null
       and authz.has_team_permission(post.team_id, 'post.create')
  );
$$;
revoke all on function authz.can_use_team_post_media(uuid) from public;
grant execute on function authz.can_use_team_post_media(uuid) to authenticated, service_role;

alter policy media_assets_select on public.media_assets using (
  authz.is_department_member(department_id)
  or (department_id is null and authz.is_organization_member(organization_id))
  or (team_id is not null and created_by = auth.uid() and authz.has_team_permission(team_id, 'post.create'))
  or authz.can_use_team_post_media(id)
);

-- Gesichter markieren und die Personen-Pruefung bestaetigen darf in der Mannschaft, wer dort
-- post.edit hat, und nur am eigenen Upload.
alter policy face_regions_select on public.face_regions using (
  exists (
    select 1 from public.media_assets asset
    where asset.id = media_asset_id
      and asset.organization_id = face_regions.organization_id
      and (
        authz.is_department_member(asset.department_id)
        or (asset.department_id is null and authz.is_organization_member(asset.organization_id))
        or (asset.team_id is not null and asset.created_by = auth.uid() and authz.has_team_permission(asset.team_id, 'post.edit'))
      )
  )
);
alter policy face_regions_write on public.face_regions using (
  exists (
    select 1 from public.media_assets asset
    where asset.id = media_asset_id
      and asset.organization_id = face_regions.organization_id
      and (
        authz.has_department_permission(asset.department_id, 'post.edit')
        or (asset.department_id is null and authz.has_organization_permission(asset.organization_id, 'post.edit'))
        or (asset.team_id is not null and asset.created_by = auth.uid() and authz.has_team_permission(asset.team_id, 'post.edit'))
      )
  )
) with check (
  exists (
    select 1 from public.media_assets asset
    where asset.id = media_asset_id
      and asset.organization_id = face_regions.organization_id
      and (
        authz.has_department_permission(asset.department_id, 'post.edit')
        or (asset.department_id is null and authz.has_organization_permission(asset.organization_id, 'post.edit'))
        or (asset.team_id is not null and asset.created_by = auth.uid() and authz.has_team_permission(asset.team_id, 'post.edit'))
      )
  )
);

-- Rumpf unveraendert aus 2026082504, ergaenzt um den Mannschaftszweig.
create or replace function public.confirm_media_people_review(
  target_asset_id uuid, faces_present boolean
) returns public.media_assets
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  asset public.media_assets;
  region_count integer;
  pending_count integer;
begin
  if auth.uid() is null then raise exception 'unauthenticated'; end if;
  select * into asset from public.media_assets where id = target_asset_id for update;
  if not found then raise exception 'not_found'; end if;
  if not (
    authz.has_department_permission(asset.department_id, 'post.edit')
    or (asset.department_id is null and authz.has_organization_permission(asset.organization_id, 'post.edit'))
    or (asset.team_id is not null and asset.created_by = auth.uid() and authz.has_team_permission(asset.team_id, 'post.edit'))
  ) then
    raise exception 'insufficient_permission';
  end if;
  select count(*), count(*) filter (where decision = 'pending')
    into region_count, pending_count
    from public.face_regions where media_asset_id = target_asset_id;
  if not faces_present and region_count > 0 then raise exception 'faces_present_mismatch'; end if;
  if faces_present and (region_count = 0 or pending_count > 0) then raise exception 'faces_incomplete'; end if;
  update public.media_assets set people_reviewed_at = now(), people_reviewed_by = auth.uid()
    where id = target_asset_id returning * into asset;
  return asset;
end;
$$;

-- Rumpf unveraendert aus 2026081303, ergaenzt um target_team. Neue Signatur, deshalb drop statt replace.
drop function public.reserve_storage_upload(uuid, uuid, uuid, text, text, text, bigint, uuid);
create function public.reserve_storage_upload(
  target_organization uuid, target_department uuid, target_asset_id uuid,
  target_bucket_id text, target_object_path text, target_mime_type text,
  announced_bytes bigint, target_created_by uuid, target_team uuid default null
) returns public.media_assets
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  effective record;
  department_limit_bytes bigint;
  organization_used bigint;
  department_used bigint;
  result public.media_assets;
begin
  perform pg_advisory_xact_lock(hashtextextended(target_organization::text, 2));

  -- Ohne jede organization_subscriptions-Zeile gilt weiterhin "keine Grenze aus diesem Paket"
  -- (siehe Migration 2026081302, Kommentar zu organization_subscriptions) -- dieselbe Ausnahme wie
  -- in enforce_structure_limit()/schedule_publication().
  if exists (select 1 from public.organization_subscriptions where organization_id = target_organization) then
    select storage_bytes into effective from public.effective_limits(target_organization);

    select storage_bytes into department_limit_bytes from public.storage_limits
     where organization_id = target_organization and scope = 'department' and department_id = target_department and team_id is null;

    -- Medien zaehlen weiter gegen Abteilung und Verein, auch mit team_id: storage_usage_bytes()
    -- rechnet sie auf Mannschaftsebene nicht an.
    if department_limit_bytes is not null then
      department_used := public.storage_usage_bytes(target_organization, target_department, null);
      if department_used + announced_bytes > department_limit_bytes then
        raise exception 'storage_limit_reached: department/%/%', department_limit_bytes, department_used;
      end if;
    end if;

    organization_used := public.storage_usage_bytes(target_organization, null, null);
    if organization_used + announced_bytes > effective.storage_bytes then
      raise exception 'storage_limit_reached: organization/%/%', effective.storage_bytes, organization_used;
    end if;
  end if;

  -- Reservierung als echte media_assets-Zeile, damit storage_usage_bytes() sie ab jetzt
  -- mitzaehlt. Ist-Groessen-Abgleich bei /complete und Verfall unvollstaendiger Reservierungen
  -- bleiben offen, bis Paket 001/002 eine echte Upload-Pipeline liefert (siehe Plan 021, Kontext).
  insert into public.media_assets (id, organization_id, department_id, team_id, bucket_id, object_path, mime_type, byte_size, upload_status, created_by)
  values (target_asset_id, target_organization, target_department, target_team, target_bucket_id, target_object_path, target_mime_type, announced_bytes, 'initiated', target_created_by)
  returning * into result;

  return result;
end;
$$;
revoke all on function public.reserve_storage_upload(uuid, uuid, uuid, text, text, text, bigint, uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_storage_upload(uuid, uuid, uuid, text, text, text, bigint, uuid, uuid) to service_role;

-- Rumpf unveraendert aus 2026082010, ergaenzt um p_team_id.
drop function public.create_photo_layout_media_asset(uuid, uuid, uuid, text, text, text, bigint, integer, integer, jsonb, jsonb);
create function public.create_photo_layout_media_asset(
  p_organization_id uuid,
  p_department_id uuid,
  p_actor_user_id uuid,
  p_object_path text,
  p_sha256 text,
  p_mime_type text,
  p_byte_size bigint,
  p_width integer,
  p_height integer,
  p_recipe jsonb,
  p_face_regions jsonb,
  p_team_id uuid default null
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  new_asset_id uuid;
  region jsonb;
begin
  -- on conflict do nothing statt eines gewoehnlichen insert: object_path traegt den Hash des
  -- Kompositionsergebnisses (Quellfotos + Preset sind fuer Sharp deterministisch), ein Retry nach
  -- einem Netzwerkfehler erzeugt also denselben Pfad. upload_status='ready'/scan_status='clean'
  -- sofort bei Anlage: die Bytes sind das eigene, gerade erst per Sharp erzeugte
  -- Kodierungsergebnis, keine ungeprueften Nutzer-Uploads (dieselbe Begruendung wie
  -- 2026081801 fuer den regulaeren Upload-Abschluss, hier sogar staerker -- kein fremder Inhalt).
  insert into public.media_assets (
    organization_id, department_id, team_id, bucket_id, object_path, mime_type, byte_size, sha256, width, height,
    upload_status, scan_status, structural_validation_status, created_by
  ) values (
    p_organization_id, p_department_id, p_team_id, 'rendered-media', p_object_path, p_mime_type, p_byte_size, p_sha256, p_width, p_height,
    'ready', 'clean', 'valid', p_actor_user_id
  )
  on conflict (bucket_id, object_path) do nothing
  returning id into new_asset_id;

  -- Ein Treffer auf den Conflict bedeutet: ein frueherer Aufruf mit identischen Bytes hat bereits
  -- vollstaendig committet (diese Funktion laeuft in einer Transaktion, ein Abbruch dazwischen
  -- haette die Zeile nie sichtbar gemacht) -- face_regions/people_reviewed_at also bereits gesetzt,
  -- ein zweiter Durchlauf wuerde sie nur doppeln.
  if new_asset_id is null then
    select id into new_asset_id from public.media_assets
      where bucket_id = 'rendered-media' and object_path = p_object_path and organization_id = p_organization_id;
    return new_asset_id;
  end if;

  for region in select * from jsonb_array_elements(p_face_regions)
  loop
    insert into public.face_regions (
      organization_id, media_asset_id, x, y, width, height, source, confidence, subject_kind, decision, consent_record_id, obscuring_style, revision, created_by
    ) values (
      p_organization_id, new_asset_id,
      (region->>'x')::numeric, (region->>'y')::numeric, (region->>'width')::numeric, (region->>'height')::numeric,
      region->>'source', (region->>'confidence')::numeric, region->>'subjectKind', region->>'decision',
      (region->>'consentRecordId')::uuid, region->>'obscuringStyle', 1, p_actor_user_id
    );
  end loop;

  -- Erst NACH den face_regions-Inserts setzen: face_regions_invalidate_people_review
  -- (2026081802) nullt people_reviewed_at bei jeder Aenderung an face_regions der Zeile --
  -- vorher gesetzt, waere es durch die Inserts oben sofort wieder zurueckgesetzt worden. Ein neu
  -- komponiertes Bild braucht keinen eigenen Durchlauf durch die Markier-UI: es zeigt ausschliesslich
  -- bereits geprueften Bildinhalt der Quellfotos, hier nur geometrisch neu zusammengesetzt.
  update public.media_assets set people_reviewed_at = now(), people_reviewed_by = p_actor_user_id where id = new_asset_id;

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, correlation_id, metadata)
    values (p_organization_id, p_actor_user_id, 'media_asset.photo_layout_composed', 'media_asset', new_asset_id, gen_random_uuid(), p_recipe);

  return new_asset_id;
end;
$$;
revoke all on function public.create_photo_layout_media_asset(uuid, uuid, uuid, text, text, text, bigint, integer, integer, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.create_photo_layout_media_asset(uuid, uuid, uuid, text, text, text, bigint, integer, integer, jsonb, jsonb, uuid) to service_role;

commit;
