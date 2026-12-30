begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

set local role postgres;

-- Testphase: ein Verein im kostenlosen Tarif kann alles ausprobieren.
select is(
  (select included_modules from public.subscription_plans where key = 'free'),
  enum_range(null::public.app_module), 'the free plan includes every module'
);
select ok(
  (select max_teams is null and max_departments is null and storage_bytes >= 107374182400
     from public.subscription_plans where key = 'free'),
  'the free plan limits neither teams nor departments and offers the largest storage'
);
select results_eq(
  $$select media_origin, max_per_month from public.subscription_plan_content_limits where plan_key = 'free' order by media_origin$$,
  $$values ('ai_image'::text, null::integer), ('ai_video', null), ('own_upload', null)$$,
  'the free plan has no monthly content quota'
);

select is(
  (select included_modules from public.subscription_plans where key = 'premium'),
  enum_range(null::public.app_module), 'the premium plan includes every module'
);

select * from finish();
rollback;
