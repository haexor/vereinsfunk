<script setup lang="ts">
import { groupErrorMessage, groupLine, groupSections, peopleCount, type ClubGroup } from '../../utils/clubStructure'

// Plan 061: So ist der Verein gegliedert. Verwaltet wird auf der Seite jeder Gruppe.
const api = useApiClient()
const logoOf = useGroupLogo()
const { organizationId, groups, loading, loadError, refresh } = await useClubStructure()

const club = computed(() => groups.value.find((group) => group.scope === 'organization'))
const sections = computed(() => groupSections(groups.value))
const groupLogo = (group: ClubGroup) => logoOf({ organizationId: group.organizationId, departmentId: group.departmentId, teamId: group.scope === 'team' ? group.id : null })

// Die Seite zeigt immer den ganzen Verein, gleich welche Gruppe oben gewaehlt ist.
const canManageClub = computed(() => useCan('organization.manage', { organizationId: organizationId.value ?? '' }))
const canAddTeam = (department: ClubGroup) => department.scope === 'department' && useCan('team.manage', { organizationId: department.organizationId, departmentId: department.id })
const canManageAny = computed(() => canManageClub.value || groups.value.some(canAddTeam))

// 'department' oder die Abteilung, die eine Mannschaft bekommt.
const adding = ref<string | null>(null)
const busy = ref(false)
const errorMessage = ref('')
function open(target: string | null) {
  adding.value = target
  errorMessage.value = ''
}
watch(organizationId, () => open(null))

async function create(name: string) {
  const target = adding.value
  if (!target || !organizationId.value) return
  busy.value = true
  errorMessage.value = ''
  try {
    const path = target === 'department' ? `/v1/organizations/${organizationId.value}/departments` : `/v1/departments/${target}/teams`
    await api.request(path, { method: 'POST', body: { name } })
    open(null)
    await refresh()
  } catch (error) {
    errorMessage.value = groupErrorMessage(error, target === 'department' ? 'Die Abteilung konnte nicht angelegt werden.' : 'Die Mannschaft konnte nicht angelegt werden.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Abteilungen">
      So ist dein Verein gegliedert.<template v-if="canManageAny"> Öffne eine Gruppe, um sie umzubenennen, zu archivieren oder zu löschen.</template>
      <template v-if="canManageClub" #actions>
        <ShadcnButton class="min-h-11" @click="open('department')">Abteilung anlegen</ShadcnButton>
      </template>
    </PageHeader>

    <p v-if="loadError" role="alert" class="card p-5 text-sm text-destructive">{{ loadError }}</p>
    <p v-else-if="loading && !groups.length" class="card p-8 text-center text-sm text-muted-foreground">Abteilungen werden geladen …</p>
    <div v-else class="grid gap-5">
      <div v-if="adding === 'department'" class="card p-6">
        <GroupNameForm label="Name der Abteilung" action="Anlegen" :busy="busy" :error="errorMessage" @save="create" @cancel="open(null)" />
      </div>

      <div v-if="club && canManageClub" class="card overflow-hidden">
        <ListRow :title="club.name" detail="Regeln für den ganzen Verein" :to="`/struktur/${club.id}`">
          <GroupLogo :name="club.name" :logo-url="groupLogo(club)" />
          <template #action><span class="font-normal text-muted-foreground">{{ peopleCount(club.people) }}</span></template>
        </ListRow>
      </div>

      <section v-for="{ department, teams } in sections.active" :key="department.id" class="card overflow-hidden" :aria-label="department.name">
        <ul class="divide-y divide-border">
          <li v-for="group in [department, ...teams]" :key="group.id" :class="group === department ? '' : 'pl-6 sm:pl-10'">
            <ListRow :title="group.name" :to="`/struktur/${group.id}`">
              <GroupLogo :name="group.name" :logo-url="groupLogo(group)" />
              <template #action><span class="font-normal text-muted-foreground">{{ peopleCount(group.people) }}</span></template>
            </ListRow>
          </li>
          <li v-if="canAddTeam(department)" class="px-5 py-2 sm:px-6">
            <div v-if="adding === department.id" class="py-3">
              <GroupNameForm :label="`Neue Mannschaft in ${department.name}`" action="Anlegen" :busy="busy" :error="errorMessage" @save="create" @cancel="open(null)" />
            </div>
            <ShadcnButton v-else variant="ghost" class="min-h-11" :aria-label="`Mannschaft in ${department.name} anlegen`" @click="open(department.id)">+ Mannschaft</ShadcnButton>
          </li>
        </ul>
      </section>
      <EmptyState v-if="!sections.active.length" class="card">Noch keine Abteilungen.</EmptyState>

      <section v-if="sections.archived.length" class="card overflow-hidden" aria-labelledby="archived-heading">
        <h2 id="archived-heading" class="px-5 pb-2 pt-6 font-display text-lg font-bold sm:px-6">Archiviert</h2>
        <ul class="divide-y divide-border">
          <li v-for="group in sections.archived" :key="group.id">
            <ListRow :title="group.name" :detail="groupLine({ ...group, people: null, isArchived: false }, groups)" :to="`/struktur/${group.id}`">
              <GroupLogo :name="group.name" :logo-url="groupLogo(group)" />
              <template #action><span class="font-normal text-muted-foreground">{{ peopleCount(group.people) }}</span></template>
            </ListRow>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
