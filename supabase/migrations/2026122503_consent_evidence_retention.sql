-- Eine abgeloeste Einwilligung und ihre Nachfolgerin teilen sich dieselbe Nachweisdatei (POST
-- /v1/consents/:id/supersede uebernimmt evidence_bucket/evidence_path). Bisher zaehlte nur das Ende
-- der einzelnen Zeile: lief die alte aus, verschwand der Nachweis der noch gueltigen Nachfolgerin.
--
-- Massgeblich ist das Kettenende (superseded_by is null). Solange es gilt oder seine Frist laeuft,
-- haelt es die Datei; danach werden alle Zeilen mit diesem Pfad geliefert, auch eine unbefristete
-- abgeloeste, damit keine auf eine geloeschte Datei zeigt. Abgeloeste Zeilen halten die Datei
-- bewusst nicht -- sonst bliebe sie nach dem Widerruf der Nachfolgerin fuer immer liegen.
create or replace function public.select_expired_consent_evidence(target_organization_id uuid, cutoff timestamptz)
returns table(consent_record_id uuid, bucket_id text, object_path text)
language sql stable set search_path = public, pg_temp as $$
  with evidence as (
    select record.id, record.evidence_bucket, record.evidence_path, record.superseded_by,
      coalesce(record.revoked_at, record.valid_until) as ended_at
    from public.consent_records record
    where record.organization_id = target_organization_id
      and record.evidence_path like ('organizations/' || target_organization_id::text || '/%')
  ), expired_files as (
    select evidence.evidence_bucket, evidence.evidence_path
    from evidence
    group by evidence.evidence_bucket, evidence.evidence_path
    having bool_or(evidence.ended_at is not null and evidence.ended_at < cutoff)
      and not bool_or(evidence.superseded_by is null and (evidence.ended_at is null or evidence.ended_at >= cutoff))
  )
  select evidence.id, evidence.evidence_bucket, evidence.evidence_path
  from evidence
  join expired_files using (evidence_bucket, evidence_path);
$$;
revoke all on function public.select_expired_consent_evidence(uuid, timestamptz) from public;
grant execute on function public.select_expired_consent_evidence(uuid, timestamptz) to service_role;
