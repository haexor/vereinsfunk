-- Testphase im eigenen Verein: noch wird nichts verkauft, deshalb enthaelt der kostenlose Tarif alle
-- Module und keine Grenzen. Vor dem oeffentlichen Angebot (15 Euro je Modul, Matchspace mit eigener
-- Abrechnung) wird das wieder eingeschraenkt.
update public.subscription_plans
   set included_modules = '{social_media,playerboard,matchspace}',
       max_teams = null,
       max_departments = null,
       storage_bytes = 107374182400
 where key = 'free';

update public.subscription_plan_content_limits set max_per_month = null where plan_key = 'free';
update public.subscription_plan_content_limits set max_duration_seconds = 60 where plan_key = 'free' and media_origin = 'ai_video';
