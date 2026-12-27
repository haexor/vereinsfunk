<script setup lang="ts">
import { defaultGroup, emptyForm, manageableGroups, type EntryKind } from '../../utils/calendarEntry'

// Plan 062: ein neues Spiel oder ein neuer Termin.
const route = useRoute()
const { organizationId, organization, scope } = await useActiveScope()
const { entries: moduleEntries } = await useScopeModules()

const groups = computed(() => ({
  spiel: organization.value ? manageableGroups(organization.value, moduleEntries.value, 'fixture.manage') : [],
  termin: organization.value ? manageableGroups(organization.value, moduleEntries.value, 'event.manage') : [],
}))
const kinds = computed(() => ([{ value: 'spiel', label: 'Spiel' }, { value: 'termin', label: 'Termin' }] as const).filter((kind) => groups.value[kind.value].length))
const chosen = ref<EntryKind>(route.query.art === 'termine' ? 'termin' : 'spiel')
const kind = computed<EntryKind>(() => (groups.value[chosen.value].length ? chosen.value : kinds.value[0]?.value ?? 'spiel'))
const day = /^\d{4}-\d{2}-\d{2}$/.test(String(route.query.tag)) ? String(route.query.tag) : ''
const initial = computed(() => emptyForm(defaultGroup(groups.value[kind.value], scope.value ?? { departmentId: null, teamId: null }), day))
</script>

<template>
  <div>
    <PageHeader title="Eintragen" back-to="/kalender" back-label="Zurück zum Kalender">Steht danach im Kalender eures Vereins.</PageHeader>

    <EmptyState v-if="!organizationId || !kinds.length" class="card">Hier darfst du nichts eintragen.</EmptyState>
    <div v-else class="grid max-w-xl gap-4">
      <ListFilterBar v-if="kinds.length > 1" :filter="kind" :options="kinds" @update:filter="chosen = $event" />
      <CalendarEntryForm :key="organizationId" :kind="kind" :initial="initial" :groups="groups[kind]" :organization-id="organizationId" :entry-id="null" />
    </div>
  </div>
</template>
