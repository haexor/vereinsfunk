begin;

-- specs/007-matchspace-modul: matchspace.view, .manage, .delete (TS-Gegenstueck: packages/authorization).
-- Alle drei fuer Vereins- und Abteilungsleitung und Trainer, ansehen auch fuer Spieler. Volle
-- Funktionskopien aus 2026100802 und 2026122701. Keine Tabellen: Spiele liegen beim Matchspace-Dienst.

create or replace function authz.has_department_permission(target_department_id uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.department_memberships membership
    where membership.department_id = target_department_id
      and membership.user_id = auth.uid()
      and (membership.expires_at is null or membership.expires_at > now())
      and case membership.role
        when 'department_admin' then permission = any(array['department.manage','member.invite','member.remove','team.manage','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete'])
        when 'editor' then permission = any(array['post.create','post.edit','post.submit','analytics.view'])
        when 'approver' then permission = any(array['post.approve','analytics.view'])
        when 'contributor' then permission = any(array['post.create','post.submit'])
        when 'viewer' then permission = 'analytics.view'
      end
  ) or exists (
    select 1 from public.departments department
    where department.id = target_department_id
      and authz.has_organization_permission(department.organization_id, permission)
  );
$$;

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
        when 'team_manager' then permission = any(array['post.create','post.edit','post.submit','analytics.view','member.invite','member.remove','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage','matchspace.view','matchspace.manage','matchspace.delete'])
        when 'contributor' then permission = any(array['post.create','post.submit'])
        when 'viewer' then permission = 'analytics.view'
        when 'player' then permission = any(array['training.view','matchspace.view'])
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
    when 'organization_owner' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']
    when 'organization_admin' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']
    when 'social_manager' then array['post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','analytics.view']
    when 'billing_admin' then array['billing.manage','analytics.view']
    when 'organization_viewer' then array['analytics.view']
    when 'department_admin' then array['department.manage','member.invite','member.remove','team.manage','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete']
    when 'editor' then array['post.create','post.edit','post.submit','analytics.view']
    when 'approver' then array['post.approve','analytics.view']
    when 'contributor' then array['post.create','post.submit']
    when 'viewer' then array['analytics.view']
    when 'team_manager' then array['post.create','post.edit','post.submit','analytics.view','member.invite','member.remove','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage','matchspace.view','matchspace.manage','matchspace.delete']
    when 'player' then array['training.view','matchspace.view']
    else array[]::text[]
  end;
$$;

commit;
