begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

set local role postgres;

-- Jede Kette besteht aus einer abgeloesten Einwilligung und ihrer Nachfolgerin mit derselben Datei.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '72000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@pgtap-evidence.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values
  ('72000000-1000-4000-8000-000000000001', 'PGTAP Nachweis Verein', 'pgtap-nachweis-verein'),
  ('72000000-1000-4000-8000-000000000002', 'PGTAP Nachweis Fremdverein', 'pgtap-nachweis-fremdverein');

create function pg_temp.evidence_chain(chain integer, original_until timestamptz, successor_until timestamptz, successor_revoked timestamptz) returns void language sql as $$
  insert into public.consent_records (id, organization_id, pseudonymous_subject_ref, scope, evidence_path, valid_from, valid_until, revoked_at, created_by)
  select ('72000000-1400-4000-8000-0000000000' || chain || '2')::uuid, '72000000-1000-4000-8000-000000000001', 'externe-person', 'Fotos',
    'organizations/72000000-1000-4000-8000-000000000001/consents/' || chain || '/nachweis', now() - interval '20 years', successor_until, successor_revoked, '72000000-0000-4000-8000-000000000001';
  insert into public.consent_records (id, organization_id, pseudonymous_subject_ref, scope, evidence_path, valid_from, valid_until, superseded_by, created_by)
  select ('72000000-1400-4000-8000-0000000000' || chain || '1')::uuid, '72000000-1000-4000-8000-000000000001', 'externe-person', 'Fotos',
    'organizations/72000000-1000-4000-8000-000000000001/consents/' || chain || '/nachweis', now() - interval '20 years', original_until,
    ('72000000-1400-4000-8000-0000000000' || chain || '2')::uuid, '72000000-0000-4000-8000-000000000001';
$$;
create function pg_temp.expired_ids(chain integer) returns integer language sql as $$
  select count(*)::integer
  from public.select_expired_consent_evidence('72000000-1000-4000-8000-000000000001', now() - interval '5 years')
  where object_path like '%/consents/' || chain || '/nachweis';
$$;

select pg_temp.evidence_chain(1, now() - interval '6 years', null, null);
select is(pg_temp.expired_ids(1), 0, 'an unlimited successor keeps the shared file although the superseded record ended before the cutoff');

select pg_temp.evidence_chain(2, now() - interval '6 years', now() - interval '1 year', null);
select is(pg_temp.expired_ids(2), 0, 'a successor whose retention period is still running keeps the shared file');

select pg_temp.evidence_chain(3, now() - interval '8 years', now() - interval '6 years', null);
select is(pg_temp.expired_ids(3), 2, 'once the end of the chain is past the cutoff, every record sharing the file is returned');

select pg_temp.evidence_chain(4, null, null, now() - interval '6 years');
select is(pg_temp.expired_ids(4), 2, 'an unlimited superseded record does not keep the file of a successor revoked before the cutoff');

select is((select count(*)::integer from public.select_expired_consent_evidence('72000000-1000-4000-8000-000000000002', now())), 0,
  'another organization never receives these files');

select is(has_function_privilege('authenticated', 'public.select_expired_consent_evidence(uuid, timestamptz)', 'execute'), false,
  'a signed-in user cannot call the function directly');

select * from finish();
rollback;
