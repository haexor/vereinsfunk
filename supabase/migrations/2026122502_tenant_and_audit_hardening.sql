begin;

-- 1. Abteilungen: departments_update prueft nur department.manage auf die Zeile. Mit dem
-- vollen UPDATE-Recht liess sich darueber auch organization_id, id oder slug aendern -- eine Abteilung
-- wanderte so in einen anderen Verein. Dieselben Spalten wie bei teams, die API schreibt nur diese.
revoke update on public.departments from authenticated;
grant update (name, archived_at) on public.departments to authenticated;

-- 2. Veroeffentlichungen: is_organization_member sah nur Vereinsrollen. Eine Abteilungsleitung durfte
-- einplanen und ausfuehren, fand die Veroeffentlichung danach aber nicht. Beitraege ohne Abteilung
-- bleiben bei der Vereinsrolle: is_department_member(null) und has_team_membership(null) sind false.
alter policy publications_select on public.publications using (
  authz.is_organization_member(organization_id)
  or exists (
    select 1 from public.post_versions version
      join public.posts post on post.organization_id = version.organization_id and post.id = version.post_id
     where version.organization_id = publications.organization_id
       and version.id = publications.post_version_id
       and (authz.is_department_member(post.department_id) or authz.has_team_membership(post.team_id))
  )
);
-- Die Unterabfrage laeuft unter publications_select, ein Versuch ist also genau dann sichtbar, wenn es
-- seine Veroeffentlichung ist.
alter policy publication_attempts_select on public.publication_attempts using (
  exists (
    select 1 from public.publications publication
     where publication.organization_id = publication_attempts.organization_id
       and publication.id = publication_attempts.publication_id
  )
);

-- 3. rendered-media enthaelt auch unveraenderte Kopien von Rohmedien (pass-through) und war fuer jedes
-- Mitglied des Vereins lesbar, abteilungsuebergreifend. Signiert wird dieser Bucket ausschliesslich
-- ueber den Service-Client der API; der Browser liest direkt nur brand-assets.
alter policy storage_read_own_organization on storage.objects using (
  bucket_id = 'brand-assets'
  and (storage.foldername(name))[1] = 'organizations'
  and authz.is_any_member_of_organization(((storage.foldername(name))[2])::uuid)
);

-- 4. Ein Verein behaelt immer eine unbefristete Inhaberschaft. Bisher zaehlte beim Entfernen auch eine
-- laengst abgelaufene, und beim Befristen auch eine, die selbst befristet war und spaeter auslief.

create or replace function public.prevent_last_owner_removal() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if old.role = 'organization_owner' and (
    select count(*) from public.organization_memberships
    where organization_id = old.organization_id and role = 'organization_owner' and id <> old.id
      and expires_at is null
  ) = 0 then
    raise exception 'the last organization_owner cannot be removed';
  end if;
  return old;
end; $$;

create or replace function public.set_membership_expiry(
  target_scope text, target_membership_id uuid, target_expires_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  member_organization_id uuid;
  member_department_id uuid;
  member_team_id uuid;
  member_role text;
begin
  if target_scope = 'organization' then
    select organization_id, role::text into member_organization_id, member_role
      from public.organization_memberships where id = target_membership_id for update;
  elsif target_scope = 'department' then
    select organization_id, department_id, role::text into member_organization_id, member_department_id, member_role
      from public.department_memberships where id = target_membership_id for update;
  elsif target_scope = 'team' then
    select organization_id, department_id, team_id, role::text into member_organization_id, member_department_id, member_team_id, member_role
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
  if not authz.can_remove_role(member_organization_id, member_department_id, member_team_id, member_role) then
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
$$;

-- 5. chain_seq wurde vor dem Trigger gezogen, also vor der Sperre: zwei gleichzeitige Transaktionen
-- konnten die Reihenfolge der Nummern gegenueber der Verkettung vertauschen, und verify_audit_chain
-- meldete eine unversehrte Kette als unterbrochen. Bestehende Zeilen und Hashes bleiben unveraendert.
-- Der Trigger laeuft mit den Rechten der einfuegenden Rolle, daher das Recht auf die Sequenz.
grant usage on sequence public.audit_events_chain_seq_seq to service_role;

create or replace function public.compute_audit_event_hash() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  previous_hash text;
  canonical text;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text, 0));
  new.chain_seq := nextval('public.audit_events_chain_seq_seq');

  select hash into previous_hash from public.audit_events
    where organization_id = new.organization_id
    order by chain_seq desc
    limit 1;

  -- extract(epoch from ...) statt created_at::text: Letzteres rendert abhaengig von der
  -- TimeZone/DateStyle-Einstellung der jeweiligen Datenbanksitzung (gefunden im eigenen Review) --
  -- eine Kette, die mit einer anderen Sitzungs-TimeZone nachgerechnet wird, haette sonst einen
  -- falschen Manipulationsalarm fuer die gesamte Historie geworfen, ohne dass etwas manipuliert war.
  canonical := new.id::text || '|' || new.organization_id::text || '|' || coalesce(new.actor_user_id::text, '') || '|'
    || new.action || '|' || new.entity_type || '|' || coalesce(new.entity_id::text, '') || '|'
    || new.correlation_id::text || '|' || new.metadata::text || '|' || extract(epoch from new.created_at)::text;

  new.prev_hash := previous_hash;
  new.hash := encode(extensions.digest(coalesce(previous_hash, '') || canonical, 'sha256'), 'hex');
  return new;
end;
$$;

-- 6. Geloeschte Marken-Dateien belegen keinen Speicher mehr: DELETE /v1/brand/assets/:id entfernt mit der
-- Zeile auch die Dateien.

create or replace function public.storage_usage_bytes(
  target_organization uuid, target_department uuid default null, target_team uuid default null
) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select sum(asset.byte_size) from public.media_assets asset
     where asset.organization_id = target_organization
       and target_team is null
       and (target_department is null or asset.department_id = target_department)
       and asset.upload_status <> 'deleted'
  ), 0)
  + coalesce((
    select sum(derivative.byte_size)
      from public.media_derivatives derivative
      join public.media_assets asset
        on asset.organization_id = derivative.organization_id and asset.id = derivative.media_asset_id
     where derivative.organization_id = target_organization
       and target_team is null
       and (target_department is null or asset.department_id = target_department)
       and asset.upload_status <> 'deleted'
  ), 0)
  + coalesce((
    select sum(brand.byte_size) from public.brand_assets brand
     where brand.organization_id = target_organization
       and brand.status <> 'deleted'
       and (target_department is null or brand.department_id = target_department)
       and (target_team is null or brand.team_id = target_team)
  ), 0)
  + coalesce((
    select sum(photo.size_bytes)
      from public.playerboard_training_photos photo
      join public.playerboard_trainings training
        on training.organization_id = photo.organization_id and training.id = photo.training_id
     where photo.organization_id = target_organization
       and (target_department is null or training.department_id = target_department)
       and (target_team is null or training.team_id = target_team)
  ), 0);
$$;

create or replace function public.storage_usage_breakdown(
  target_organization uuid, target_department uuid default null, target_team uuid default null
) returns table (own_uploads bigint, rendered_media bigint, brand_assets bigint, training_photos bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    coalesce((
      select sum(asset.byte_size) from public.media_assets asset
       where asset.organization_id = target_organization
         and target_team is null
         and (target_department is null or asset.department_id = target_department)
         and asset.upload_status <> 'deleted'
    ), 0),
    coalesce((
      select sum(derivative.byte_size)
        from public.media_derivatives derivative
        join public.media_assets asset
          on asset.organization_id = derivative.organization_id and asset.id = derivative.media_asset_id
       where derivative.organization_id = target_organization
         and target_team is null
         and (target_department is null or asset.department_id = target_department)
         and asset.upload_status <> 'deleted'
    ), 0),
    coalesce((
      select sum(brand.byte_size) from public.brand_assets brand
       where brand.organization_id = target_organization
         and brand.status <> 'deleted'
         and (target_department is null or brand.department_id = target_department)
         and (target_team is null or brand.team_id = target_team)
    ), 0),
    coalesce((
      select sum(photo.size_bytes)
        from public.playerboard_training_photos photo
        join public.playerboard_trainings training
          on training.organization_id = photo.organization_id and training.id = photo.training_id
       where photo.organization_id = target_organization
         and (target_department is null or training.department_id = target_department)
         and (target_team is null or training.team_id = target_team)
    ), 0);
$$;

commit;
