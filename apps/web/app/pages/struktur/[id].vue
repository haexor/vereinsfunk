<script setup lang="ts">
import { StorageUsageResponseSchema, type StorageUsageResponse } from '@vereinsfunk/contracts'
import { findValidScope, withScope } from '../../composables/useScope'
import { groupErrorMessage, groupKinds, groupLine, peopleLink } from '../../utils/clubStructure'

// Plan 061: alles, was eine Gruppe betrifft. Die Adresse traegt die Id von Verein, Abteilung oder Mannschaft.
const route = useRoute()
const api = useApiClient()
const { organization, groups, loading, loadError, reload, refresh } = await useClubStructure()

const group = computed(() => groups.value.find((entry) => entry.id === route.params.id) ?? null)
const canManage = computed(() => {
  if (!group.value) return false
  const { scope, organizationId, departmentId } = group.value
  if (scope === 'organization') return useCan('organization.manage', { organizationId })
  return useCan(scope === 'team' ? 'team.manage' : 'department.manage', { organizationId, departmentId: departmentId ?? undefined })
})
const people = computed(() => (group.value && group.value.people !== null && organization.value ? peopleLink(group.value, organization.value) : null))
// "Marke" zeigt immer die oben gewaehlte Gruppe; der Link bringt diese hier mit.
const brandLink = computed(() => {
  if (!group.value || !organization.value) return null
  const { scope, id, organizationId, departmentId } = group.value
  const target = { organizationId, departmentId, teamId: scope === 'team' ? id : null }
  if (!findValidScope([organization.value], target)) return null
  return useCan('brand.manage', { organizationId, departmentId: departmentId ?? undefined, teamId: target.teamId ?? undefined }) ? withScope('/marke', target) : null
})
const path = computed(() => `/v1/${group.value?.scope === 'team' ? 'teams' : 'departments'}/${group.value?.id}`)

// Eine Zusatzangabe: Laesst sie sich nicht laden, fehlt nur diese Karte.
const storage = ref<StorageUsageResponse | null>(null)
useScopedLoad(() => group.value?.id ?? '', async (id, isLatest) => {
  storage.value = null
  if (!id || !group.value) return
  const { scope, organizationId, departmentId } = group.value
  const usage = await api.request('/v1/storage/usage', {
    query: { organizationId, departmentId: departmentId ?? undefined, teamId: scope === 'team' ? id : undefined },
  }, StorageUsageResponseSchema).catch(() => null)
  if (isLatest()) storage.value = usage
})

const renaming = ref(false)
const busy = ref(false)
const errorMessage = ref('')
const message = ref('')
function start() {
  busy.value = true
  errorMessage.value = ''
  message.value = ''
}

async function rename(name: string) {
  start()
  try {
    if (name !== group.value?.name) {
      await api.request(path.value, { method: 'PATCH', body: { name } })
      await refresh()
      message.value = 'Der neue Name ist gespeichert.'
    }
    renaming.value = false
  } catch (error) {
    errorMessage.value = groupErrorMessage(error, 'Der Name konnte nicht geändert werden.')
  } finally {
    busy.value = false
  }
}

async function toggleArchived() {
  const isArchived = group.value?.isArchived ?? false
  start()
  try {
    await api.request(path.value, { method: 'PATCH', body: { archived: !isArchived } })
    await refresh()
    message.value = isArchived ? 'Wieder aktiv.' : 'Archiviert. In der Übersicht steht die Gruppe jetzt unter „Archiviert“.'
  } catch (error) {
    errorMessage.value = groupErrorMessage(error, isArchived ? 'Die Gruppe konnte nicht wiederhergestellt werden.' : 'Die Gruppe konnte nicht archiviert werden.')
  } finally {
    busy.value = false
  }
}

async function remove() {
  if (!group.value) return
  const { name, scope } = group.value
  if (!(await confirmAction({ title: `„${name}“ löschen?`, description: `Das geht nur, wenn die ${groupKinds[scope]} noch keine Inhalte hat. Es lässt sich nicht rückgängig machen.`, action: 'Löschen' }))) return
  start()
  try {
    await api.request(path.value, { method: 'DELETE' })
    await refreshSession().catch(() => undefined)
    await navigateTo('/struktur')
  } catch (error) {
    errorMessage.value = groupErrorMessage(error, 'Die Gruppe konnte nicht gelöscht werden.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader :title="group?.name ?? 'Abteilungen'" back-to="/struktur" back-label="Zurück zu den Abteilungen">
      <template v-if="group">{{ groupLine(group, groups) }}</template>
    </PageHeader>

    <p v-if="loadError" role="alert" class="card p-5 text-sm text-destructive">{{ loadError }}</p>
    <p v-else-if="loading && !group" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <EmptyState v-else-if="!group" class="card">Diese Gruppe gibt es nicht, oder du darfst sie nicht sehen.</EmptyState>
    <div v-else class="grid max-w-3xl gap-5">
      <div v-if="renaming" class="card p-6">
        <GroupNameForm :label="`Name der ${groupKinds[group.scope]}`" action="Speichern" :initial="group.name" :busy="busy" :error="errorMessage" @save="rename" @cancel="renaming = false; errorMessage = ''" />
      </div>
      <div v-else-if="people || brandLink || canManage" class="flex flex-wrap gap-2">
        <NuxtLink v-if="people" :to="people.to" class="focus-ring inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-white">{{ people.label }}</NuxtLink>
        <ShadcnButton v-if="brandLink" as-child variant="outline" class="min-h-11"><NuxtLink :to="brandLink">Marke ändern</NuxtLink></ShadcnButton>
        <template v-if="canManage && group.scope !== 'organization'">
          <ShadcnButton variant="outline" class="min-h-11" :disabled="busy" @click="renaming = true; message = ''; errorMessage = ''">Umbenennen</ShadcnButton>
          <ShadcnButton variant="outline" class="min-h-11" :disabled="busy" @click="toggleArchived">{{ group.isArchived ? 'Wiederherstellen' : 'Archivieren' }}</ShadcnButton>
          <ShadcnButton variant="ghost" class="min-h-11 text-destructive" :disabled="busy" @click="remove">Löschen</ShadcnButton>
        </template>
      </div>
      <p v-if="errorMessage && !renaming" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
      <p v-if="message" role="status" class="text-sm text-success">{{ message }}</p>

      <GroupModules :group="group" />

      <GroupRules :group="group" :groups="groups" @changed="reload" />

      <section v-if="storage" class="card p-6" aria-label="Speicher">
        <!-- Ohne eigene Grenze gilt die des Vereins. -->
        <p v-if="storage.limitBytes === null" class="flex justify-between gap-4 text-sm"><span class="font-semibold">Speicher</span><span>{{ formatBytes(storage.usedBytes) }}</span></p>
        <UsageBar v-else label="Speicher" :used="storage.usedBytes" :max="storage.limitBytes" :format-value="formatBytes" />
      </section>
    </div>
  </div>
</template>
