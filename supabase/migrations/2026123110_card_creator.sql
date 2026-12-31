begin;

-- specs/012-card-creator: Rechte card.view und card.manage (TS-Gegenstueck: packages/authorization),
-- Tabellen und Ablage der Karten. Volle Funktionskopie aus 2026123002.
CREATE OR REPLACE FUNCTION authz.role_permissions(role text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
  select case role
    when 'organization_owner' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','billing.manage','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite','card.view','card.manage']
    when 'organization_admin' then array['organization.manage','department.manage','team.manage','member.invite','member.remove','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite','card.view','card.manage']
    when 'social_manager' then array['post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','analytics.view']
    when 'billing_admin' then array['billing.manage','analytics.view']
    when 'organization_viewer' then array['analytics.view']
    when 'department_admin' then array['department.manage','member.invite','member.remove','team.manage','post.create','post.edit','post.submit','post.approve','post.publish','social_account.manage','brand.manage','analytics.view','directory.read','integration.manage','fixture.manage','event.manage','consent.manage','training.view','training.manage','playerboard.manage','matchspace.view','matchspace.manage','matchspace.delete','player.invite','card.view','card.manage']
    when 'editor' then array['post.create','post.edit','post.submit','analytics.view']
    when 'approver' then array['post.approve','analytics.view']
    when 'contributor' then array['post.create','post.submit']
    when 'viewer' then array['analytics.view']
    when 'team_manager' then array['post.create','post.edit','post.submit','analytics.view','player.invite','brand.manage','directory.read','training.view','training.manage','playerboard.manage','fixture.manage','event.manage','matchspace.view','matchspace.manage','matchspace.delete','card.view','card.manage']
    when 'player' then array['training.view','matchspace.view','card.view']
    else array[]::text[]
  end;
$function$;

update public.subscription_plans
   set included_modules = included_modules || '{card_creator}'
 where key in ('free', 'premium') and not 'card_creator' = any(included_modules);

create table public.player_cards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  department_id uuid not null,
  team_id uuid not null,
  directory_person_id uuid not null,
  card_type text not null check (card_type in ('player', 'new_signing', 'man_of_match', 'top_scorer', 'jubilee', 'season_end', 'coach', 'staff')),
  -- Form CardContent (packages/contracts/src/cards.ts), geprueft in der API.
  draft jsonb not null check (jsonb_typeof(draft) = 'object'),
  -- Erhoeht sich bei jedem Speichern; ein veralteter Stand wird abgelehnt.
  draft_revision integer not null default 1 check (draft_revision > 0),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (team_id, directory_person_id, card_type),
  foreign key (organization_id, department_id, team_id) references public.teams(organization_id, department_id, id) on delete cascade,
  foreign key (organization_id, directory_person_id) references public.directory_people(organization_id, id) on delete cascade
);
create index player_cards_person_idx on public.player_cards (organization_id, directory_person_id);
create trigger set_player_cards_updated_at before update on public.player_cards for each row execute function public.set_updated_at();

create table public.player_card_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  card_id uuid not null,
  number integer not null check (number > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (card_id, number),
  foreign key (organization_id, card_id) references public.player_cards(organization_id, id) on delete cascade
);

create function public.reject_card_version_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'card_version_immutable';
end;
$$;
-- Einzige Ausnahme: Wird das Konto geloescht, leert der Fremdschluessel created_by.
create trigger player_card_versions_immutable before update on public.player_card_versions
  for each row when (
    new.created_by is not null
    or (new.id, new.organization_id, new.card_id, new.number, new.content, new.created_at)
      is distinct from (old.id, old.organization_id, old.card_id, old.number, old.content, old.created_at)
  ) execute function public.reject_card_version_change();

create table public.card_photos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  directory_person_id uuid not null,
  original_path text not null unique,
  cutout_path text unique,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, directory_person_id) references public.directory_people(organization_id, id) on delete cascade
);
create index card_photos_person_idx on public.card_photos (organization_id, directory_person_id);

create table public.card_frames (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  storage_path text not null unique,
  font_color text not null check (font_color ~ '^#[0-9a-f]{6}$'),
  rights_confirmed_by uuid references public.profiles(id) on delete set null,
  rights_confirmed_at timestamptz not null default now(),
  -- Ausser Gebrauch; gespeicherte Versionen zeigen den Rahmen weiter.
  retired_at timestamptz,
  unique (organization_id, id)
);

-- Dass Spieler nur die neueste Version sehen, entscheidet die API. Deshalb kommt an die Tabellen und
-- Dateien niemand sonst: keine Policy, keine Rechte fuer angemeldete Personen.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['player_cards', 'player_card_versions', 'card_photos', 'card_frames'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant all privileges on public.%I to service_role', table_name);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('card-photos', 'card-photos', false, 15728640, array['image/jpeg', 'image/png', 'image/webp']),
  ('card-frames', 'card-frames', false, 5242880, array['image/png', 'image/webp'])
on conflict (id) do nothing;

commit;
