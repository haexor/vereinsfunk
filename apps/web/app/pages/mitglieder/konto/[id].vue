<script setup lang="ts">
import { AccountRecordSchema, DirectoryPersonSchema, type AccountRecord, type DirectoryPerson } from '@vereinsfunk/contracts'
import { ApiRequestError } from '../../../utils/apiClient'
import { accessErrorMessage, placeLabel } from '../../../utils/personAccess'

// Plan 061: ein Konto mit Zugang, zu dem es im Verzeichnis (noch) keine Person gibt.
const route = useRoute()
const api = useApiClient()
const { organizationId, organization, organizationTimezone } = await useActiveScope()
const accountId = computed(() => String(route.params.id))

const account = ref<AccountRecord | null>(null)
const people = ref<DirectoryPerson[]>([])
const isMissing = ref(false)
const loadError = ref('')
watch([organizationId, accountId], () => { account.value = null; people.value = [] })
const { ready, reload } = useScopedLoad(() => `${organizationId.value}|${accountId.value}`, async (_key, isLatest) => {
  loadError.value = ''
  isMissing.value = false
  if (!organizationId.value) return
  try {
    const [record, directory] = await Promise.all([
      api.request(`/v1/organizations/${organizationId.value}/accounts/${accountId.value}`, {}, AccountRecordSchema),
      api.request(`/v1/organizations/${organizationId.value}/directory-people`, {}, DirectoryPersonSchema.array()),
    ])
    if (!isLatest()) return
    account.value = record
    people.value = directory.filter((person) => person.profileId === null && person.status !== 'left')
  } catch (error) {
    if (!isLatest()) return
    account.value = null
    isMissing.value = error instanceof ApiRequestError && error.code === 'not_found'
    if (!isMissing.value) loadError.value = 'Das Konto konnte nicht geladen werden. Bitte lade die Seite neu.'
  }
})
await ready

// Zwei Personen koennen gleich heissen: Gruppe und Geburtsjahr unterscheiden sie.
function detailOf(person: DirectoryPerson): string {
  const places = person.assignments.length
    ? person.assignments.map(({ departmentId, teamId }) => placeLabel(organization.value, teamId ? 'team' : 'department', teamId ?? departmentId))
    : [placeLabel(organization.value, 'organization', person.organizationId)]
  return [...places, person.birthYear ? `Jahrgang ${person.birthYear}` : null].filter(Boolean).join(', ')
}

const chosenId = ref('')
watch(account, (value) => { chosenId.value = value?.suggestedPerson?.id ?? '' }, { immediate: true })
const options = computed(() => [{ label: 'Personen ohne Konto', items: people.value.map((person) => ({ value: person.id, label: `${person.firstName} ${person.lastName}`, description: detailOf(person) })) }])
const connecting = ref(false)
const connectError = ref('')

async function connect() {
  const person = people.value.find((item) => item.id === chosenId.value)
  if (!person || !account.value) return
  if (!(await confirmAction({
    title: `Gehört das Konto ${person.firstName} ${person.lastName} (${detailOf(person)})?`,
    description: `Konto und Person stehen danach in einer Zeile. Du kannst sie wieder trennen.${person.isMinor ? ' Beiträge dieses Kontos gelten dann als von Minderjährigen verfasst.' : ''}`,
    action: 'Verbinden',
    isHarmless: true,
  }))) return
  connecting.value = true
  connectError.value = ''
  try {
    await api.request(`/v1/directory-people/${person.id}`, { method: 'PATCH', body: { profileId: accountId.value } }, DirectoryPersonSchema)
    await navigateTo(`/personen/${person.id}`, { replace: true })
  } catch (error) {
    connectError.value = accessErrorMessage(error instanceof ApiRequestError ? error.code : undefined, 'Das Konto konnte nicht verbunden werden.')
  } finally {
    connecting.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader :title="account?.name ?? 'Konto'" back-to="/mitglieder" back-label="Zurück zu den Mitgliedern" />

    <p v-if="isMissing" class="card p-6 text-sm">Dieses Konto hat keinen Zugang, oder du darfst ihn nicht sehen.</p>
    <p v-if="loadError" role="alert" class="card p-6 text-sm text-destructive">{{ loadError }}</p>
    <div v-if="account" class="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <PersonAccessCard :key="account.accountId" :access="account.access" :account-id="account.accountId" :person="null" :organization-id="organizationId!" :organization="organization" :timezone="organizationTimezone" @changed="reload" />
      <section class="card p-6" aria-labelledby="connect-heading">
        <h2 id="connect-heading" class="font-display text-lg font-bold">Wer ist das?</h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ account.suggestedPerson ? `${account.suggestedPerson.name} hat dieselbe E-Mail-Adresse.` : people.length ? 'Verbinde das Konto mit der Person im Verzeichnis.' : 'Im Verzeichnis gibt es niemanden ohne Konto.' }}</p>
        <form v-if="people.length" class="mt-4 grid gap-4" @submit.prevent="connect">
          <SearchableSelect v-model="chosenId" :groups="options" placeholder="Person wählen" />
          <p v-if="connectError" role="alert" class="text-sm text-destructive">{{ connectError }}</p>
          <ShadcnButton type="submit" variant="outline" class="min-h-11" :disabled="connecting || !chosenId">{{ connecting ? 'Wird verbunden …' : 'Verbinden' }}</ShadcnButton>
        </form>
      </section>
    </div>
  </div>
</template>
