<script setup lang="ts">
import { DataSubjectRequestSchema, DirectoryPersonSchema, type DataSubjectRequestKind, type DataSubjectRequestSubjectKind, type DirectoryPerson } from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../../../composables/useClubAdmin'
import { localDateKey } from '../../../../utils/memberDates'
import { REQUEST_KINDS } from '../../../../utils/privacy'

// Plan 062, PR 5: die Frist rechnet die API aus dem Eingangsdatum.
const { api, organizationId, organizationTimezone, canManage, clubId } = await useClubAdmin()

const people = ref<DirectoryPerson[]>([])
const { ready } = useScopedLoad(() => clubId.value, async (id, isLatest) => {
  people.value = []
  if (!id) return
  // Ohne die Liste laesst sich die Anfrage trotzdem eintragen, nur ohne Verknuepfung.
  const loaded = await api.request(`/v1/organizations/${id}/directory-people`, {}, DirectoryPersonSchema.array()).catch(() => [])
  if (isLatest()) people.value = loaded
})
await ready

const NOT_LISTED = '__none__'
const OUTSIDE: { key: DataSubjectRequestSubjectKind; label: string }[] = [
  { key: 'member', label: 'Mitglied' }, { key: 'guardian', label: 'Erziehungsberechtigte' }, { key: 'external', label: 'Jemand anderes' },
]
const form = reactive({
  kind: 'access' as DataSubjectRequestKind,
  personId: NOT_LISTED,
  subjectKind: 'member' as DataSubjectRequestSubjectKind,
  name: '',
  // Kalendertag in der Zeitzone des Vereins: toISOString() lieferte zwischen 0 und 2 Uhr deutscher
  // Zeit noch den Vortag, und die daraus berechnete Frist endete einen Tag zu frueh.
  receivedAt: localDateKey(new Date(), organizationTimezone.value),
})
const person = computed(() => people.value.find((item) => item.id === form.personId) ?? null)
// Eine Person des vorigen Vereins darf nicht stehen bleiben.
watch(organizationId, () => { form.personId = NOT_LISTED })

const busy = ref(false)
const errorMessage = ref('')
async function create() {
  if (!clubId.value) return
  const label = person.value ? `${person.value.firstName} ${person.value.lastName}` : form.name.trim()
  if (!label) {
    errorMessage.value = 'Bitte den Namen eintragen.'
    return
  }
  busy.value = true
  errorMessage.value = ''
  try {
    const created = await api.request(`/v1/organizations/${clubId.value}/data-subject-requests`, {
      method: 'POST',
      body: {
        kind: form.kind,
        subjectKind: person.value ? 'directory_person' : form.subjectKind,
        directoryPersonId: person.value?.id ?? null,
        subjectLabel: label,
        receivedAt: form.receivedAt,
      },
    }, DataSubjectRequestSchema)
    await navigateTo(`/einstellungen/datenschutz/anfragen/${created.id}`)
  } catch {
    errorMessage.value = 'Die Anfrage konnte nicht angelegt werden.'
  } finally {
    busy.value = false
  }
}

const chip = 'focus-ring min-h-11 rounded-full border px-5 text-sm font-semibold'
const chipState = (isOn: boolean) => (isOn ? 'border-primary bg-primary/10 text-ink' : 'border-border bg-card')
const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
</script>

<template>
  <div>
    <PageHeader title="Anfrage eintragen" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">Ihr habt einen Monat Zeit für die Antwort.</PageHeader>

    <ClubAdminGate :can-manage="canManage">
      <form class="card grid max-w-3xl gap-5 p-6" @submit.prevent="create">
        <fieldset>
          <legend class="text-sm font-bold">Was möchte die Person?</legend>
          <div class="mt-2 flex flex-wrap gap-2">
            <button v-for="(label, kind) in REQUEST_KINDS" :key="kind" type="button" :class="[chip, chipState(form.kind === kind)]" :aria-pressed="form.kind === kind" @click="form.kind = kind">{{ label }}</button>
          </div>
        </fieldset>
        <label class="text-sm font-bold">Wer fragt?
          <Select v-model="form.personId">
            <SelectTrigger class="mt-1 min-h-11 rounded-xl px-3 text-sm font-normal"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem :value="NOT_LISTED">Nicht in der Mitgliederliste</SelectItem>
              <SelectItem v-for="item in people" :key="item.id" :value="item.id">{{ item.firstName }} {{ item.lastName }}</SelectItem>
            </SelectContent>
          </Select>
          <span class="mt-1 block font-normal text-muted-foreground">Nur mit einem Eintrag aus der Liste kann Vereinsfunk die Daten zusammenstellen oder löschen.</span>
        </label>
        <template v-if="!person">
          <label class="text-sm font-bold">Name<input v-model="form.name" required maxlength="200" :class="field" /></label>
          <fieldset>
            <legend class="text-sm font-bold">Die Person ist</legend>
            <div class="mt-2 flex flex-wrap gap-2">
              <button v-for="item in OUTSIDE" :key="item.key" type="button" :class="[chip, chipState(form.subjectKind === item.key)]" :aria-pressed="form.subjectKind === item.key" @click="form.subjectKind = item.key">{{ item.label }}</button>
            </div>
          </fieldset>
        </template>
        <label class="text-sm font-bold">Eingegangen am<input v-model="form.receivedAt" type="date" required :class="field" /></label>
        <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
        <ShadcnButton type="submit" class="min-h-11 justify-self-start" :disabled="busy">Eintragen</ShadcnButton>
      </form>
    </ClubAdminGate>
  </div>
</template>
