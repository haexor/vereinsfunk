<script setup lang="ts">
import { ChevronRight, Mail, Trash2, UserPlus, Users } from '@lucide/vue'
import { DirectoryPersonSchema, PlayerboardInviteResponseSchema, PlayerboardPlayerSchema, type DirectoryPerson, type PlayerboardPlayer } from '@vereinsfunk/contracts'
import { withScope } from '../../composables/useScope'
import { ApiRequestError } from '../../utils/apiClient'
import { optionalNumber } from '../../utils/numberInput'
import { playerboardErrorMessage } from '../../utils/playerboardErrors'

// Paket 052, PR 3 und specs/010: Kader der gewaehlten Mannschaft. Aufgenommen wird nur, wer unter
// "Mitglieder" der Mannschaft zugeordnet ist; Name, Geburtsjahr und E-Mail pflegt die Seite der
// Person. "Einladen" geht, sobald dort eine Adresse steht. Beim Entfernen werden vorhandene
// Punktestaende mit geloescht.
const api = useApiClient()
const route = useRoute()
const { team, teamId, organizationId, permissionScope, canManage } = await usePlayerboardTeam()
const canInvite = computed(() => (permissionScope.value ? useCan('member.invite', permissionScope.value) || useCan('player.invite', permissionScope.value) : false))
const canReadDirectory = computed(() => (permissionScope.value ? useCan('directory.read', permissionScope.value) : false))

const players = ref<PlayerboardPlayer[]>([])
const loading = ref(false)
const errorMessage = ref('')
const actionError = ref('')
const notice = ref('')
const removeError = ref<{ playerId: string; message: string } | null>(null)

const { ready } = useScopedLoad(() => teamId.value, async (requestedTeamId, isLatest) => {
  players.value = []
  errorMessage.value = ''
  if (!requestedTeamId) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const result = await api.request(`/v1/playerboard/teams/${requestedTeamId}/players`, {}, PlayerboardPlayerSchema.array())
    if (isLatest()) players.value = result
  } catch (error) {
    if (isLatest()) errorMessage.value = playerboardErrorMessage(error, 'Der Kader konnte nicht geladen werden.')
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready
watch(teamId, () => {
  adding.value = false
  notice.value = ''
  directoryPeople.value = null
  directoryFailed.value = false
  selected.value = []
  openId.value = null
  removeError.value = null
})

const activePlayers = computed(() => players.value.filter((player) => player.active))
const inactivePlayers = computed(() => players.value.filter((player) => !player.active))

function replacePlayer(player: PlayerboardPlayer) {
  if (player.teamId !== teamId.value) return
  players.value = players.value.some((item) => item.id === player.id)
    ? players.value.map((item) => (item.id === player.id ? player : item))
    : [...players.value, player]
}

// --- Aufnehmen ----------------------------------------------------------------------------------

// Die Auswahl erscheint erst auf Wunsch -- oder gleich nach dem Rueckweg von "Person hinzufuegen".
const adding = ref(route.query.aufnehmen === '1')
const selected = ref<string[]>([])
const creating = ref(false)
const directoryPeople = ref<DirectoryPerson[] | null>(null)
const directoryFailed = ref(false)

const eligible = computed(() => (directoryPeople.value ?? []).filter((person) => person.status !== 'left'))
const candidates = computed(() => {
  const inSquad = new Set(players.value.map((player) => player.directoryPersonId))
  return eligible.value.filter((person) => !inSquad.has(person.id))
})
function closeAdding() {
  adding.value = false
  selected.value = []
}

const newPersonPath = computed(() => (permissionScope.value
  ? withScope('/mitglieder/neu?von=kader', { organizationId: permissionScope.value.organizationId, departmentId: permissionScope.value.departmentId ?? null, teamId: teamId.value })
  : null))

async function loadDirectory() {
  const requestedOrganizationId = organizationId.value
  const requestedTeamId = teamId.value
  if (!requestedOrganizationId || !requestedTeamId || !canReadDirectory.value) return
  directoryFailed.value = false
  try {
    const result = await api.request(`/v1/organizations/${requestedOrganizationId}/directory-people`, { query: { teamId: requestedTeamId } }, DirectoryPersonSchema.array())
    if (organizationId.value === requestedOrganizationId && teamId.value === requestedTeamId) directoryPeople.value = result
  } catch {
    if (organizationId.value === requestedOrganizationId && teamId.value === requestedTeamId) {
      directoryFailed.value = true
    }
  }
}
watch([adding, teamId, canReadDirectory], () => { if (adding.value) void loadDirectory() }, { immediate: true })

const rejectedForOnePerson = ['player_already_in_team', 'person_not_in_team', 'person_left']

async function reloadSquad(targetTeamId: string) {
  try {
    const result = await api.request(`/v1/playerboard/teams/${targetTeamId}/players`, {}, PlayerboardPlayerSchema.array())
    if (teamId.value === targetTeamId) players.value = result
  } catch {
    // Die Meldung zur abgelehnten Person steht schon da; der naechste Seitenaufruf laedt neu.
  }
  await loadDirectory()
}

async function addPlayers() {
  const targetTeamId = teamId.value
  if (!targetTeamId) return
  creating.value = true
  actionError.value = ''
  notice.value = ''
  let added = 0
  const rejected: string[] = []
  const failed: string[] = []
  // Nacheinander. Betrifft die Ablehnung nur eine Person, geht es mit den uebrigen weiter; sonst
  // bleiben sie angehakt. Wer nicht mehr zur Wahl steht, wird nicht mitgeschickt.
  const chosen = selected.value.filter((id) => candidates.value.some((person) => person.id === id))
  selected.value = chosen
  for (const directoryPersonId of chosen) {
    const person = directoryPeople.value?.find((item) => item.id === directoryPersonId)
    try {
      replacePlayer(await api.request('/v1/playerboard/players', { method: 'POST', body: { teamId: targetTeamId, directoryPersonId } }, PlayerboardPlayerSchema))
    } catch (error) {
      if (teamId.value !== targetTeamId) break
      const message = `${person?.firstName ?? ''} ${person?.lastName ?? ''}: ${playerboardErrorMessage(error, 'Konnte nicht aufgenommen werden.')}`
      if (!(error instanceof ApiRequestError && rejectedForOnePerson.includes(error.code))) {
        failed.push(message)
        break
      }
      rejected.push(message)
      selected.value = selected.value.filter((id) => id !== directoryPersonId)
      continue
    }
    if (teamId.value !== targetTeamId) break
    selected.value = selected.value.filter((id) => id !== directoryPersonId)
    added += 1
  }
  if (teamId.value === targetTeamId) actionError.value = [...rejected, ...failed].join(' ')
  // Der Stand hat sich anderswo geaendert: Kader und Auswahl neu holen.
  if (rejected.length) await reloadSquad(targetTeamId)
  if (added && teamId.value === targetTeamId) notice.value = added === 1 ? 'Eine Person ist jetzt im Kader.' : `${added} Personen sind jetzt im Kader.`
  creating.value = false
}

// --- Bearbeiten --------------------------------------------------------------------------------

// Die aufgeklappte Zeile.
const openId = ref<string | null>(null)
const editForm = reactive({ jerseyNumber: '', position: '', active: true })
const busyId = ref<string | null>(null)

function toggle(player: PlayerboardPlayer) {
  if (openId.value === player.id) {
    openId.value = null
    return
  }
  openId.value = player.id
  editForm.jerseyNumber = player.jerseyNumber === null ? '' : String(player.jerseyNumber)
  editForm.position = player.position ?? ''
  editForm.active = player.active
  removeError.value = null
  actionError.value = ''
}

async function saveEdit(player: PlayerboardPlayer) {
  busyId.value = player.id
  actionError.value = ''
  try {
    replacePlayer(await api.request(`/v1/playerboard/players/${player.id}`, {
      method: 'PATCH',
      body: { jerseyNumber: optionalNumber(editForm.jerseyNumber), position: editForm.position.trim() || null, active: editForm.active },
    }, PlayerboardPlayerSchema))
    openId.value = null
  } catch (error) {
    actionError.value = playerboardErrorMessage(error, 'Die Änderungen konnten nicht gespeichert werden.')
  } finally {
    busyId.value = null
  }
}

async function removePlayer(player: PlayerboardPlayer) {
  if (!(await confirmAction({ title: `${player.firstName} ${player.lastName} aus dem Kader entfernen?`, description: 'Zugehörige Punktestände werden ebenfalls gelöscht.', action: 'Entfernen' }))) return
  busyId.value = player.id
  removeError.value = null
  actionError.value = ''
  try {
    await api.request(`/v1/playerboard/players/${player.id}`, { method: 'DELETE' })
    players.value = players.value.filter((item) => item.id !== player.id)
    openId.value = null
    removeError.value = null
  } catch (error) {
    removeError.value = { playerId: player.id, message: playerboardErrorMessage(error, 'Der Spieler konnte nicht entfernt werden.') }
  } finally {
    busyId.value = null
  }
}

// --- Einladen ----------------------------------------------------------------------------------

async function sendInvite(player: PlayerboardPlayer) {
  if (!(await confirmAction({ title: `Einladung an ${player.email} senden?`, description: `${player.firstName} ${player.lastName} bekommt damit einen eigenen Zugang.`, action: 'Senden' }))) return
  busyId.value = player.id
  actionError.value = ''
  notice.value = ''
  try {
    const response = await api.request(`/v1/playerboard/players/${player.id}/invite`, { method: 'POST', body: {} }, PlayerboardInviteResponseSchema)
    // Die API meldet einen gescheiterten Mailversand mit 201 und emailDelivered: false.
    notice.value = response?.emailDelivered === false
      ? `Die Einladung für ${player.firstName} ist angelegt, die E-Mail konnte aber nicht zugestellt werden. Du kannst sie auf der Seite der Person noch einmal senden.`
      : `Einladung an ${player.email} verschickt.`
  } catch (error) {
    actionError.value = playerboardErrorMessage(error, 'Die Einladung konnte nicht verschickt werden.')
  } finally {
    busyId.value = null
  }
}

function summary(player: PlayerboardPlayer): string {
  const account = canManage.value ? (player.hasAccount ? 'hat ein Konto' : 'noch kein Konto') : null
  return [player.position, account].filter(Boolean).join(' · ')
}

const inputClass = 'focus-ring h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-ink'
const labelClass = 'grid gap-1.5 text-xs font-semibold text-muted-foreground'
</script>

<template>
  <div>
    <PageHeader title="Kader">
      <template v-if="team && canManage && !adding" #actions>
        <ShadcnButton class="min-h-11" @click="adding = true">Spieler hinzufügen</ShadcnButton>
      </template>
    </PageHeader>

    <ModuleTeamChoice v-if="!team" module-name="PlayerBoard" />
    <template v-else>
      <p v-if="actionError" class="mb-4 text-sm font-semibold text-destructive" role="alert">{{ actionError }}</p>
      <p v-if="notice" class="mb-4 text-sm font-semibold text-ink" role="status">{{ notice }}</p>

      <p v-if="loading" class="text-xs text-muted-foreground">Wird geladen …</p>
      <p v-else-if="errorMessage" class="text-sm text-destructive">{{ errorMessage }}</p>
      <template v-else>
        <section v-if="adding && canManage" class="card mb-6 p-4 sm:p-5" aria-labelledby="create-heading">
          <h2 id="create-heading" class="mb-1 font-display text-base font-bold text-ink">Spieler hinzufügen</h2>
          <p class="mb-3 text-sm text-muted-foreground">Zur Wahl steht, wer unter „Mitglieder“ dieser Mannschaft zugeordnet ist.</p>
          <p v-if="!canReadDirectory" class="text-sm text-ink">Dir fehlt das Recht, die Personen dieser Mannschaft zu sehen.</p>
          <form v-else @submit.prevent="addPlayers">
            <div v-if="directoryFailed" class="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
              Die Personen der Mannschaft konnten nicht geladen werden.
              <ShadcnButton type="button" variant="outline" class="min-h-11" @click="loadDirectory">Noch einmal versuchen</ShadcnButton>
            </div>
            <p v-else-if="directoryPeople === null" class="text-xs text-muted-foreground">Wird geladen …</p>
            <p v-else-if="eligible.length === 0" class="text-sm text-ink">Für diese Mannschaft steht noch niemand zur Wahl.</p>
            <p v-else-if="candidates.length === 0" class="text-sm text-ink">Alle Personen der Mannschaft stehen schon im Kader.</p>
            <ul v-else class="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
              <li v-for="person in candidates" :key="person.id">
                <label class="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
                  <input v-model="selected" type="checkbox" :value="person.id" :disabled="creating" class="h-5 w-5 accent-primary" />
                  {{ person.lastName }}, {{ person.firstName }}{{ person.birthYear ? ` (${person.birthYear})` : '' }}
                </label>
              </li>
            </ul>
            <p class="mt-3 text-sm text-muted-foreground">Jemand fehlt? <NuxtLink v-if="newPersonPath" :to="newPersonPath" class="focus-ring rounded-sm font-semibold text-ink underline">Person hinzufügen</NuxtLink></p>
            <div class="mt-3 flex flex-wrap gap-2">
              <ShadcnButton type="submit" class="min-h-11" :disabled="creating || directoryFailed || selected.length === 0">
                <UserPlus :size="15" /> {{ creating ? 'Wird aufgenommen …' : 'In den Kader aufnehmen' }}
              </ShadcnButton>
              <ShadcnButton type="button" variant="outline" class="min-h-11" :disabled="creating" @click="closeAdding">Fertig</ShadcnButton>
            </div>
          </form>
        </section>

        <section v-if="players.length === 0" class="card">
          <EmptyState :icon="Users">Noch kein Spieler im Kader.</EmptyState>
        </section>
        <template v-for="group in [{ title: 'Aktiv', list: activePlayers }, { title: 'Inaktiv', list: inactivePlayers }]" :key="group.title">
          <section v-if="group.list.length > 0" class="mb-6">
            <!-- Ohne Inaktive braucht die Liste keine Ueberschrift. -->
            <h2 v-if="inactivePlayers.length > 0" class="mb-2 text-xs font-bold uppercase tracking-[.12em] text-muted-foreground">{{ group.title }} · {{ group.list.length }}</h2>
            <ul class="card divide-y divide-border">
              <li v-for="player in group.list" :key="player.id" :data-testid="`player-${player.id}`">
                <component
                  :is="canManage ? 'button' : 'div'"
                  :type="canManage ? 'button' : undefined"
                  class="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                  :class="canManage ? 'focus-ring' : ''"
                  :aria-expanded="canManage ? openId === player.id : undefined"
                  @click="canManage && toggle(player)"
                >
                  <span class="grid h-9 min-w-9 shrink-0 place-items-center rounded-full bg-muted px-1 text-sm font-bold text-ink">{{ player.jerseyNumber ?? '–' }}</span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-semibold text-ink">
                      <template v-if="canManage">{{ player.firstName }} {{ player.lastName }}</template>
                      <PersonLink v-else :person-id="player.directoryPersonId">{{ player.firstName }} {{ player.lastName }}</PersonLink>
                    </span>
                    <span v-if="summary(player)" class="block truncate text-xs text-muted-foreground">{{ summary(player) }}</span>
                  </span>
                  <ChevronRight v-if="canManage" :size="18" class="shrink-0 text-muted-foreground transition" :class="openId === player.id ? 'rotate-90' : ''" />
                </component>

                <div v-if="canManage && openId === player.id" class="border-t border-border px-4 py-4">
                  <div class="mb-3 flex flex-wrap items-center gap-3 text-sm">
                    <span class="font-semibold text-ink"><PersonLink :person-id="player.directoryPersonId">Zur Person</PersonLink></span>
                    <ShadcnButton v-if="canInvite && !player.hasAccount && !player.unavailable && player.email" type="button" variant="outline" class="ml-auto min-h-11" :disabled="busyId !== null || creating" @click="sendInvite(player)">
                      <Mail :size="15" /> Einladen
                    </ShadcnButton>
                  </div>
                  <p v-if="player.unavailable === 'not_in_team'" class="mb-3 text-sm text-muted-foreground">Gehört nicht mehr zur Mannschaft.</p>
                  <p v-else-if="player.unavailable === 'left'" class="mb-3 text-sm text-muted-foreground">Ist ausgetreten.</p>
                  <p v-else-if="canInvite && !player.hasAccount && !player.email" class="mb-3 text-sm text-muted-foreground">Für eine Einladung fehlt die E-Mail-Adresse. Trage sie auf der Seite der Person ein.</p>

                  <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="saveEdit(player)">
                    <label :class="labelClass">Rückennummer<input v-model="editForm.jerseyNumber" type="number" inputmode="numeric" min="0" max="99" :class="inputClass" /></label>
                    <label :class="labelClass">Position<input v-model="editForm.position" maxlength="40" :class="inputClass" /></label>
                    <label class="flex min-h-11 cursor-pointer items-center gap-3 self-end text-sm text-ink">
                      <input v-model="editForm.active" type="checkbox" class="h-5 w-5 accent-primary" /> Aktiv im Kader
                    </label>
                    <div class="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
                      <ShadcnButton type="submit" class="min-h-11" :disabled="busyId !== null || creating">Speichern</ShadcnButton>
                      <ShadcnButton type="button" variant="outline" class="min-h-11" @click="openId = null">Abbrechen</ShadcnButton>
                      <ShadcnButton type="button" variant="ghost" class="ml-auto min-h-11 text-destructive" :disabled="busyId !== null || creating" @click="removePlayer(player)">
                        <Trash2 :size="15" /> Aus dem Kader entfernen
                      </ShadcnButton>
                    </div>
                    <p v-if="removeError?.playerId === player.id" class="text-sm font-semibold text-destructive sm:col-span-2 lg:col-span-4" role="alert">
                      {{ removeError.message }}
                    </p>
                  </form>
                </div>
              </li>
            </ul>
          </section>
        </template>
      </template>
    </template>
  </div>
</template>
