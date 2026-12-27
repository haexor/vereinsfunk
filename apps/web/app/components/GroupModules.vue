<script setup lang="ts">
import { ScopeModulesSchema, UpdateScopeModulesRequestSchema, type AppModule, type ScopeModules } from '@vereinsfunk/contracts'
import { nextModuleSelection } from '../modules/registry'
import { ApiRequestError } from '../utils/apiClient'
import { moduleErrorMessage, moduleRows, type ClubGroup } from '../utils/clubStructure'

// Eine Gruppe uebernimmt die Module von oben und kann sie nur abwaehlen; Abschalten loescht nichts.
const props = defineProps<{ group: ClubGroup }>()
const api = useApiClient()
const { entries, refresh } = await useScopeModules()

const entry = computed(() => entries.value?.find((item) => item.scope === props.group.scope && item.scopeId === props.group.id) ?? null)
const rows = computed(() => (entry.value ? moduleRows(entry.value) : []))

const busy = ref(false)
const errorMessage = ref('')
const hasBlockingPublications = ref(false)
// Eine eben angelegte Gruppe fehlt in der geteilten Liste noch: dann einmal neu laden.
const checked = ref(false)
watch(() => props.group.id, async () => {
  errorMessage.value = ''
  hasBlockingPublications.value = false
  if (import.meta.server) return
  checked.value = false
  if (!entry.value) await refresh()
  checked.value = true
}, { immediate: true })

async function save(target: ScopeModules, enabledModules: AppModule[] | null) {
  busy.value = true
  errorMessage.value = ''
  hasBlockingPublications.value = false
  try {
    const body = UpdateScopeModulesRequestSchema.parse({ scope: target.scope, scopeId: target.scopeId, enabledModules })
    await api.request('/v1/scope-modules', { method: 'PUT', body }, ScopeModulesSchema)
    // Eine Aenderung wirkt auf alle Ebenen darunter: die ganze Liste neu laden.
    await refresh()
  } catch (error) {
    errorMessage.value = moduleErrorMessage(error)
    hasBlockingPublications.value = error instanceof ApiRequestError && error.code === 'module_has_active_publications'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="entry" class="card p-6" aria-labelledby="modules-heading">
    <h2 id="modules-heading" class="font-display text-lg font-bold">Module</h2>
    <p class="mt-1 text-sm text-muted-foreground">Abschalten blendet ein Modul aus, gelöscht wird nichts.</p>
    <p v-if="errorMessage" role="alert" class="mt-2 text-sm text-destructive">
      {{ errorMessage }}
      <NuxtLink v-if="hasBlockingPublications" to="/beitraege" class="underline">Zu den Beiträgen</NuxtLink>
    </p>
    <ul class="mt-2 divide-y divide-border">
      <li v-for="row in rows" :key="row.module" class="flex min-h-11 items-center gap-4 py-4">
        <div class="min-w-0 flex-1">
          <p :id="`module-${row.module}`" class="text-sm font-semibold">{{ row.label }}</p>
          <p v-if="row.reason" class="mt-0.5 text-sm text-muted-foreground">Nicht verfügbar: {{ row.reason }}.</p>
        </div>
        <ShadcnSwitch
          v-if="row.canSwitch"
          :model-value="row.isOn"
          :disabled="busy"
          :aria-labelledby="`module-${row.module}`"
          @update:model-value="save(entry, nextModuleSelection(entry, row.module, $event))"
        />
        <span v-else class="shrink-0 text-sm font-semibold">{{ row.isOn ? 'An' : 'Aus' }}</span>
      </li>
    </ul>
    <button v-if="entry.canEdit && entry.own !== null" type="button" class="focus-ring min-h-11 text-sm font-semibold underline disabled:opacity-50" :disabled="busy" @click="save(entry, null)">
      {{ entry.scope === 'organization' ? 'Alle Module des Tarifs übernehmen' : 'Auswahl von oben übernehmen' }}
    </button>
  </section>
  <p v-else-if="checked" role="alert" class="card p-6 text-sm text-destructive">Die Module konnten nicht geladen werden. Bitte lade die Seite neu.</p>
</template>
