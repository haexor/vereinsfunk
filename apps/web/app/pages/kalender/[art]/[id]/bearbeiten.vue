<script setup lang="ts">
import { UuidSchema } from '@vereinsfunk/contracts'
import { entryErrorText, formFromOccasion, manageableGroups } from '../../../../utils/calendarEntry'

// Plan 062: ein von Hand eingetragenes Spiel oder einen Termin aendern oder loeschen.
definePageMeta({ validate: ({ params }) => ['spiel', 'termin'].includes(String(params.art)) && UuidSchema.safeParse(params.id).success })
const route = useRoute()
const kind = route.params.art === 'spiel' ? 'spiel' : 'termin'
const id = String(route.params.id)
const api = useApiClient()
const { organizationId, organization, organizationTimezone: timezone } = await useActiveScope()
const { entries: moduleEntries, isEnabled: isModuleEnabled } = await useScopeModules()
const { occasion, posts, loading, failed, ready } = useClubOccasion(kind, id, organizationId, computed(() => isModuleEnabled('social_media')))
await ready

const groups = computed(() => (organization.value ? manageableGroups(organization.value, moduleEntries.value, kind === 'spiel' ? 'fixture.manage' : 'event.manage') : []))
const initial = computed(() => (occasion.value ? formFromOccasion(kind, occasion.value.row, timezone.value) : null))
const editable = computed(() => occasion.value?.row.source_id === null && groups.value.some((group) => group.value === initial.value?.group))

const removing = ref(false)
const removeError = ref('')
async function remove() {
  const date = initial.value?.date
  if (!(await confirmAction({ title: kind === 'spiel' ? 'Spiel löschen?' : 'Termin löschen?', description: 'Er verschwindet aus dem Kalender. Zum Absagen geh zurück und wähle „Absagen“.', action: 'Löschen' }))) return
  removing.value = true
  removeError.value = ''
  try {
    await api.request(`/v1/${kind === 'spiel' ? 'fixtures' : 'club-events'}/${id}`, { method: 'DELETE' })
    await navigateTo(date ? `/kalender?monat=${date.slice(0, 7)}` : '/kalender', { replace: true })
  } catch (failure) {
    removeError.value = entryErrorText(failure)
  } finally {
    removing.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Bearbeiten" :back-to="`/kalender/${kind}/${id}`" back-label="Zurück zum Eintrag" />

    <p v-if="failed" role="alert" class="card p-5 text-sm text-destructive">Der Eintrag konnte nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-else-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <EmptyState v-else-if="!editable || !initial || !organizationId" class="card">Diesen Eintrag kannst du nicht ändern.</EmptyState>
    <div v-else class="grid max-w-xl gap-4">
      <CalendarEntryForm :key="id" :kind="kind" :initial="initial" :groups="groups" :organization-id="organizationId" :entry-id="id">
        <p v-if="posts.length" class="text-sm text-warning">Dazu gibt es schon einen Beitrag. Ist er freigegeben, muss er nach einer Änderung neu freigegeben werden.</p>
      </CalendarEntryForm>
      <div>
        <ShadcnButton type="button" variant="ghost" class="min-h-11 text-destructive" :disabled="removing" @click="remove">{{ kind === 'spiel' ? 'Spiel löschen' : 'Termin löschen' }}</ShadcnButton>
        <p v-if="removeError" role="alert" class="mt-2 text-sm text-destructive">{{ removeError }}</p>
      </div>
    </div>
  </div>
</template>
