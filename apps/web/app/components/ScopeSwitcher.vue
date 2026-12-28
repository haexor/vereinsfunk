<script setup lang="ts">
import { fromScopeSelection, selectableTeams, toScopeSelection, type ActiveScope } from '../composables/useScope'
import type { SessionScope } from '../composables/useSession'

const props = defineProps<{
  organizations: readonly SessionScope[]
  organization: SessionScope
}>()
const scope = defineModel<ActiveScope | null>('scope', { required: true })

const activeDepartment = computed(
  () => props.organization.departments.find((item) => item.id === scope.value?.departmentId) ?? null,
)
const activeTeam = computed(
  () => activeDepartment.value?.teams.find((item) => item.id === scope.value?.teamId) ?? null,
)
const activeScopeName = computed(
  () => activeTeam.value?.name ?? activeDepartment.value?.name ?? props.organization.organizationName,
)
// Gleichnamige Abteilungen verschiedener Vereine unterscheidet nur der Vereinsname.
const kindLabel = (kind: string, organization: SessionScope) =>
  props.organizations.length > 1 ? `${kind} · ${organization.organizationName}` : kind
const activeScopeKind = computed(() =>
  activeTeam.value ? kindLabel('Mannschaft', props.organization)
    : activeDepartment.value ? kindLabel('Abteilung', props.organization) : 'Verein',
)
const hasChoice = computed(() => props.organizations.length > 1 || props.organization.departments.length > 0)

// Eine Liste ueber alle Vereine: der Wert traegt deshalb den Verein und die Auswahl darin.
const selectionValue = (organizationId: string, selection: string) => `${organizationId}|${selection}`
const selection = computed({
  get: () => selectionValue(props.organization.organizationId, toScopeSelection(scope.value)),
  set: (value: string) => {
    const [organizationId, inOrganization = ''] = value.split('|')
    const organization = props.organizations.find((item) => item.organizationId === organizationId)
    const selected = organization && fromScopeSelection(organization, inOrganization)
    if (selected) scope.value = selected
  },
})
</script>

<template>
  <Select v-if="hasChoice" v-model="selection">
    <SelectTrigger
      :aria-label="`Gruppe wählen, aktuell ${activeScopeName}, ${activeScopeKind}`"
      class="w-auto min-w-0 max-w-full border-0 px-2 py-1"
    >
      <span>
        <span class="block truncate font-semibold">{{ activeScopeName }}</span>
        <span class="block truncate text-xs text-muted-foreground">{{ activeScopeKind }}</span>
      </span>
    </SelectTrigger>
    <SelectContent>
      <template v-for="item in organizations" :key="item.organizationId">
        <SelectItem :value="selectionValue(item.organizationId, 'organization')">{{ item.organizationName }} · Verein</SelectItem>
        <template v-for="department in item.departments" :key="department.id">
          <SelectItem :value="selectionValue(item.organizationId, `department:${department.id}`)">{{ department.name }} · {{ kindLabel('Abteilung', item) }}</SelectItem>
          <SelectItem
            v-for="team in selectableTeams(item, department)"
            :key="team.id"
            :value="selectionValue(item.organizationId, `team:${team.id}`)"
            >{{ team.name }} · {{ kindLabel('Mannschaft', item) }}</SelectItem
          >
        </template>
      </template>
    </SelectContent>
  </Select>
  <div v-else class="min-w-0 px-2 text-sm">
    <span class="block truncate font-semibold">{{ activeScopeName }}</span>
    <span class="block text-xs text-muted-foreground">{{ activeScopeKind }}</span>
  </div>
</template>
