<script setup lang="ts">
import { DirectoryPersonSchema, type DirectoryPerson, type PersonAccess } from '@vereinsfunk/contracts'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from '../utils/apiClient'
import { accessErrorMessage, accessSummary, placeLabel } from '../utils/personAccess'

// Plan 061: der Stand ist die Ueberschrift, darunter die Aufgaben. Was jemand tun darf, sagt allein die API.
// person ist null bei einem Konto, das zu niemandem im Verzeichnis gehoert.
const props = defineProps<{ access: PersonAccess; accountId: string | null; person: DirectoryPerson | null; organizationId: string; organization: SessionScope | null; timezone: string }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

// Die Einladung beginnt bei der ersten Mannschaft, sonst bei der ersten Abteilung.
const ownGroupId = computed(() => {
  const assignments = props.person?.assignments ?? []
  return assignments.find((item) => item.teamId)?.teamId ?? assignments[0]?.departmentId ?? null
})
const hasLeft = computed(() => props.person?.status === 'left')
const summary = computed(() => accessSummary(props.access, { hasAccount: props.accountId !== null, hasLeft: hasLeft.value }))
// Ist schon eine Einladung offen, ist erst sie dran.
const canGrant = computed(() => !hasLeft.value && props.access.grantable.length > 0 && (props.accountId !== null || props.access.invitations.length === 0))
const granting = ref(false)
const busy = ref(false)
const errorMessage = ref('')
const notice = ref('')

// Vertrauen gilt fuer die Gruppe: Es steht nur an der ersten Aufgabe dort.
function trustAt(index: number) {
  const { roles, trust } = props.access
  const { scope, scopeId } = roles[index]!
  if (roles.findIndex((entry) => entry.scopeId === scopeId) !== index) return null
  return trust.find((entry) => entry.scope === scope && entry.scopeId === scopeId) ?? null
}

function startGranting() {
  notice.value = ''
  errorMessage.value = ''
  granting.value = true
}
function finishGranting(message: string, problem: string) {
  granting.value = false
  notice.value = message
  errorMessage.value = problem
  emit('changed')
}

async function disconnect() {
  const { person } = props
  if (!person) return
  if (!(await confirmAction({
    title: 'Konto trennen?',
    description: `Die Aufgaben bleiben beim Konto. In der Liste stehen Konto und Person danach getrennt.${person.isMinor ? ' Beiträge dieses Kontos gelten dann nicht mehr als von Minderjährigen verfasst.' : ''}`,
    action: 'Trennen',
  }))) return
  busy.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    await api.request(`/v1/directory-people/${person.id}`, { method: 'PATCH', body: { profileId: null } }, DirectoryPersonSchema)
    emit('changed')
  } catch (error) {
    errorMessage.value = accessErrorMessage(error instanceof ApiRequestError ? error.code : undefined, 'Das Konto konnte nicht getrennt werden.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="card p-6" aria-labelledby="access-heading">
    <h2 id="access-heading" class="font-display text-lg font-bold">{{ summary.title }}</h2>
    <p v-if="summary.text" class="mt-1 text-sm text-muted-foreground">{{ summary.text }}</p>

    <ul v-if="access.roles.length" class="mt-2 divide-y divide-border">
      <AccessRoleRow v-for="(entry, index) in access.roles" :key="entry.membershipId" :entry="entry" :trust="trustAt(index)" :account-id="accountId!" :place="placeLabel(organization, entry.scope, entry.scopeId)" :timezone="timezone" @changed="emit('changed')" />
    </ul>
    <ul v-if="access.invitations.length" class="mt-2 divide-y divide-border">
      <OpenInvitation v-for="invitation in access.invitations" :key="invitation.id" :invitation="invitation" :organization="organization" :timezone="timezone" :resend-blocked="hasLeft" @changed="emit('changed')" />
    </ul>

    <p v-if="errorMessage" role="alert" class="mt-4 text-sm text-destructive">{{ errorMessage }}</p>
    <p role="status" class="text-sm text-success" :class="notice ? 'mt-4' : ''">{{ notice }}</p>
    <AccessGrantForm
      v-if="granting" class="mt-5 border-t border-border pt-5" :grantable="access.grantable" :organization-id="organizationId" :organization="organization" :account-id="accountId"
      :person-id="person?.id ?? null" :own-group-id="ownGroupId" :email="person?.email ?? null" @done="finishGranting" @cancel="granting = false"
    />
    <div v-else-if="canGrant || (person && accountId)" class="mt-4 flex flex-wrap gap-2">
      <ShadcnButton v-if="canGrant" type="button" variant="outline" class="min-h-11" @click="startGranting">{{ accountId ? 'Aufgabe hinzufügen' : 'Zugang geben' }}</ShadcnButton>
      <ShadcnButton v-if="person && accountId" type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="disconnect">Konto trennen</ShadcnButton>
    </div>
  </section>
</template>
