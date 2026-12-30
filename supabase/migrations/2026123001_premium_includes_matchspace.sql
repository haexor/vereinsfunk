-- Matchspace war nur im kostenlosen Tarif; Vereine auf Premium sahen das Modul als gesperrt.
update public.subscription_plans
   set included_modules = '{social_media,playerboard,matchspace}'
 where key = 'premium';
