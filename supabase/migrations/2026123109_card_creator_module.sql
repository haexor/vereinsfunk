-- Card Creator als viertes Modul (specs/012-card-creator). Der Enum-Wert steht allein, weil Postgres
-- einen neuen Wert erst nach dem Commit verwenden kann.
alter type public.app_module add value if not exists 'card_creator';
