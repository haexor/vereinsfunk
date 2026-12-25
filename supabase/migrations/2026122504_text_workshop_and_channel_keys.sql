begin;

-- Bei einem zusammengesetzten Fremdschluessel leert "on delete set null" ohne Spaltenliste ALLE
-- Schluesselspalten, also auch organization_id (not null) -- das Loeschen eines Beitrags oder
-- Stilprofils, das eine Werkstatt-Sitzung verwendet hat, scheiterte deshalb immer.
alter table public.composition_sessions
  drop constraint composition_sessions_organization_id_post_id_fkey,
  add constraint composition_sessions_organization_id_post_id_fkey
    foreign key (organization_id, post_id) references public.posts (organization_id, id) on delete set null (post_id),
  drop constraint composition_sessions_organization_id_style_profile_id_fkey,
  add constraint composition_sessions_organization_id_style_profile_id_fkey
    foreign key (organization_id, style_profile_id) references public.content_style_profiles (organization_id, id) on delete set null (style_profile_id);

alter table public.post_generation_provenance
  drop constraint post_generation_provenance_organization_id_composition_ses_fkey,
  add constraint post_generation_provenance_organization_id_composition_ses_fkey
    foreign key (organization_id, composition_session_id) references public.composition_sessions (organization_id, id) on delete set null (composition_session_id),
  drop constraint post_generation_provenance_organization_id_generation_cand_fkey,
  add constraint post_generation_provenance_organization_id_generation_cand_fkey
    foreign key (organization_id, generation_candidate_id) references public.generation_candidates (organization_id, id) on delete set null (generation_candidate_id);

-- "on delete restrict" hielt jeden uebernommenen Beitrag dauerhaft fest.
alter table public.generation_candidates
  drop constraint generation_candidates_organization_id_accepted_post_versio_fkey,
  add constraint generation_candidates_organization_id_accepted_post_versio_fkey
    foreign key (organization_id, accepted_post_version_id) references public.post_versions (organization_id, id) on delete set null (accepted_post_version_id);

create or replace function public.delete_post_if_deletable(target_post_id uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  target record;
  deleted_id uuid;
begin
  select status into target from public.posts where id = target_post_id for update;

  if not found then
    return null;
  end if;

  if target.status not in ('draft', 'facts_required', 'generating', 'draft_ready', 'changes_requested') then
    raise exception 'post_not_deletable: %', target.status;
  end if;
  -- Auch ein wieder bearbeitbarer Beitrag bleibt als Nachweis stehen, sobald er in der Freigabe oder
  -- eingeplant war. Die Fremdschluessel hielten ihn ohnehin fest, aber als unerwarteter Fehler.
  if exists (select 1 from public.approval_requests request where request.post_id = target_post_id)
    or exists (
      select 1 from public.publications publication
        join public.post_versions version
          on version.organization_id = publication.organization_id and version.id = publication.post_version_id
       where version.post_id = target_post_id
    ) then
    raise exception 'post_not_deletable: has_history';
  end if;

  -- Ein 'accepted' ohne Beitragsversion waere eine Sackgasse: dieselbe Eingabe fuehrt wieder zu
  -- diesem Textvorschlag, und accept_text_generation_candidate liefert dafuer keine Version mehr.
  update public.generation_candidates candidate
    set status = 'ready', accepted_post_version_id = null, updated_at = now()
    from public.post_versions version
    where version.post_id = target_post_id
      and candidate.organization_id = version.organization_id
      and candidate.accepted_post_version_id = version.id;

  delete from public.posts where id = target_post_id returning id into deleted_id;

  return deleted_id;
end;
$$;

-- Ein archivierter Kanal behaelt seine Zeile als Nachweis, darf aber nicht verhindern, dass dasselbe
-- Konto spaeter erneut verbunden wird (wie bereits social_connections_website_url_unique).
alter table public.social_connections
  drop constraint social_connections_organization_id_platform_external_accoun_key;
create unique index social_connections_active_account_unique
  on public.social_connections (organization_id, platform, external_account_id)
  where archived_at is null;

commit;
