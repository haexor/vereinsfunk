begin;

-- Auftraege, deren Worker abgestuerzt ist oder waehrend der Zustellung die Datenbank nicht erreichte,
-- blieben fuer immer offen: Hatchets Wiederholungen sind nach Sekunden aufgebraucht, der Lease haelt
-- zwei Minuten, und danach fasst niemand die Zeile mehr an.

create or replace function public.start_brand_website_analysis(
  p_organization_id uuid, p_website_url text, p_requested_by uuid, p_department_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  job_row public.brand_website_analysis_jobs%rowtype;
  carrier_department_id uuid;
  next_revision integer;
  v_correlation_id uuid := gen_random_uuid();
begin
  if not exists (
    select 1 from public.organization_memberships membership
      where membership.organization_id = p_organization_id and membership.user_id = p_requested_by
        and (membership.expires_at is null or membership.expires_at > now())
    union all
    select 1 from public.department_memberships membership
      where membership.organization_id = p_organization_id and membership.user_id = p_requested_by
        and (membership.expires_at is null or membership.expires_at > now())
    union all
    select 1 from public.team_memberships membership
      where membership.organization_id = p_organization_id and membership.user_id = p_requested_by
        and (membership.expires_at is null or membership.expires_at > now())
  ) then raise exception 'requested_by_not_organization_member'; end if;

  if p_department_id is not null and not exists (
    select 1 from public.departments where id = p_department_id and organization_id = p_organization_id
  ) then raise exception 'department_not_in_organization'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || ':' || coalesce(p_department_id::text, 'org'), 0));

  if p_department_id is null then
    select * into job_row from public.brand_website_analysis_jobs where organization_id = p_organization_id and department_id is null for update;
  else
    select * into job_row from public.brand_website_analysis_jobs where department_id = p_department_id for update;
  end if;
  -- Ein Lauf ohne Lebenszeichen blockiert nicht mehr: stirbt der Worker mitten im Lauf, setzt niemand
  -- den Job je auf 'failed'. Die neue Revision macht einen verspaeteten alten Lauf wirkungslos.
  if found and job_row.status in ('pending', 'running') and (
    job_row.updated_at > now() - interval '15 minutes'
    or exists (
      select 1 from public.workflow_runs run
        where run.organization_id = p_organization_id and run.workflow_name = 'analyze-website-branding'
          and run.entity_id = job_row.id and run.source_revision = job_row.revision
          and run.technical_status = 'running' and run.worker_lease_until > now()
    )
  ) then raise exception 'analysis_in_progress'; end if;

  if p_department_id is not null then
    carrier_department_id := p_department_id;
  else
    select id into carrier_department_id from public.departments
      where organization_id = p_organization_id order by created_at asc limit 1;
    if carrier_department_id is null then raise exception 'organization_has_no_department'; end if;
  end if;

  next_revision := coalesce(job_row.revision, 0) + 1;
  if p_department_id is null then
    insert into public.brand_website_analysis_jobs (organization_id, department_id, website_url, status, revision, requested_by, result, error_reason)
    values (p_organization_id, null, p_website_url, 'pending', next_revision, p_requested_by, null, null)
    on conflict (organization_id) where department_id is null do update set
      website_url = excluded.website_url, status = 'pending', revision = excluded.revision,
      requested_by = excluded.requested_by, result = null, error_reason = null, updated_at = now()
    returning * into job_row;
  else
    insert into public.brand_website_analysis_jobs (organization_id, department_id, website_url, status, revision, requested_by, result, error_reason)
    values (p_organization_id, p_department_id, p_website_url, 'pending', next_revision, p_requested_by, null, null)
    on conflict (department_id) where department_id is not null do update set
      website_url = excluded.website_url, status = 'pending', revision = excluded.revision,
      requested_by = excluded.requested_by, result = null, error_reason = null, updated_at = now()
    returning * into job_row;
  end if;

  insert into public.workflow_outbox (
    organization_id, department_id, workflow_name, entity_id, source_revision, purpose, correlation_id, payload
  ) values (
    p_organization_id, carrier_department_id, 'analyze-website-branding', job_row.id, job_row.revision, 'default', v_correlation_id,
    jsonb_build_object(
      'entityId', job_row.id, 'organizationId', p_organization_id, 'departmentId', carrier_department_id,
      'departmentConcurrencyKey', coalesce(p_department_id::text, 'org'),
      'correlationId', v_correlation_id, 'sourceRevision', job_row.revision, 'purpose', 'default',
      'idempotencyKey', job_row.id::text || ':' || job_row.revision::text
    )
  );
  return jsonb_build_object('jobId', job_row.id);
end;
$$;

create or replace function public.claim_pending_vision_provider_comparison_run()
returns table(id uuid, website_url text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_id uuid;
  claimed_url text;
begin
  -- Abschliessen statt erneut ausfuehren: eine Seite, die den Worker zum Absturz bringt, risse ihn
  -- sonst alle 15 Minuten wieder mit. Ein Tick laeuft hoechstens zehn Minuten.
  update public.vision_provider_comparison_runs r
    set status = 'failed', error_reason = 'website_analysis_failed', updated_at = now()
    where r.status = 'running' and r.updated_at < now() - interval '15 minutes';

  select r.id, r.website_url into claimed_id, claimed_url
    from public.vision_provider_comparison_runs r
    where r.status = 'pending'
    order by r.created_at
    for update skip locked
    limit 1;
  if claimed_id is null then
    return;
  end if;
  update public.vision_provider_comparison_runs set status = 'running', updated_at = now() where vision_provider_comparison_runs.id = claimed_id;
  id := claimed_id; website_url := claimed_url;
  return next;
end;
$$;

create or replace function public.claim_stalled_generation_candidates(p_limit integer default 20)
returns table (id uuid, composition_session_id uuid, organization_id uuid, generation_intent text, revision_instruction text, generation_lease_token uuid, round_input_hash text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100' using errcode = '22023'; end if;
  return query with claimable as (
    select c.id from public.generation_candidates c
    where (
      (c.status = 'generating' and c.updated_at < now() - interval '15 minutes')
      -- 'pending' ist verwaist, wenn alle Zustellversuche scheiterten, bevor der Worker den Kandidaten
      -- uebernehmen konnte. Massgeblich ist der Versandzeitpunkt: vor dem Versand holt ihn die Outbox
      -- noch ab, und die Stunde laesst Hatchets eigener Warteschlange Zeit.
      or (c.status = 'pending' and c.updated_at < now() - interval '60 minutes' and exists (
        select 1 from public.workflow_outbox o
          where o.organization_id = c.organization_id and o.workflow_name = 'generate-text-post'
            and o.entity_id = c.composition_session_id and o.payload->>'candidateId' = c.id::text
            and o.status = 'dispatched' and o.dispatched_at < now() - interval '60 minutes'
      ))
    ) and not exists (
      select 1 from public.workflow_runs r
        where r.organization_id = c.organization_id and r.workflow_name = 'generate-text-post'
          and r.entity_id = c.composition_session_id and r.purpose = c.generation_intent || ':' || c.id::text
          and r.technical_status = 'running' and r.worker_lease_until > now()
    )
    order by c.updated_at for update of c skip locked limit p_limit
  )
  -- Auch 'pending' wird zu 'generating': eine verspaetete Zustellung kann den Kandidaten dann nicht
  -- mehr uebernehmen, und finalize_stalled_generation_recovery schliesst ihn ueber den Lease ab.
  update public.generation_candidates c set status = 'generating', generation_lease_token = gen_random_uuid(), updated_at = now()
  from claimable where c.id = claimable.id
  returning c.id, c.composition_session_id, c.organization_id, c.generation_intent, c.revision_instruction, c.generation_lease_token, c.round_input_hash;
end;
$$;

revoke all on function public.start_brand_website_analysis(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.claim_pending_vision_provider_comparison_run() from public, anon, authenticated;
revoke all on function public.claim_stalled_generation_candidates(integer) from public, anon, authenticated;
grant execute on function public.start_brand_website_analysis(uuid, text, uuid, uuid) to service_role;
grant execute on function public.claim_pending_vision_provider_comparison_run() to service_role;
grant execute on function public.claim_stalled_generation_candidates(integer) to service_role;

commit;
