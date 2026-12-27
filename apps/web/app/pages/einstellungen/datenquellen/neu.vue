<script setup lang="ts">
import { IntegrationSourceSchema } from '@vereinsfunk/contracts'
import { useDataSources } from '../../../composables/useDataSources'
import { ApiRequestError } from '../../../utils/apiClient'
import { createSourceBody, MAPPING_TARGETS, ownerOptions, SOURCE_KINDS, toFieldMapping, usesLink, type SourceKind } from '../../../utils/dataSources'

// Plan 062, PR 4: erst waehlen, was uebernommen werden soll und fuer wen.
const { api, organizationId, organization, can } = await useDataSources()

const options = (kind: SourceKind) => (organization.value ? ownerOptions(kind, organization.value, can) : [])
const kinds = computed(() => SOURCE_KINDS.filter((kind) => options(kind.key).length))

const kind = ref<SourceKind>(kinds.value[0]?.key ?? 'fixtures')
// Nach einem Vereinswechsel darf die Person die gewaehlte Art dort vielleicht nicht anlegen.
watch(kinds, (list) => {
  if (list.length && !list.some((item) => item.key === kind.value)) kind.value = list[0]!.key
})
const owners = computed(() => options(kind.value))
const departmentId = ref('')
// Nach einem Wechsel der Art oder des Vereins darf keine Abteilung stehen bleiben, die nicht passt.
watch(owners, (list) => {
  if (!list.some((owner) => owner.value === departmentId.value)) departmentId.value = list[0]?.value ?? ''
}, { immediate: true })

const link = ref('')
const mapping = ref([{ column: 'Vorname', field: 'firstName' }, { column: 'Nachname', field: 'lastName' }])
const busy = ref(false)
const errorMessage = ref('')

async function create() {
  if (!organizationId.value) return
  errorMessage.value = ''
  if (usesLink(kind.value) && !link.value.trim()) {
    errorMessage.value = 'Bitte den Kalender-Link eintragen.'
    return
  }
  if (!usesLink(kind.value) && !Object.keys(toFieldMapping(mapping.value)).length) {
    errorMessage.value = 'Bitte mindestens eine Spalte zuordnen.'
    return
  }
  busy.value = true
  try {
    const body = createSourceBody({
      kind: kind.value, departmentId: departmentId.value, link: link.value, mapping: mapping.value,
      ownerName: owners.value.find((owner) => owner.value === departmentId.value)?.label ?? '',
    })
    const created = await api.request(`/v1/organizations/${organizationId.value}/integration-sources`, { method: 'POST', body }, IntegrationSourceSchema)
    await navigateTo(`/einstellungen/datenquellen/${created.id}`)
  } catch (error) {
    errorMessage.value = error instanceof ApiRequestError && error.code === 'endpoint_not_allowed'
      ? 'Diese Adresse dürfen wir nicht abrufen.'
      : 'Die Quelle konnte nicht angelegt werden.'
  } finally {
    busy.value = false
  }
}

const chip = 'focus-ring min-h-11 rounded-full border px-5 text-sm font-semibold'
const chipState = (isOn: boolean) => (isOn ? 'border-primary bg-primary/10 text-ink' : 'border-border bg-card')
</script>

<template>
  <div>
    <PageHeader title="Quelle hinzufügen" back-to="/einstellungen/datenquellen" back-label="Zurück zu den Datenquellen">
      Du siehst zuerst, was übernommen würde.
    </PageHeader>

    <EmptyState v-if="!kinds.length" class="card">Datenquellen richtet die Vereins- oder Abteilungsleitung ein.</EmptyState>
    <form v-else class="card grid max-w-3xl gap-5 p-6" @submit.prevent="create">
      <fieldset>
        <legend class="text-sm font-bold">Was möchtet ihr übernehmen?</legend>
        <div class="mt-2 flex flex-wrap gap-2">
          <button v-for="item in kinds" :key="item.key" type="button" :class="[chip, chipState(kind === item.key)]" :aria-pressed="kind === item.key" @click="kind = item.key">{{ item.label }}</button>
        </div>
      </fieldset>
      <fieldset>
        <legend class="text-sm font-bold">Für wen?</legend>
        <div class="mt-2 flex flex-wrap gap-2">
          <button v-for="owner in owners" :key="owner.value" type="button" :class="[chip, chipState(departmentId === owner.value)]" :aria-pressed="departmentId === owner.value" @click="departmentId = owner.value">{{ owner.label }}</button>
        </div>
      </fieldset>
      <label v-if="usesLink(kind)" class="text-sm font-bold">
        Kalender-Link
        <input v-model="link" type="url" placeholder="https://" class="focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal" />
        <span class="mt-1 block font-normal text-muted-foreground">Den Link bekommst du beim Verband oder in deinem Kalender unter „Abonnieren“.</span>
      </label>
      <div v-else>
        <p class="text-sm font-bold">Spalten eurer Datei</p>
        <p class="mb-2 mt-1 text-sm text-muted-foreground">Die Datei wählst du im nächsten Schritt. Trage hier ein, wie ihre Spalten heißen.</p>
        <IntegrationMappingRowsEditor v-model="mapping" :targets="MAPPING_TARGETS" />
      </div>
      <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
      <ShadcnButton type="submit" class="min-h-11 justify-self-start" :disabled="busy">Weiter zur Vorschau</ShadcnButton>
    </form>
  </div>
</template>
