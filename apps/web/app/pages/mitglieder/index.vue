<script setup lang="ts">
import { PeopleListResponseSchema, type PeopleFilter, type PeopleListResponse, type PersonListItem } from '@vereinsfunk/contracts'
import { refDebounced } from '@vueuse/core'
import { ApiRequestError } from '../../utils/apiClient'
import { initialsOf } from '../../utils/initials'
import { CONSENT_STATES, filterFromQuery, filterToQuery, personLine } from '../../utils/peopleList'

// Plan 061: alle, die zur gewaehlten Gruppe gehoeren, mit und ohne Konto. Wer was sieht, bestimmt die API.
const route = useRoute()
const router = useRouter()
const api = useApiClient()
const { organizationId, departmentId, teamId, organization, organizationTimezone } = await useActiveScope()

const people = ref<PersonListItem[]>([])
const counts = ref<PeopleListResponse['counts'] | null>(null)
const hasMore = ref(false)
const looseInvitations = ref<PeopleListResponse['looseInvitations']>([])
// Zaehlt, was der Server geliefert hat, nicht die sichtbaren Zeilen: Doppelte fallen beim Nachladen heraus.
const offset = ref(0)
const loading = ref(true)
const loadError = ref('')
const isForbidden = ref(false)
// Allein die Adresse traegt den Filter, damit auch ein Klick im Menue ihn zuruecksetzt.
const filter = computed<PeopleFilter>({
  get: () => filterFromQuery(route.query.filter),
  set: (value) => { void router.replace({ query: { ...route.query, filter: filterToQuery(value) } }) },
})
const query = ref('')
const search = refDebounced(query, 250)
const includeLeft = ref(false)

const loadPage = (offset = 0) => api.request(`/v1/organizations/${organizationId.value}/people`, {
  query: { departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined, filter: filter.value, q: search.value.trim() || undefined, includeLeft: includeLeft.value || undefined, offset },
}, PeopleListResponseSchema)

const moreRuns = useLatestRequest()
const loadingMore = ref(false)
const moreFailed = ref(false)
watch([organizationId, departmentId, teamId], () => { people.value = []; counts.value = null; looseInvitations.value = [] })
const { ready, reload } = useScopedLoad(() => [organizationId.value, departmentId.value, teamId.value, filter.value, search.value, includeLeft.value].join('|'), async (_key, isLatest) => {
  // Eine laufende Nachladung gehoert zur Liste davor.
  moreRuns.begin()
  loadingMore.value = false
  moreFailed.value = false
  loadError.value = ''
  isForbidden.value = false
  if (!organizationId.value) { loading.value = false; return }
  loading.value = true
  try {
    const page = await loadPage()
    if (!isLatest()) return
    people.value = page.items
    offset.value = page.items.length
    counts.value = page.counts
    hasMore.value = page.hasMore
    looseInvitations.value = page.looseInvitations
    // Der Knopf fuer offene Einwilligungen fehlt ohne das Recht darauf; der Filter darf dann nicht stehen bleiben.
    if (page.counts.consentOpen === null && filter.value === 'consent_open') filter.value = 'all'
  } catch (error) {
    if (!isLatest()) return
    people.value = []
    hasMore.value = false
    looseInvitations.value = []
    isForbidden.value = error instanceof ApiRequestError && error.code === 'forbidden'
    loadError.value = isForbidden.value
      ? 'Du darfst die Mitglieder dieser Gruppe nicht sehen.'
      : 'Die Mitglieder konnten nicht geladen werden. Bitte lade die Seite neu.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

async function showMore() {
  const isLatest = moreRuns.begin()
  loadingMore.value = true
  moreFailed.value = false
  try {
    const page = await loadPage(offset.value)
    if (!isLatest()) return
    offset.value += page.items.length
    // Kommt inzwischen jemand dazu, verschiebt sich die Seite und eine schon gezeigte Person steht noch einmal darin.
    const shown = new Set(people.value.map(keyOf))
    people.value = [...people.value, ...page.items.filter((person) => !shown.has(keyOf(person)))]
    hasMore.value = page.hasMore
  } catch {
    if (isLatest()) moreFailed.value = true
  } finally {
    if (isLatest()) loadingMore.value = false
  }
}

const keyOf = (person: PersonListItem) => person.personId ?? person.accountId!
const lineOf = (person: PersonListItem) => organization.value ? personLine(person, organization.value, { organizationId: organizationId.value!, departmentId: departmentId.value, teamId: teamId.value }) : ''
const options = computed(() => [
  { value: 'all' as const, label: 'Alle', count: counts.value?.all },
  ...(counts.value && counts.value.consentOpen !== null ? [{ value: 'consent_open' as const, label: 'Einwilligung offen', count: counts.value.consentOpen }] : []),
  { value: 'with_access' as const, label: 'Mit Zugang', count: counts.value?.withAccess },
])
const canAdd = computed(() => organizationId.value !== null && useCan('directory.read', { organizationId: organizationId.value, departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined }))
const emptyText = computed(() => {
  if (search.value.trim()) return 'Niemand mit diesem Namen.'
  if (filter.value === 'consent_open') return 'Hier ist keine Einwilligung offen.'
  return filter.value === 'with_access' ? 'Hier hat noch niemand Zugang.' : 'Noch keine Mitglieder. Füge die erste Person hinzu.'
})
</script>

<template>
  <div>
    <PageHeader title="Mitglieder">
      Alle, die dazugehören, mit und ohne Zugang.
      <template v-if="canAdd" #actions>
        <NuxtLink to="/mitglieder/neu" class="focus-ring inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-white">Person hinzufügen</NuxtLink>
      </template>
    </PageHeader>

    <ListFilterBar v-if="!isForbidden" v-model:query="query" v-model:filter="filter" search-label="Name suchen" :options="options">
      <label class="inline-flex min-h-11 items-center gap-2 text-sm"><input v-model="includeLeft" type="checkbox" class="focus-ring h-4 w-4 accent-primary" /> Ausgetretene einbeziehen</label>
    </ListFilterBar>

    <p v-if="loadError" role="alert" class="card p-5 text-sm text-destructive">{{ loadError }}</p>
    <p v-else-if="loading && !people.length" class="card p-8 text-center text-sm text-muted-foreground">Mitglieder werden geladen …</p>
    <EmptyState v-else-if="!people.length" class="card">{{ emptyText }}</EmptyState>
    <template v-else>
      <ul class="card divide-y divide-border overflow-hidden" :aria-busy="loading">
        <li v-for="person in people" :key="keyOf(person)">
          <ListRow :title="person.name" :detail="lineOf(person)" :to="person.personId ? `/personen/${person.personId}` : `/mitglieder/konto/${person.accountId}`">
            <span aria-hidden="true" class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-ink">{{ initialsOf(person.name) }}</span>
            <template v-if="person.consent" #action><span :class="CONSENT_STATES[person.consent].tone">{{ CONSENT_STATES[person.consent].label }}</span></template>
          </ListRow>
        </li>
      </ul>
      <div v-if="hasMore" class="mt-3 text-center">
        <p v-if="moreFailed" role="alert" class="mb-2 text-sm text-destructive">Weitere Mitglieder konnten nicht geladen werden.</p>
        <ShadcnButton class="min-h-11" variant="outline" :disabled="loadingMore || loading" @click="showMore">Mehr anzeigen</ShadcnButton>
      </div>
    </template>

    <!-- Etwa vom Assistenten verschickt oder von jemandem, der inzwischen ausgetreten ist: Oben gibt es dazu keine Zeile. -->
    <section v-if="looseInvitations.length && !search.trim() && filter !== 'consent_open'" class="card mt-6 px-6 pb-2 pt-6" aria-labelledby="invitations-heading">
      <h2 id="invitations-heading" class="font-display text-lg font-bold">Weitere offene Einladungen</h2>
      <ul class="divide-y divide-border">
        <OpenInvitation v-for="invitation in looseInvitations" :key="invitation.id" :invitation="invitation" :resend-blocked="invitation.personLeft" :organization="organization" :timezone="organizationTimezone" @changed="reload" />
      </ul>
    </section>
  </div>
</template>
