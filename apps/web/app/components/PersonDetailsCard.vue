<script setup lang="ts">
import { DirectoryPersonSchema, type DirectoryPerson, type DirectoryPersonStatus } from '@vereinsfunk/contracts'
import { fromScopeSelection, toScopeSelection } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from '../utils/apiClient'
import { groupsForNewPerson } from '../utils/peopleList'

// organization: der oben gewaehlte Verein; null, wenn die Person zu einem anderen gehoert.
const props = defineProps<{ person: DirectoryPerson; organization: SessionScope | null }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

const STATUS_OPTIONS: readonly { value: DirectoryPersonStatus; label: string }[] = [
  { value: 'active', label: 'Aktiv' }, { value: 'inactive', label: 'Inaktiv' }, { value: 'left', label: 'Ausgetreten' }, { value: 'unknown', label: 'Unbekannt' },
]
// Reine Tage ohne Uhrzeit: In UTC gelesen und ausgegeben bleibt es derselbe Tag.
const day = (value: string) => new Date(value).toLocaleDateString('de-DE', { timeZone: 'UTC' })
const groupOf = (person: DirectoryPerson) => toScopeSelection({ organizationId: person.organizationId, departmentId: person.departmentId, teamId: person.teamId })
const groups = computed(() => (props.organization ? groupsForNewPerson(props.organization, (target) => useCan('directory.read', target)) : []))
const rows = computed(() => {
  const { person, organization } = props
  const group = organization && groupsForNewPerson(organization, () => true).find((item) => item.value === groupOf(person))?.label
  return [
    { label: 'Geburtsjahr', value: person.birthYear ? String(person.birthYear) : 'nicht eingetragen' },
    { label: 'E-Mail', value: person.email ?? 'nicht eingetragen' },
    ...(group ? [{ label: 'Gehört zu', value: group }] : []),
    ...(person.joinedAt ? [{ label: 'Dabei seit', value: day(person.joinedAt) }] : []),
    ...(person.leftAt ? [{ label: 'Ausgetreten am', value: day(person.leftAt) }] : []),
  ]
})

const startForm = () => {
  const { person } = props
  return {
    firstName: person.firstName, lastName: person.lastName, birthYear: person.birthYear ? String(person.birthYear) : '', isMinor: person.isMinor, email: person.email ?? '',
    group: groupOf(person), status: person.status, joinedAt: person.joinedAt ?? '', leftAt: person.leftAt ?? '',
  }
}
const editing = ref(false)
const form = ref(startForm())
// Ein Abgleich kann ein Austrittsdatum bringen, ohne den Status zu aendern: dann muss es sichtbar bleiben.
const showsLeftAt = computed(() => form.value.status === 'left' || props.person.leftAt !== null)
const saving = ref(false)
const saveError = ref('')

function edit() {
  form.value = startForm()
  saveError.value = ''
  editing.value = true
}

async function save() {
  const target = props.organization && fromScopeSelection(props.organization, form.value.group)
  if (!target) return
  saving.value = true
  saveError.value = ''
  try {
    await api.request(`/v1/directory-people/${props.person.id}`, {
      method: 'PATCH',
      body: {
        firstName: form.value.firstName.trim(), lastName: form.value.lastName.trim(), departmentId: target.departmentId, teamId: target.teamId,
        birthYear: form.value.birthYear ? Number(form.value.birthYear) : null, ...(form.value.birthYear ? {} : { isMinor: form.value.isMinor }),
        email: form.value.email.trim() || null, status: form.value.status, joinedAt: form.value.joinedAt || null, leftAt: showsLeftAt.value ? form.value.leftAt || null : null,
      },
    }, DirectoryPersonSchema)
    editing.value = false
    emit('changed')
  } catch (error) {
    saveError.value = error instanceof ApiRequestError && error.code === 'forbidden'
      ? 'Dafür fehlt dir die Berechtigung in dieser Gruppe.'
      : 'Die Angaben konnten nicht gespeichert werden. Bitte versuche es erneut.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card p-6" aria-labelledby="details-heading">
    <h2 id="details-heading" class="font-display text-lg font-bold">Angaben</h2>
    <form v-if="editing" class="mt-4 grid gap-4 [&_[data-slot=input-group]]:h-11" @submit.prevent="save">
      <UiInput v-model="form.firstName" label="Vorname" required maxlength="80" autocomplete="off" />
      <UiInput v-model="form.lastName" label="Nachname" required maxlength="80" autocomplete="off" />
      <div>
        <UiInput v-model="form.birthYear" label="Geburtsjahr" type="number" min="1900" max="2100" inputmode="numeric" />
        <label v-if="!form.birthYear" class="flex min-h-11 items-center gap-2 text-sm"><input v-model="form.isMinor" type="checkbox" class="focus-ring h-4 w-4 accent-primary" /> Unter 18 Jahre</label>
      </div>
      <UiInput v-model="form.email" label="E-Mail" type="email" maxlength="254" autocomplete="off" />
      <label><span class="mb-1 block text-sm font-semibold">Gehört zu</span>
        <Select v-model="form.group">
          <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="item in groups" :key="item.value" :value="item.value">{{ item.label }}</SelectItem></SelectContent>
        </Select>
      </label>
      <label><span class="mb-1 block text-sm font-semibold">Status</span>
        <Select v-model="form.status">
          <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="item in STATUS_OPTIONS" :key="item.value" :value="item.value">{{ item.label }}</SelectItem></SelectContent>
        </Select>
      </label>
      <label><span class="mb-1 block text-sm font-semibold">Dabei seit</span>
        <input v-model="form.joinedAt" type="date" class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" />
      </label>
      <label v-if="showsLeftAt"><span class="mb-1 block text-sm font-semibold">Ausgetreten am</span>
        <input v-model="form.leftAt" type="date" class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" />
      </label>
      <p v-if="saveError" role="alert" class="text-sm text-destructive">{{ saveError }}</p>
      <div class="flex flex-wrap gap-2">
        <ShadcnButton type="submit" class="min-h-11" :disabled="saving || !form.firstName.trim() || !form.lastName.trim()">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</ShadcnButton>
        <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="saving" @click="editing = false">Abbrechen</ShadcnButton>
      </div>
    </form>
    <template v-else>
      <dl class="mt-3 grid gap-3 text-sm">
        <div v-for="row in rows" :key="row.label"><dt class="text-xs text-muted-foreground">{{ row.label }}</dt><dd class="break-words font-semibold">{{ row.value }}</dd></div>
      </dl>
      <ShadcnButton v-if="groups.length" type="button" variant="outline" class="mt-4 min-h-11" @click="edit">Bearbeiten</ShadcnButton>
    </template>
  </section>
</template>
