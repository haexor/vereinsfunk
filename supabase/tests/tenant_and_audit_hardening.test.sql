begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- 2026122502: Spaltenrechte auf departments, Sichtbarkeit von Veroeffentlichungen unterhalb des
-- Vereins, kein direkter Zugriff auf rendered-media, unbefristete Inhaberschaft, Reihenfolge der
-- Audit-Kette und Speicherverbrauch ohne geloeschte Marken-Dateien.
-- Verein A mit Fussball (Mannschaft T1) und Handball, Verein B mit einer Abteilung.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'person1@pgtap-hardening.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'person2@pgtap-hardening.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'person3@pgtap-hardening.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'person4@pgtap-hardening.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'person5@pgtap-hardening.local', '', '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'person6@pgtap-hardening.local', '', '{}', '{}', now(), now());
insert into public.organizations (id, name, slug) values
  ('a3000000-1000-4000-8000-000000000001', 'PGTAP Haertung A', 'pgtap-haertung-a'),
  ('a3000000-1000-4000-8000-000000000002', 'PGTAP Haertung B', 'pgtap-haertung-b');
insert into public.departments (id, organization_id, name, slug) values
  ('a3000000-1100-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'Fussball', 'fussball'),
  ('a3000000-1100-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'Handball', 'handball'),
  ('a3000000-1100-4000-8000-000000000003', 'a3000000-1000-4000-8000-000000000001', 'Turnen', 'turnen'),
  ('a3000000-1100-4000-8000-000000000009', 'a3000000-1000-4000-8000-000000000002', 'Tennis', 'tennis');
insert into public.teams (id, organization_id, department_id, name) values
  ('a3000000-1200-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'Erste');
insert into public.organization_memberships (id, organization_id, user_id, role, expires_at) values
  ('a3000000-4000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'organization_owner', null),
  ('a3000000-4000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000006', 'organization_owner', now() - interval '1 day'),
  ('a3000000-4000-4000-8000-000000000003', 'a3000000-1000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000005', 'organization_owner', null),
  ('a3000000-4000-4000-8000-000000000004', 'a3000000-1000-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000001', 'organization_admin', null);
insert into public.department_memberships (organization_id, department_id, user_id, role) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000002', 'department_admin'),
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000002', 'a3000000-0000-4000-8000-000000000004', 'department_admin');
insert into public.team_memberships (organization_id, department_id, team_id, user_id, role) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'a3000000-1200-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000003', 'team_manager');

-- Ein Beitrag der Mannschaft, einer der Abteilung ohne Mannschaft.
insert into public.posts (id, organization_id, department_id, team_id, status, created_by) values
  ('a3000000-2000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', 'a3000000-1200-4000-8000-000000000001', 'scheduled', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-2000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-1100-4000-8000-000000000001', null, 'scheduled', 'a3000000-0000-4000-8000-000000000001');
insert into public.post_versions (id, organization_id, post_id, version_number, source_facts_snapshot, effective_config_snapshot, created_by_type, created_by_user_id) values
  ('a3000000-3000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000001', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-3000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-2000-4000-8000-000000000002', 1, '{}', '{}', 'user', 'a3000000-0000-4000-8000-000000000001');
insert into public.social_connections (id, organization_id, platform, external_account_id, display_name, owner_scope) values
  ('a3000000-8000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'instagram', 'ext-hardening', 'Verein Instagram', 'organization');
insert into public.publications (id, organization_id, post_version_id, social_connection_id, platform, idempotency_key) values
  ('a3000000-6000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000001', 'a3000000-8000-4000-8000-000000000001', 'instagram', 'pgtap-hardening-1'),
  ('a3000000-6000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'a3000000-3000-4000-8000-000000000002', 'a3000000-8000-4000-8000-000000000001', 'instagram', 'pgtap-hardening-2');
insert into public.publication_attempts (organization_id, publication_id, attempt_number, status) values
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-6000-4000-8000-000000000001', 1, 'failed'),
  ('a3000000-1000-4000-8000-000000000001', 'a3000000-6000-4000-8000-000000000002', 1, 'failed');

-- Abteilungen: die Leitung darf umbenennen, aber weder den Verein noch die Adresse aendern.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000002', true);
select lives_ok(
  $$update public.departments set name = 'Fußball', archived_at = null where id = 'a3000000-1100-4000-8000-000000000001'$$,
  'a department admin can still rename the department'
);
select throws_ok(
  $$update public.departments set slug = 'anders' where id = 'a3000000-1100-4000-8000-000000000001'$$,
  '42501', null, 'the slug is not writable for clients'
);

-- Dieselbe Person leitet A und verwaltet B: die Zeilenregel allein liesse den Umzug zu.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000001', true);
select throws_ok(
  $$update public.departments set organization_id = 'a3000000-1000-4000-8000-000000000002' where id = 'a3000000-1100-4000-8000-000000000003'$$,
  '42501', null, 'a department cannot be moved to another club'
);

-- Veroeffentlichungen samt Versuchen: sichtbar fuer Verein, Abteilung und Mannschaft des Beitrags.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000001', true);
select is(
  (select row((select count(*) from public.publications), (select count(*) from public.publication_attempts))::text),
  '(2,2)', 'an organization member sees all publications and attempts'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000002', true);
select is(
  (select row((select count(*) from public.publications), (select count(*) from public.publication_attempts))::text),
  '(2,2)', 'a department admin sees the publications and attempts of the department'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000003', true);
select is(
  (select row((select count(*) from public.publications), (select count(*) from public.publication_attempts))::text),
  '(1,1)', 'a team manager sees those of the own team only'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000004', true);
select is(
  (select row((select count(*) from public.publications), (select count(*) from public.publication_attempts))::text),
  '(0,0)', 'another department of the same club sees none, although scheduled posts are visible club-wide'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000005', true);
select is(
  (select row((select count(*) from public.publications), (select count(*) from public.publication_attempts))::text),
  '(0,0)', 'another club sees none'
);

-- Speicher: Marken-Dateien bleiben direkt lesbar, gerenderte Medien nicht.
set local role postgres;
insert into storage.objects (bucket_id, name) values
  ('rendered-media', 'organizations/a3000000-1000-4000-8000-000000000001/departments/a3000000-1100-4000-8000-000000000001/pass-through.jpg'),
  ('brand-assets', 'organizations/a3000000-1000-4000-8000-000000000001/brand/organization/logo.png');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000004', true);
select results_eq(
  $$select bucket_id from storage.objects where name like 'organizations/a3000000-1000-4000-8000-000000000001/%'$$,
  array['brand-assets'], 'a club member reads brand assets but no rendered media directly'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000005', true);
select is(
  (select count(*)::integer from storage.objects where name like 'organizations/a3000000-1000-4000-8000-000000000001/%'),
  0, 'another club reads neither'
);

-- Inhaberschaft: weder eine abgelaufene noch eine befristete zweite Inhaberschaft zaehlt.
set local role postgres;
select throws_ok(
  $$delete from public.organization_memberships where id = 'a3000000-4000-4000-8000-000000000001'$$,
  'P0001', 'the last organization_owner cannot be removed', 'an expired second owner does not allow removing the active one'
);
update public.organization_memberships set expires_at = now() + interval '7 days' where id = 'a3000000-4000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a3000000-0000-4000-8000-000000000001', true);
select throws_ok(
  $$select public.set_membership_expiry('organization', 'a3000000-4000-4000-8000-000000000001', now() + interval '30 days')$$,
  'P0001', 'the last organization_owner cannot be removed', 'a time-limited second owner does not allow limiting the permanent one'
);
set local role postgres;
select lives_ok(
  $$delete from public.organization_memberships where id = 'a3000000-4000-4000-8000-000000000002'$$,
  'the time-limited owner can be removed while a permanent one remains'
);

-- Audit-Kette: die zweite Zeile traegt eine Nummer, die vor der ersten gezogen wurde -- der Fall
-- zweier gleichzeitiger Transaktionen, in einer Sitzung nachgestellt.
delete from public.audit_events where organization_id = 'a3000000-1000-4000-8000-000000000002';
select nextval('public.audit_events_chain_seq_seq') as early_seq \gset
set local role service_role;
insert into public.audit_events (organization_id, action, entity_type, correlation_id) values ('a3000000-1000-4000-8000-000000000002', 'test.first', 'test', gen_random_uuid());
insert into public.audit_events (organization_id, action, entity_type, correlation_id, chain_seq) overriding system value
  values ('a3000000-1000-4000-8000-000000000002', 'test.second', 'test', gen_random_uuid(), :early_seq);
set local role postgres;
select is(
  (select row(checked_count, tampered_count, unlinked_count)::text from public.verify_audit_chain('a3000000-1000-4000-8000-000000000002')),
  '(2,0,0)', 'the chain order follows the lock, not the moment the number was drawn'
);

-- Speicherverbrauch: eine geloeschte Marken-Datei zaehlt nicht mehr, eine abgeloeste weiterhin.
insert into public.brand_assets (id, organization_id, kind, object_path, mime_type, byte_size, sha256, status, created_by) values
  ('a3000000-9000-4000-8000-000000000001', 'a3000000-1000-4000-8000-000000000001', 'logo_mark', 'organizations/a/brand/one.png', 'image/png', 100, repeat('1', 64), 'ready', 'a3000000-0000-4000-8000-000000000001'),
  ('a3000000-9000-4000-8000-000000000002', 'a3000000-1000-4000-8000-000000000001', 'logo_mark', 'organizations/a/brand/two.png', 'image/png', 20, repeat('2', 64), 'replaced', 'a3000000-0000-4000-8000-000000000001');
select public.delete_brand_asset_if_unused('a3000000-9000-4000-8000-000000000001');
select is(public.storage_usage_bytes('a3000000-1000-4000-8000-000000000001'), 20::bigint, 'storage_usage_bytes ignores a deleted brand asset');
select is(
  (select brand_assets from public.storage_usage_breakdown('a3000000-1000-4000-8000-000000000001')),
  20::bigint, 'storage_usage_breakdown ignores it as well'
);

select * from finish();
rollback;
