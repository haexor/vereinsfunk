-- specs/011: Kanal verbinden aus der installierten App. Der Rueckruf des Anbieters landet im Browser des
-- Geraets, nicht in der App. Er fuehrt dann auf eine Seite, die einen kurzen Code zeigt, und die App holt
-- die Verbindung nur mit diesem Code ab. Ohne ihn koennte jemand den Verbindungs-Link an eine andere Person
-- schicken und deren Kanal im eigenen Verein abholen, sobald sie zustimmt.
alter table public.oauth_states
  add column started_in_app boolean not null default false;

alter table public.oauth_pending_connections
  add column return_code text check (return_code ~ '^[0-9]{6}$');

comment on column public.oauth_pending_connections.return_code is
  'Nur bei einem Start aus der App: Code, den der Browser nach der Zustimmung zeigt.';
