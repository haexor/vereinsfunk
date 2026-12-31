<script setup lang="ts">
import { adminPermissions, withPermission, type Permission, type Role } from '@vereinsfunk/authorization'
import { MembershipPermissionsSchema, ScopeLevelSchema, type MembershipPermissions } from '@vereinsfunk/contracts'
import { roleLabels } from '../../../composables/roleLabels'
import { ApiRequestError } from '../../../utils/apiClient'
import { accessErrorMessage, placeLabel } from '../../../utils/personAccess'

const route = useRoute()
const router = useRouter()
const api = useApiClient()
const session = await useSession()
const { organizationId, departmentId, teamId, organization } = await useActiveScope()
// Wer oben die Gruppe wechselt, will nicht weiter an der alten schalten. Der erste Aufruf von einer
// Person aus darf eine andere Gruppe zeigen.
watch(() => [organizationId.value, departmentId.value, teamId.value].join('|'), () => { void router.push('/mitglieder/rechte') })

const data = ref<MembershipPermissions | null>(null)
const loadError = ref('')
const isForbidden = ref(false)
const errorMessage = ref('')
const busy = ref(false)

const path = () => `/v1/memberships/${ScopeLevelSchema.catch('team').parse(route.query.scope)}/${String(route.params.id)}/permissions`

const { reload, ready } = useScopedLoad(() => path(), async (url, isLatest) => {
  loadError.value = ''
  isForbidden.value = false
  try {
    const response = await api.request(url, {}, MembershipPermissionsSchema)
    if (isLatest()) data.value = response
  } catch (error) {
    if (!isLatest()) return
    data.value = null
    isForbidden.value = error instanceof ApiRequestError && error.code === 'forbidden'
    loadError.value = isForbidden.value
      ? 'Du darfst diese Rechte nicht sehen.'
      : 'Die Rechte konnten nicht geladen werden. Vielleicht gibt es die Zuteilung nicht mehr.'
  }
})
await ready

// Jeder Schalter speichert sofort; `expected` verhindert, dass eine fremde Aenderung untergeht.
async function change(permissions: Permission[], isOn: boolean) {
  const current = data.value
  if (!current || busy.value) return
  // Niemand vergibt, was er selbst nicht hat: ein eigenes Recht ist vielleicht nicht zurueckzuholen.
  const isOwnLoss = current.userId === session.value?.userId && !isOn
  const isOwnAdmin = isOwnLoss && permissions.includes(adminPermissions[0]!)
  if (isOwnLoss && !(await confirmAction(isOwnAdmin
    ? { title: 'Eigene Admin-Rolle abgeben?', description: 'Hast du sie nicht auch über eine andere Aufgabe, kannst du danach hier keine Rechte mehr vergeben und sie nicht selbst zurückholen.', action: 'Abgeben' }
    : { title: 'Eigenes Recht abgeben?', description: 'Hast du es nicht auch über eine andere Aufgabe, kannst du es dir nicht selbst zurückgeben.', action: 'Abgeben' }))) return

  busy.value = true
  errorMessage.value = ''
  const grant = { role: current.role as Role, added: current.added as Permission[], removed: current.removed as Permission[] }
  try {
    await api.request(path(), { method: 'PATCH', body: { ...withPermission(grant, permissions, isOn), expected: { added: current.added, removed: current.removed } } })
    if (current.userId === session.value?.userId) await refreshSession().catch(() => undefined)
  } catch (error) {
    const code = error instanceof ApiRequestError ? error.code : undefined
    errorMessage.value = code === 'conflict'
      ? 'Inzwischen hat jemand anderes etwas geändert. Du siehst jetzt den neuen Stand. Bitte schalte noch einmal.'
      : accessErrorMessage(code, 'Die Änderung konnte nicht gespeichert werden.')
  }
  await reload()
  busy.value = false
  // Nur wer die Seite jetzt nicht mehr lesen darf, war nirgendwo sonst Admin.
  if (isOwnAdmin && isForbidden.value) await router.push('/mitglieder/rechte')
}
</script>

<template>
  <div>
    <PageHeader :title="data?.displayName ?? 'Rechte'" back-to="/mitglieder/rechte" back-label="Alle Zuteilungen">
      <!-- Von einer Person aus kann es eine andere Gruppe sein als die oben gewaehlte: immer nennen. -->
      <template v-if="data">{{ [placeLabel(organization, data.scope, data.scopeId), `Vorlage: ${roleLabels[data.role]}`].filter(Boolean).join(' · ') }}</template>
    </PageHeader>

    <p v-if="loadError" role="alert" class="text-sm text-destructive">{{ loadError }}</p>
    <p v-if="errorMessage" role="alert" class="mb-4 text-sm text-destructive">{{ errorMessage }}</p>
    <template v-if="data">
      <p v-if="data.otherAssignments" class="mb-4 text-sm text-muted-foreground">Diese Person hat in dieser Gruppe mehrere Aufgaben. Ein Recht gilt, sobald eine davon es enthält.</p>
      <p v-if="data.scope !== 'organization'" class="mb-4 text-sm text-muted-foreground">Hier steht nur diese Zuteilung. Rechte aus {{ data.scope === 'team' ? 'Verein oder Abteilung' : 'dem Verein' }} gelten zusätzlich.</p>
      <PermissionSwitches :data="data" :busy="busy" @change="change" />
    </template>
  </div>
</template>
