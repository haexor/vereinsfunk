<script setup lang="ts">
import { DirectoryPersonSchema } from '@vereinsfunk/contracts'
import { ApiRequestError } from '../../utils/apiClient'
import { fromScopeSelection, toScopeSelection } from '../../composables/useScope'
import { groupsForNewPerson } from '../../utils/peopleList'

// Plan 061: Der Name genuegt. Gruppe und Haken bleiben fuer die naechste Person stehen, damit sich eine Mannschaft am Stueck eintragen laesst.
const api = useApiClient()
// Vom Kader aus aufgerufen (specs/010): nach dem Speichern dorthin zurueck. Nur dieser feste Wert, keine freie Zieladresse.
const route = useRoute()
const fromSquad = route.query.von === 'kader'
const { organizationId, organization, scope } = await useActiveScope()

const firstName = ref('')
const lastName = ref('')
const birthYear = ref('')
const isMinor = ref(false)
const email = ref('')
const saving = ref(false)
const saveError = ref('')
const added = ref('')
// Name der Person, die es mit diesem Geburtsjahr schon gibt; wer weiter tippt, fragt neu.
const duplicate = ref('')
watch([organizationId, firstName, lastName, birthYear], () => { duplicate.value = '' })

const groups = computed(() => organization.value ? groupsForNewPerson(organization.value, (target) => useCan('directory.read', target)) : [])
const group = ref('')
watch([scope, groups], () => {
  const chosen = toScopeSelection(scope.value)
  group.value = groups.value.find((item) => item.value === chosen)?.value ?? groups.value[0]?.value ?? ''
}, { immediate: true })
// Vom Kader aus bleibt es bei dessen Mannschaft, sonst fehlt die Person nach dem Rueckweg.
const lockedToSquad = computed(() => fromSquad && !!scope.value?.teamId && group.value === toScopeSelection(scope.value))
// Eine Rueckmeldung zum Verein davor waere hier falsch, auch wenn sie erst nach dem Wechsel kommt.
const saves = useLatestRequest()
watch(organizationId, () => { saves.begin(); saving.value = false; added.value = ''; saveError.value = '' })

async function addPerson(allowDuplicate = false) {
  const target = organization.value && fromScopeSelection(organization.value, group.value)
  if (!target) return
  const name = `${firstName.value.trim()} ${lastName.value.trim()}`
  const isLatest = saves.begin()
  saving.value = true
  saveError.value = ''
  added.value = ''
  duplicate.value = ''
  try {
    await api.request(`/v1/organizations/${target.organizationId}/directory-people`, {
      method: 'POST',
      body: {
        firstName: firstName.value.trim(), lastName: lastName.value.trim(), departmentId: target.departmentId, teamId: target.teamId,
        ...(birthYear.value ? { birthYear: Number(birthYear.value) } : { isMinor: isMinor.value }), ...(email.value.trim() ? { email: email.value.trim() } : {}),
        ...(allowDuplicate ? { allowDuplicate } : {}),
      },
    }, DirectoryPersonSchema)
    if (!isLatest()) return
    if (fromSquad) {
      await navigateTo('/playerboard/kader?aufnehmen=1')
      return
    }
    added.value = `${name} ist hinzugefügt.`
    firstName.value = ''; lastName.value = ''; birthYear.value = ''; email.value = ''
  } catch (error) {
    if (isLatest()) {
      if (error instanceof ApiRequestError && error.code === 'person_exists') duplicate.value = name
      else saveError.value = `${name} konnte nicht hinzugefügt werden. Bitte versuche es erneut.`
    }
  } finally {
    if (isLatest()) saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Person hinzufügen" :back-to="fromSquad ? '/playerboard/kader' : '/mitglieder'" :back-label="fromSquad ? 'Zurück zum Kader' : 'Zurück zu den Mitgliedern'">
      Der Name genügt. Alles andere kannst du später ergänzen.
    </PageHeader>

    <EmptyState v-if="!groups.length" class="card">Hier darfst du keine Personen hinzufügen. Das kann die Leitung von Verein, Abteilung oder Mannschaft.</EmptyState>
    <form v-else class="card max-w-2xl p-6" @submit.prevent="addPerson()">
      <fieldset :disabled="saving" class="grid gap-4 sm:grid-cols-2 [&_[data-slot=input-group]]:h-11">
        <UiInput v-model="firstName" label="Vorname" required maxlength="80" autocomplete="off" />
        <UiInput v-model="lastName" label="Nachname" required maxlength="80" autocomplete="off" />
        <div>
          <UiInput v-model="birthYear" label="Geburtsjahr (freiwillig)" type="number" min="1900" max="2100" inputmode="numeric" />
          <label v-if="!birthYear" class="flex min-h-11 items-center gap-2 text-sm"><input v-model="isMinor" type="checkbox" class="focus-ring h-4 w-4 accent-primary" /> Unter 18 Jahre</label>
          <p class="text-xs text-muted-foreground" :class="birthYear ? 'mt-1' : ''">Bei Minderjährigen unterschreiben die Eltern.</p>
        </div>
        <UiInput v-model="email" label="E-Mail (freiwillig)" type="email" maxlength="254" autocomplete="off" />
        <label class="sm:col-span-2"><span class="mb-1 block text-sm font-semibold">Gruppe</span>
          <Select v-model="group" :disabled="lockedToSquad">
            <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem v-for="item in groups" :key="item.value" :value="item.value">{{ item.label }}</SelectItem></SelectContent>
          </Select>
        </label>
      </fieldset>
      <p v-if="saveError" role="alert" class="mt-4 text-sm text-destructive">{{ saveError }}</p>
      <div v-if="duplicate" role="alert" class="mt-4 text-sm">
        <p><strong>{{ duplicate }}</strong> mit diesem Geburtsjahr gibt es im Verein schon. Ist es dieselbe Person, leg sie nicht noch einmal an: Die Vereinsleitung kann sie deiner Mannschaft zuordnen.</p>
        <ShadcnButton type="button" variant="outline" class="mt-2 min-h-11" :disabled="saving" @click="addPerson(true)">Trotzdem anlegen</ShadcnButton>
      </div>
      <p role="status" class="text-sm text-success" :class="added ? 'mt-4' : ''">{{ added }}</p>
      <ShadcnButton type="submit" class="mt-5 min-h-11" :disabled="saving || !firstName.trim() || !lastName.trim()">{{ saving ? 'Wird hinzugefügt …' : 'Hinzufügen' }}</ShadcnButton>
    </form>
  </div>
</template>
