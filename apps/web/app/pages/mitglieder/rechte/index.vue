<script setup lang="ts">
import { grantedPermissions, adminPermissions, isAdjusted } from '@vereinsfunk/authorization'
import { MemberSchema } from '@vereinsfunk/contracts'
import { adminLabels } from '../../../composables/permissionLabels'
import { roleLabels } from '../../../composables/roleLabels'
import { initialsOf } from '../../../utils/initials'

// specs/009: die Zuteilungen der oben gewaehlten Gruppe. Personen ohne Konto haben keine.
const api = useApiClient()
const { organizationId, departmentId, teamId, level } = await useActiveScope()
const members = ref<ReturnType<typeof MemberSchema.parse>[]>([])
const loading = ref(true)
const loadError = ref('')

const mayAssign = computed(() => organizationId.value !== null
  && useCan('member.invite', { organizationId: organizationId.value, departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined }))

const { ready } = useScopedLoad(() => organizationId.value, async (id, isLatest) => {
  loadError.value = ''
  loading.value = true
  try {
    const response = id ? await api.request(`/v1/organizations/${id}/members`, {}, MemberSchema.array()) : []
    if (isLatest()) members.value = response
  } catch {
    if (!isLatest()) return
    members.value = []
    loadError.value = 'Die Zuteilungen konnten nicht geladen werden. Bitte lade die Seite neu.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const assignments = computed(() => {
  const groupId = teamId.value ?? departmentId.value ?? organizationId.value
  return members.value
    .flatMap((member) => member.roles
      .filter((entry) => entry.scope === level.value && entry.scopeId === groupId && (!entry.expiresAt || new Date(entry.expiresAt) > new Date()))
      .map((entry) => {
        const added = entry.added ?? []
        const removed = entry.removed ?? []
        const held = grantedPermissions({ role: entry.role, added, removed } as Parameters<typeof grantedPermissions>[0])
        return {
          id: entry.membershipId,
          name: member.displayName,
          role: roleLabels[entry.role],
          isAdmin: adminPermissions.every((permission) => held.has(permission)),
          isAdjusted: isAdjusted(added, removed),
        }
      }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
})
</script>

<template>
  <div>
    <PageHeader title="Rechte">Wer in der oben gewählten Gruppe was darf.</PageHeader>

    <p v-if="!mayAssign" class="card p-6 text-sm">In dieser Gruppe vergibst du keine Rechte. Wähle oben eine Gruppe, in der du Admin bist.</p>
    <p v-else-if="loadError" role="alert" class="text-sm text-destructive">{{ loadError }}</p>
    <p v-else-if="loading" class="text-sm text-muted-foreground">Wird geladen …</p>
    <template v-else>
      <ul v-if="assignments.length" class="card divide-y divide-border overflow-hidden">
        <li v-for="item in assignments" :key="item.id">
          <ListRow :title="item.name" :detail="[item.role, item.isAdmin && item.role !== adminLabels[level] ? adminLabels[level] : '', item.isAdjusted ? 'angepasst' : ''].filter(Boolean).join(' · ')" :to="`/mitglieder/rechte/${item.id}?scope=${level}`">
            <span aria-hidden="true" class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-ink">{{ initialsOf(item.name) }}</span>
          </ListRow>
        </li>
      </ul>
      <EmptyState v-else class="card">Hier hat noch niemand Zugang.</EmptyState>
      <p class="mt-4 text-sm text-muted-foreground">
        Rechte hat nur, wer ein Konto hat. Alle anderen lädst du über
        <NuxtLink to="/mitglieder" class="focus-ring font-semibold underline">Mitglieder</NuxtLink> ein.
      </p>
    </template>
  </div>
</template>
