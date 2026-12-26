<script setup lang="ts">
import { ArrowLeft, Blocks, CreditCard } from '@lucide/vue'
import { AppModuleSchema, SubscriptionPlanSchema, type SubscriptionPlan } from '@vereinsfunk/contracts'
import { withScope } from '../composables/useScope'
import { moduleOffer, plansWithModule } from '../modules/moduleOffer'
import { appModuleRegistry, responsibleForBlock } from '../modules/registry'
import { formatPlanPrice } from '../utils/planLimits'
import { resolveSafeRedirect } from '../utils/safeRedirect'

// Ziel von middleware/module.global.ts und der Schloesser in der Hauptleiste. Unterscheidet, ob das
// Modul im Tarif fehlt, auf einer Ebene abgeschaltet ist oder die Person dort keine Aufgabe hat.
const route = useRoute()
const api = useApiClient()
const { organizationId } = await useActiveScope()
const { entries, loaded, isEnabled, explanation, canChangePlan } = await useScopeModules()
const module = computed(() => AppModuleSchema.safeParse(route.query.modul).data ?? null)
const definition = computed(() => (module.value ? appModuleRegistry[module.value] : null))
const label = computed(() => definition.value?.label ?? 'Dieses Modul')
const offer = computed(() => (module.value
  ? moduleOffer({ entries: entries.value, availability: explanation(module.value), module: module.value, canChangePlan: canChangePlan.value })
  : null))

// Nur wer den Tarif aendern kann, sieht Tarife. Schlaegt das Laden fehl, bleibt der Weg zur Tarifseite.
const plans = ref<SubscriptionPlan[] | null>(null)
watch(() => offer.value?.kind === 'plan' && offer.value.canChangePlan, async (show) => {
  if (!show || plans.value || import.meta.server) return
  try {
    plans.value = await api.request('/v1/subscription/plans', {}, SubscriptionPlanSchema.array())
  } catch {
    plans.value = null
  }
}, { immediate: true })
const matchingPlans = computed(() => (plans.value && module.value ? plansWithModule(plans.value, module.value) : null))
// Der Tarif gehoert zum Verein; aus einer Abteilung heraus wechselt der Link den Bereich mit.
const planTo = computed(() =>
  organizationId.value ? withScope('/einstellungen/tarif', { organizationId: organizationId.value, departmentId: null, teamId: null }) : '/einstellungen/tarif')

// Wirkt das Modul (Bereich gewechselt, Tarif geaendert), geht es zur urspruenglichen Seite, vom Schloss aus
// ins Modul. Vor dem Laden gaelte jedes Modul als aktiv. replace: sonst fuehrte "Zurueck" immer wieder hierher.
watch(
  () => (module.value ? loaded.value && isEnabled(module.value) : false),
  (enabled) => {
    if (enabled) void navigateTo(resolveSafeRedirect(route.query.von, definition.value?.navigation[0]?.to ?? '/'), { replace: true })
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <PageHeader :title="label" />

    <p v-if="!loaded" class="p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <section v-else class="card mx-auto max-w-xl p-8 text-center">
      <span class="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-muted text-foreground">
        <component :is="definition?.icon ?? Blocks" :size="22" />
      </span>

      <template v-if="offer?.kind === 'plan'">
        <h2 class="font-display text-xl font-extrabold tracking-[-.03em]">{{ label }} gehört nicht zu eurem Tarif</h2>
        <template v-if="offer.canChangePlan">
          <p v-if="matchingPlans?.length === 0" class="mt-2 text-sm text-muted-foreground">Zurzeit gibt es keinen Tarif mit {{ label }}, den ihr selbst wählen könnt.</p>
          <template v-else-if="matchingPlans">
            <p class="mt-2 text-sm text-muted-foreground">In diesen Tarifen ist {{ label }} enthalten:</p>
            <ul class="mt-4 divide-y divide-border rounded-2xl border border-border text-left text-sm">
              <li v-for="plan in matchingPlans" :key="plan.key" class="flex justify-between gap-4 px-4 py-3">
                <span class="font-semibold">{{ plan.displayName }}</span>
                <span class="text-muted-foreground">{{ formatPlanPrice(plan.monthlyPriceCents, plan.currency) }}{{ plan.monthlyPriceCents === null ? '' : ' / Monat' }}</span>
              </li>
            </ul>
          </template>
          <p v-else class="mt-2 text-sm text-muted-foreground">Auf der Tarifseite seht ihr, welche Tarife {{ label }} enthalten.</p>
        </template>
        <p v-else class="mt-2 text-sm text-muted-foreground">Den Tarif ändern können Vereinsinhaber und Personen mit der Rolle „Abrechnung“.</p>
      </template>

      <template v-else-if="offer?.kind === 'no_access'">
        <h2 class="font-display text-xl font-extrabold tracking-[-.03em]">Du hast hier keinen Zugriff auf {{ label }}</h2>
        <p class="mt-2 text-sm text-muted-foreground">Deine Rolle umfasst keine Aufgaben in diesem Modul. Rollen vergibt die Vereins-, Abteilungs- oder Mannschaftsleitung.</p>
      </template>

      <template v-else>
        <h2 class="font-display text-xl font-extrabold tracking-[-.03em]">{{ label }} ist {{ offer?.name ? `für ${offer.name}` : 'hier' }} abgeschaltet</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          <template v-if="offer?.canEnable">Du kannst es unter „Module“ wieder einschalten.</template>
          <template v-else>Einschalten kann es {{ responsibleForBlock(offer?.level ?? null) }}.</template>
        </p>
      </template>

      <div class="mt-6 flex flex-wrap justify-center gap-3">
        <NuxtLink v-if="offer?.kind === 'plan' && offer.canChangePlan" :to="planTo" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white">
          <CreditCard :size="16" /> Zum Tarif
        </NuxtLink>
        <NuxtLink v-else-if="offer?.kind === 'deselected' && offer.canEnable" to="/einstellungen/module" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white">
          <Blocks :size="16" /> Module verwalten
        </NuxtLink>
        <NuxtLink to="/" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-5 text-sm font-semibold">
          <ArrowLeft :size="16" /> Zur Startseite
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
