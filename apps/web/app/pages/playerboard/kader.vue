<script setup lang="ts">
import { ChevronRight, Mail, Trash2, UserPlus, Users } from '@lucide/vue'
import { DirectoryPersonSchema, PlayerboardInviteResponseSchema, PlayerboardPlayerSchema, type DirectoryPerson, type PlayerboardPlayer } from '@vereinsfunk/contracts'
import { optionalNumber } from '../../utils/numberInput'
import { playerboardErrorMessage } from '../../utils/playerboardErrors'

// Paket 052, PR 3: Kader der gewaehlten Mannschaft. Trainer legen Spieler selbst an (die
// Verzeichnisperson entsteht im Hintergrund) oder uebernehmen eine Person aus dem Verzeichnis der
// Mannschaft. Die E-Mail ist freiwillig und laesst sich jederzeit ergaenzen; "Einladen" geht,
// sobald eine Adresse da ist. Beim Entfernen werden vorhandene Punktestaende mit geloescht.
const api = useApiClient()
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
  createMode.value = 'new'
  directoryPeople.value = null
  openId.value = null
  invitingId.value = null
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

// --- Anlegen -----------------------------------------------------------------------------------

// Das Formular erscheint erst auf Wunsch und bleibt fuer den naechsten Spieler offen.
const adding = ref(false)
const createMode = ref<'new' | 'directory'>('new')
const createForm = reactive({ firstName: '', lastName: '', birthYear: '', jerseyNumber: '', position: '', email: '', directoryPersonId: '' })
const creating = ref(false)
const directoryPeople = ref<DirectoryPerson[] | null>(null)

const directoryCandidates = computed(() => {
  const inSquad = new Set(players.value.map((player) => player.directoryPersonId))
  return (directoryPeople.value ?? []).filter((person) => !inSquad.has(person.id) && person.status !== 'left')
})

async function loadDirectory() {
  const requestedOrganizationId = organizationId.value
  const requestedTeamId = teamId.value
  if (!requestedOrganizationId || !requestedTeamId || directoryPeople.value) return
  try {
    const result = await api.request(`/v1/organizations/${requestedOrganizationId}/directory-people`, { query: { teamId: requestedTeamId } }, DirectoryPersonSchema.array())
    if (organizationId.value === requestedOrganizationId && teamId.value === requestedTeamId) directoryPeople.value = result
  } catch {
    if (organizationId.value === requestedOrganizationId && teamId.value === requestedTeamId) {
      directoryPeople.value = null
      actionError.value = 'Das Verzeichnis der Mannschaft konnte nicht geladen werden.'
    }
  }
}
watch(createMode, (mode) => { if (mode === 'directory') void loadDirectory() })

async function createPlayer() {
  if (!teamId.value) return
  creating.value = true
  actionError.value = ''
  notice.value = ''
  try {
    const shared = { teamId: teamId.value, jerseyNumber: optionalNumber(createForm.jerseyNumber), position: createForm.position.trim() || null }
    const body = createMode.value === 'directory'
      ? { ...shared, directoryPersonId: createForm.directoryPersonId }
      : {
          ...shared,
          firstName: createForm.firstName.trim(),
          lastName: createForm.lastName.trim(),
          birthYear: optionalNumber(createForm.birthYear),
          email: createForm.email.trim() || null,
        }
    const player = await api.request('/v1/playerboard/players', { method: 'POST', body }, PlayerboardPlayerSchema)
    replacePlayer(player)
    notice.value = `${player.firstName} ${player.lastName} ist im Kader.`
    Object.assign(createForm, { firstName: '', lastName: '', birthYear: '', jerseyNumber: '', position: '', email: '', directoryPersonId: '' })
  } catch (error) {
    actionError.value = playerboardErrorMessage(error, 'Der Spieler konnte nicht angelegt werden.')
  } finally {
    creating.value = false
  }
}

// --- Bearbeiten --------------------------------------------------------------------------------

// Die aufgeklappte Zeile.
const openId = ref<string | null>(null)
const editForm = reactive({ firstName: '', lastName: '', birthYear: '', jerseyNumber: '', position: '', email: '', active: true })
const busyId = ref<string | null>(null)

function toggle(player: PlayerboardPlayer) {
  if (openId.value === player.id) {
    openId.value = null
    return
  }
  openId.value = player.id
  invitingId.value = null
  editForm.firstName = player.firstName
  editForm.lastName = player.lastName
  editForm.birthYear = player.birthYear == null ? '' : String(player.birthYear)
  editForm.jerseyNumber = player.jerseyNumber === null ? '' : String(player.jerseyNumber)
  editForm.position = player.position ?? ''
  editForm.email = player.email ?? ''
  editForm.active = player.active
  removeError.value = null
  actionError.value = ''
}

async function saveEdit(player: PlayerboardPlayer) {
  busyId.value = player.id
  actionError.value = ''
  try {
    // Namen und Geburtsjahr nur senden, wenn sie sich geaendert haben: die API markiert sie an der
    // Verzeichnisperson sonst als lokal neuer als die Sync-Quelle.
    const firstName = editForm.firstName.trim()
    const lastName = editForm.lastName.trim()
    const birthYear = optionalNumber(editForm.birthYear)
    const email = editForm.email.trim() || null
    const person = {
      ...(firstName !== player.firstName ? { firstName } : {}),
      ...(lastName !== player.lastName ? { lastName } : {}),
      ...(birthYear !== (player.birthYear ?? null) ? { birthYear } : {}),
      ...(email !== (player.email ?? null) ? { email } : {}),
    }
    replacePlayer(await api.request(`/v1/playerboard/players/${player.id}`, {
      method: 'PATCH',
      body: { ...person, jerseyNumber: optionalNumber(editForm.jerseyNumber), position: editForm.position.trim() || null, active: editForm.active },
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

const invitingId = ref<string | null>(null)
const inviteEmail = ref('')

function startInvite(player: PlayerboardPlayer) {
  invitingId.value = player.id
  inviteEmail.value = player.email ?? ''
  actionError.value = ''
  notice.value = ''
}

async function sendInvite(player: PlayerboardPlayer) {
  busyId.value = player.id
  actionError.value = ''
  try {
    const email = inviteEmail.value.trim()
    const response = await api.request(`/v1/playerboard/players/${player.id}/invite`, {
      method: 'POST', body: email && email !== player.email ? { email } : {},
    }, PlayerboardInviteResponseSchema)
    // Die API meldet einen gescheiterten Mailversand mit 201 und emailDelivered: false.
    notice.value = response?.emailDelivered === false
      ? `Die Einladung für ${player.firstName} ist angelegt, die E-Mail konnte aber nicht zugestellt werden. Du kannst sie auf der Seite der Person noch einmal senden.`
      : `Einladung an ${email || player.email} verschickt.`
    if (email && email !== player.email) {
      replacePlayer({ ...player, email })
      // Das Formular darunter bleibt offen und darf die neue Adresse nicht wieder leeren.
      if (openId.value === player.id) editForm.email = email
    }
    invitingId.value = null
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
        <section v-if="adding" class="card mb-6 p-4 sm:p-5" aria-labelledby="create-heading">
          <h2 id="create-heading" class="mb-1 font-display text-base font-bold text-ink">Spieler hinzufügen</h2>
          <p class="mb-3 text-sm text-muted-foreground">Eine E-Mail-Adresse brauchst du nur für eine Einladung. Die Mannschaft sieht Namen und Rückennummern, keine Adressen.</p>
          <div v-if="canReadDirectory" class="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Woher kommt der Spieler?">
            <button type="button" role="radio" :aria-checked="createMode === 'new'" class="focus-ring min-h-11 rounded-xl border px-4 text-xs font-semibold text-ink" :class="createMode === 'new' ? 'border-primary bg-primary/10' : 'border-border'" @click="createMode = 'new'">Neu anlegen</button>
            <button type="button" role="radio" :aria-checked="createMode === 'directory'" class="focus-ring min-h-11 rounded-xl border px-4 text-xs font-semibold text-ink" :class="createMode === 'directory' ? 'border-primary bg-primary/10' : 'border-border'" @click="createMode = 'directory'">Aus dem Verzeichnis</button>
          </div>
          <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" @submit.prevent="createPlayer">
            <template v-if="createMode === 'new'">
              <label :class="labelClass">Vorname<input v-model="createForm.firstName" required maxlength="80" :class="inputClass" /></label>
              <label :class="labelClass">Nachname<input v-model="createForm.lastName" required maxlength="80" :class="inputClass" /></label>
              <label :class="labelClass"><span>Geburtsjahr <span class="font-normal">optional</span></span><input v-model="createForm.birthYear" type="number" inputmode="numeric" min="1900" max="2100" :class="inputClass" /></label>
              <label :class="labelClass"><span>E-Mail <span class="font-normal">optional, für eine Einladung</span></span><input v-model="createForm.email" type="email" autocomplete="off" :class="inputClass" /></label>
            </template>
            <label v-else :class="[labelClass, 'sm:col-span-2']">
              Person aus dem Verzeichnis der Mannschaft
              <select v-model="createForm.directoryPersonId" required :class="inputClass">
                <option value="" disabled>{{ directoryPeople === null ? 'Wird geladen …' : directoryCandidates.length ? 'Person wählen' : 'Keine weitere Person im Verzeichnis dieser Mannschaft' }}</option>
                <option v-for="person in directoryCandidates" :key="person.id" :value="person.id">{{ person.lastName }}, {{ person.firstName }}{{ person.birthYear ? ` (${person.birthYear})` : '' }}</option>
              </select>
            </label>
            <label :class="labelClass"><span>Rückennummer <span class="font-normal">optional</span></span><input v-model="createForm.jerseyNumber" type="number" inputmode="numeric" min="0" max="99" :class="inputClass" /></label>
            <label :class="labelClass"><span>Position <span class="font-normal">optional</span></span><input v-model="createForm.position" maxlength="40" :class="inputClass" /></label>
            <div class="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-3">
              <ShadcnButton type="submit" class="min-h-11" :disabled="creating">
                <UserPlus :size="15" /> {{ creating ? 'Wird angelegt …' : 'Hinzufügen' }}
              </ShadcnButton>
              <ShadcnButton type="button" variant="outline" class="min-h-11" @click="adding = false">Fertig</ShadcnButton>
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
                    <ShadcnButton v-if="canInvite && !player.hasAccount && invitingId !== player.id" variant="outline" class="ml-auto min-h-11" :disabled="busyId !== null" @click="startInvite(player)">
                      <Mail :size="15" /> Einladen
                    </ShadcnButton>
                  </div>

                  <form v-if="invitingId === player.id" class="mb-4 flex flex-wrap items-end gap-2" @submit.prevent="sendInvite(player)">
                    <label :class="[labelClass, 'min-w-[220px] flex-1']">
                      E-Mail-Adresse für die Einladung
                      <input v-model="inviteEmail" type="email" required autocomplete="off" :class="inputClass" />
                    </label>
                    <ShadcnButton type="submit" class="min-h-11" :disabled="busyId !== null">Einladung senden</ShadcnButton>
                    <ShadcnButton type="button" variant="outline" class="min-h-11" @click="invitingId = null">Abbrechen</ShadcnButton>
                  </form>

                  <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" @submit.prevent="saveEdit(player)">
                    <label :class="labelClass">Vorname<input v-model="editForm.firstName" required maxlength="80" :class="inputClass" /></label>
                    <label :class="labelClass">Nachname<input v-model="editForm.lastName" required maxlength="80" :class="inputClass" /></label>
                    <label :class="labelClass"><span>Geburtsjahr <span class="font-normal">optional</span></span><input v-model="editForm.birthYear" type="number" inputmode="numeric" min="1900" max="2100" :class="inputClass" /></label>
                    <label :class="labelClass">Rückennummer<input v-model="editForm.jerseyNumber" type="number" inputmode="numeric" min="0" max="99" :class="inputClass" /></label>
                    <label :class="labelClass">Position<input v-model="editForm.position" maxlength="40" :class="inputClass" /></label>
                    <label :class="labelClass">E-Mail<input v-model="editForm.email" type="email" autocomplete="off" :class="inputClass" /></label>
                    <label class="flex min-h-11 cursor-pointer items-center gap-3 self-end text-sm text-ink">
                      <input v-model="editForm.active" type="checkbox" class="h-5 w-5 accent-primary" /> Aktiv im Kader
                    </label>
                    <div class="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
                      <ShadcnButton type="submit" class="min-h-11" :disabled="busyId !== null">Speichern</ShadcnButton>
                      <ShadcnButton type="button" variant="outline" class="min-h-11" @click="openId = null">Abbrechen</ShadcnButton>
                      <ShadcnButton type="button" variant="ghost" class="ml-auto min-h-11 text-destructive" :disabled="busyId !== null" @click="removePlayer(player)">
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
