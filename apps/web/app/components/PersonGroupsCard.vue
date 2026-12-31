<script setup lang="ts">
import { PersonAssignmentSchema, type DirectoryPerson } from '@vereinsfunk/contracts'
import { fromScopeSelection, toScopeSelection } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from '../utils/apiClient'
import { groupsForNewPerson } from '../utils/peopleList'

// specs/010: alle Mannschaften und Abteilungen einer Person. organization ist der Verein der Person.
const props = defineProps<{ person: DirectoryPerson; organization: SessionScope; hasOtherAssignments: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

const mayManage = (scope: { organizationId: string; departmentId?: string; teamId?: string }) => useCan('directory.read', scope)
const rows = computed(() => {
  const all = groupsForNewPerson(props.organization, () => true)
  const own = new Set(groupsForNewPerson(props.organization, mayManage).map((group) => group.value))
  return props.person.assignments.map((assignment) => {
    const value = toScopeSelection({ organizationId: props.person.organizationId, ...assignment })
    return { id: assignment.id, isTeam: assignment.teamId !== null, label: all.find((group) => group.value === value)?.label ?? 'Unbekannte Gruppe', canRemove: own.has(value), value }
  })
})
// Der Verein selbst ist keine Zuordnung.
const addable = computed(() => groupsForNewPerson(props.organization, mayManage)
  .filter((group) => group.value !== 'organization' && !rows.value.some((row) => row.value === group.value)))

const chosen = ref('')
const busy = ref(false)
const errorMessage = ref('')

async function run(request: () => Promise<unknown>, fallback: string, done: () => unknown = () => emit('changed')) {
  busy.value = true
  errorMessage.value = ''
  try {
    await request()
    chosen.value = ''
    await done()
  } catch (error) {
    const code = error instanceof ApiRequestError ? error.code : undefined
    if (code === 'assignment_exists') errorMessage.value = 'Dort ist die Person schon eingetragen.'
    else errorMessage.value = code === 'forbidden' ? 'Dafür fehlt dir die Berechtigung in dieser Gruppe.' : fallback
  } finally {
    busy.value = false
  }
}

function add() {
  const target = fromScopeSelection(props.organization, chosen.value)
  if (!target?.departmentId) return
  const body = { departmentId: target.departmentId, teamId: target.teamId }
  return run(() => api.request(`/v1/directory-people/${props.person.id}/assignments`, { method: 'POST', body }, PersonAssignmentSchema), 'Die Person konnte nicht eingetragen werden.')
}

async function remove(row: { id: string; label: string; isTeam: boolean }) {
  // Ohne eine weitere eigene Gruppe verschwindet die Person mit dem Entfernen aus der eigenen Sicht.
  const losesSight = !mayManage({ organizationId: props.person.organizationId }) && !rows.value.some((other) => other.id !== row.id && other.canRemove)
  if (!(await confirmAction({
    title: `${props.person.firstName} ${props.person.lastName} aus „${row.label}“ entfernen?`,
    description: [
      'Die Person bleibt im Verein.',
      row.isTeam ? 'Im Kader dieser Mannschaft wird sie inaktiv, ihre Punkte bleiben.' : '',
      losesSight ? 'Du siehst sie danach nicht mehr.' : '',
    ].filter(Boolean).join(' '),
    action: 'Entfernen',
  }))) return
  await run(() => api.request(`/v1/directory-people/${props.person.id}/assignments/${row.id}`, { method: 'DELETE' }), 'Die Person konnte nicht entfernt werden.', losesSight ? () => navigateTo('/mitglieder') : undefined)
}
</script>

<template>
  <section class="card p-6" aria-labelledby="groups-heading">
    <h2 id="groups-heading" class="font-display text-lg font-bold">Gehört zu</h2>
    <p v-if="!rows.length && !hasOtherAssignments" class="mt-1 text-sm text-muted-foreground">Noch keiner Abteilung oder Mannschaft.</p>
    <ul v-if="rows.length" class="mt-2 divide-y divide-border">
      <li v-for="row in rows" :key="row.id" class="flex min-h-11 items-center justify-between gap-3 py-1 text-sm">
        <span class="min-w-0 break-words font-semibold">{{ row.label }}</span>
        <ShadcnButton v-if="row.canRemove" type="button" variant="ghost" class="min-h-11" :disabled="busy" :aria-label="`Aus ${row.label} entfernen`" @click="remove(row)">Entfernen</ShadcnButton>
      </li>
    </ul>
    <p v-if="hasOtherAssignments" class="mt-2 text-xs text-muted-foreground">Außerdem in Gruppen, die du nicht sehen darfst.</p>
    <form v-if="addable.length" class="mt-4 flex flex-wrap items-end gap-2" @submit.prevent="add">
      <label class="min-w-48 flex-1"><span class="mb-1 block text-sm font-semibold">Mannschaft oder Abteilung</span>
        <Select v-model="chosen">
          <SelectTrigger class="min-h-11"><SelectValue placeholder="Bitte wählen" /></SelectTrigger>
          <SelectContent><SelectItem v-for="item in addable" :key="item.value" :value="item.value">{{ item.label }}</SelectItem></SelectContent>
        </Select>
      </label>
      <ShadcnButton type="submit" variant="outline" class="min-h-11" :disabled="busy || !chosen">Hinzufügen</ShadcnButton>
    </form>
    <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-destructive">{{ errorMessage }}</p>
  </section>
</template>
