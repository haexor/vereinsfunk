-- Matchspace als drittes Modul (specs/007-matchspace-modul). Der Enum-Wert steht allein, weil Postgres
-- einen neuen Wert erst nach dem Commit verwenden kann.
alter type public.app_module add value if not exists 'matchspace';
