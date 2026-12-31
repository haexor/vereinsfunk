begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- 2026123107: Wer ausgetreten ist, bekommt ueber keine Einladung mehr einen Zugang.
set local role postgres;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', '{}', '{}', now(), now()
    from (values
      ('c2000000-0000-4000-8000-000000000001', 'owner@pgtap-left.local'),
      ('c2000000-0000-4000-8000-000000000002', 'lea@pgtap-left.local')) as account(id, email);
insert into public.organizations (id, name, slug) values
  ('c2000000-1000-4000-8000-000000000001', 'PGTAP Austritt', 'pgtap-austritt');
insert into public.organization_memberships (organization_id, user_id, role) values
  ('c2000000-1000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'organization_owner');
insert into public.directory_people (id, organization_id, first_name, last_name) values
  ('c2000000-2000-4000-8000-000000000001', 'c2000000-1000-4000-8000-000000000001', 'Lea', 'Geht'),
  ('c2000000-2000-4000-8000-000000000002', 'c2000000-1000-4000-8000-000000000001', 'Uwe', 'Weg');
update public.directory_people set status = 'left' where id = 'c2000000-2000-4000-8000-000000000002';

create function pg_temp.hash(token text) returns text language sql as $$ select encode(extensions.digest(token, 'sha256'), 'hex') $$;
create function pg_temp.invite(person uuid, address text, token text) returns uuid language sql as $$
  select (public.create_invitation('c2000000-1000-4000-8000-000000000001', null, null, address, 'organization_viewer', pg_temp.hash(token), person)).id
$$;
create function pg_temp.open_invitation() returns uuid language sql as $$
  select id from public.invitations where organization_id = 'c2000000-1000-4000-8000-000000000001' and email = 'lea@pgtap-left.local'
$$;
grant execute on function pg_temp.hash(text), pg_temp.invite(uuid, text, text), pg_temp.open_invitation() to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);

select throws_ok(
  $$select pg_temp.invite('c2000000-2000-4000-8000-000000000002', 'uwe@pgtap-left.local', 'uwe')$$,
  'P0001', 'directory_person_left', 'negative: a person who left cannot be invited');
select lives_ok(
  $$select pg_temp.invite('c2000000-2000-4000-8000-000000000001', 'lea@pgtap-left.local', 'lea')$$,
  'an active person can be invited');

set local role postgres;
update public.directory_people set status = 'left' where id = 'c2000000-2000-4000-8000-000000000001';
-- Sonst griffe vorher die Sperre "hoechstens einmal pro Stunde".
delete from public.invitation_send_counters where organization_id = 'c2000000-1000-4000-8000-000000000001';
set local role authenticated;

select throws_ok(
  $$select public.resend_invitation(pg_temp.open_invitation(), pg_temp.hash('lea2'))$$,
  'P0001', 'directory_person_left', 'negative: no resend once the person left');
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
select throws_ok(
  $$select public.accept_invitation('lea')$$,
  'P0001', 'directory_person_left', 'negative: an open invitation gives no access after the person left');
set local role postgres;
select is((select count(*)::integer from public.organization_memberships where user_id = 'c2000000-0000-4000-8000-000000000002'), 0,
  'negative: no membership was created');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000001', true);
select lives_ok(
  $$update public.invitations set revoked_at = now() where id = pg_temp.open_invitation()$$,
  'the open invitation can still be revoked');

set local role postgres;
select isnt((select revoked_at from public.invitations where email = 'lea@pgtap-left.local'), null, 'it is revoked');
update public.invitations set revoked_at = null where email = 'lea@pgtap-left.local';
update public.directory_people set status = 'active' where id = 'c2000000-2000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
select lives_ok($$select public.accept_invitation('lea')$$, 'after returning, the invitation works again');

select * from finish();
rollback;
