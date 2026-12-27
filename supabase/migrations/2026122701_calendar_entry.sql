begin;

-- Plan 062 PR 2: Spiele und Termine von Hand eintragen.

-- 1. Trainer tragen fuer ihre eigene Mannschaft ein (Entscheidung 2026-12-27, abweichend von Paket
-- 019). Volle Funktionskopien aus 2026100802 und 2026101917, nur team_manager um fixture.manage und
-- event.manage erweitert (TS-Gegenstueck: packages/authorization).
create or replace function authz.has_team_permission(target_team_id uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.team_memberships membership
    where membership.team_id = target_team_id
      and membership.user_id = auth.uid()
      and (membership.expires_at is null or membership.expires_at > now())
      and case membership.role
        when 'team_manager' then permission = any(array['post.create','post.edit','post.submit','analytics.view','member.invite','member.remove','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage'])
        when 'contributor' then permission = any(array['post.create','post.submit'])
        when 'viewer' then permission = 'analytics.view'
        when 'player' then permission = 'training.view'
      end
  ) or exists (
    select 1 from public.teams team
    where team.id = target_team_id
      and authz.has_department_permission(team.department_id, permission)
  );
$$;

create or replace function authz.role_permissions(role text) returns text[]
language sql immutable set search_path = pg_catalog as $$
  select case role
    when 'organization_owner' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage']
    when 'organization_admin' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage']
    when 'social_manager' then array['post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','analytics.view']
    when 'billing_admin' then array['billing.manage','analytics.view']
    when 'organization_viewer' then array['analytics.view']
    when 'department_admin' then array['department.manage','member.invite','member.remove','team.manage','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage']
    when 'editor' then array['post.create','post.edit','post.submit','analytics.view']
    when 'approver' then array['post.approve','analytics.view']
    when 'contributor' then array['post.create','post.submit']
    when 'viewer' then array['analytics.view']
    when 'team_manager' then array['post.create','post.edit','post.submit','analytics.view','member.invite','member.remove','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage']
    when 'player' then array['training.view']
    else array[]::text[]
  end;
$$;

-- 2. Schluessel gegen doppeltes Anlegen: zweimal Tippen legt einen Eintrag an.
alter table public.fixtures add column idempotency_key text check (char_length(idempotency_key) between 1 and 200);
alter table public.club_events add column idempotency_key text check (char_length(idempotency_key) between 1 and 200);
create unique index fixtures_idempotency_unique on public.fixtures (organization_id, idempotency_key) where idempotency_key is not null;
create unique index club_events_idempotency_unique on public.club_events (organization_id, idempotency_key) where idempotency_key is not null;

-- 3. Eine Aenderung an Spiel oder Termin laesst auch die Freigabe eines Beitrags aus der
-- Textwerkstatt verfallen, nicht nur die einer Einreichung.
create or replace function public.invalidate_approvals_for_fixture_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.approval_requests
  set invalidated_at = now()
  where invalidated_at is null
    and post_id in (
      select post.id from public.posts post
      join public.submissions submission on submission.id = post.submission_id
      where submission.fixture_id = new.id
      union
      select session.post_id from public.composition_sessions session
      where session.fixture_id = new.id and session.post_id is not null
    );
  return new;
end;
$$;

create or replace function public.invalidate_approvals_for_club_event_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.approval_requests
  set invalidated_at = now()
  where invalidated_at is null
    and post_id in (
      select post.id from public.posts post
      join public.submissions submission on submission.id = post.submission_id
      where submission.club_event_id = new.id
      union
      select session.post_id from public.composition_sessions session
      where session.club_event_id = new.id and session.post_id is not null
    );
  return new;
end;
$$;

-- Der letzte Tag, "ganztaegig" und eine nachgetragene Anstosszeit sind ebenfalls Aenderungen.
drop trigger invalidate_approval_after_fixture_change on public.fixtures;
create trigger invalidate_approval_after_fixture_change after update on public.fixtures
  for each row when (
    old.kickoff_at is distinct from new.kickoff_at or old.kickoff_time_confirmed is distinct from new.kickoff_time_confirmed
    or old.opponent_name is distinct from new.opponent_name or old.is_home is distinct from new.is_home
    or old.venue_name is distinct from new.venue_name or old.status is distinct from new.status
    or old.home_score is distinct from new.home_score or old.away_score is distinct from new.away_score
  )
  execute function public.invalidate_approvals_for_fixture_change();
drop trigger invalidate_approval_after_club_event_change on public.club_events;
create trigger invalidate_approval_after_club_event_change after update on public.club_events
  for each row when (
    old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at
    or old.all_day is distinct from new.all_day or old.location_name is distinct from new.location_name
    or old.title is distinct from new.title or old.status is distinct from new.status
  )
  execute function public.invalidate_approvals_for_club_event_change();
commit;
