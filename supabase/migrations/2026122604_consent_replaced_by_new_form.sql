-- Ein neu hinterlegtes Formular loest alle frueheren Papiererklaerungen einer Person ab
-- (POST /v1/consents). Bisher durfte eine Nachfolgerin nur eine Vorgaengerin haben; eindeutig bleibt
-- weiterhin, welche Fassung gilt, denn jede Zeile hat hoechstens eine Nachfolgerin.
drop index public.consent_records_superseded_unique;
create index consent_records_superseded_idx
  on public.consent_records (organization_id, superseded_by)
  where superseded_by is not null;

-- Wie 2026122503, dazu der Fall einer Nachfolgerin mit eigener Datei. Eine Datei haelt die letzte
-- Zeile, die sie nutzt: das Kettenende oder eine Zeile, deren Nachfolgerin eine andere Datei hat.
-- Letztere endet spaetestens mit der Abloesung, sonst bliebe ein unbefristetes Formular fuer immer.
create or replace function public.select_expired_consent_evidence(target_organization_id uuid, cutoff timestamptz)
returns table(consent_record_id uuid, bucket_id text, object_path text)
language sql stable set search_path = public, pg_temp as $$
  with evidence as (
    select record.id, record.evidence_bucket, record.evidence_path,
      successor.id is null or successor.evidence_path is distinct from record.evidence_path as is_last_use,
      case when successor.id is null or successor.evidence_path is not distinct from record.evidence_path
        then coalesce(record.revoked_at, record.valid_until)
        else coalesce(record.revoked_at, least(record.valid_until, successor.created_at))
      end as ended_at
    from public.consent_records record
    left join public.consent_records successor
      on successor.organization_id = record.organization_id and successor.id = record.superseded_by
    where record.organization_id = target_organization_id
      and record.evidence_path like ('organizations/' || target_organization_id::text || '/%')
  ), expired_files as (
    select evidence.evidence_bucket, evidence.evidence_path
    from evidence
    group by evidence.evidence_bucket, evidence.evidence_path
    having bool_or(evidence.ended_at is not null and evidence.ended_at < cutoff)
      and not bool_or(evidence.is_last_use and (evidence.ended_at is null or evidence.ended_at >= cutoff))
  )
  select evidence.id, evidence.evidence_bucket, evidence.evidence_path
  from evidence
  join expired_files using (evidence_bucket, evidence_path);
$$;
