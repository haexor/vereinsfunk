begin;

-- specs/012-card-creator: Eine Person hat beliebig viele Karten, auch mehrere desselben Typs
-- ("Jubiläum · 100 Spiele" neben "Jubiläum · 200 Spiele").
alter table public.player_cards drop constraint player_cards_team_id_directory_person_id_card_type_key;
-- Die Sammlung einer Person in einer Mannschaft; der weggefallene Index deckte das mit ab.
create index player_cards_team_person_idx on public.player_cards (team_id, directory_person_id);

commit;
