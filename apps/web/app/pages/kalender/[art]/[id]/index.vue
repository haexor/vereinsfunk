<script setup lang="ts">
import { FixtureStatusSchema, UuidSchema } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { anchorScopes, canUsePermissionAtScope } from '../../../../modules/registry'
import { entryErrorText, formFromOccasion, manageableGroups } from '../../../../utils/calendarEntry'
import { dayLabel, eventEntry, fixtureEntry, occasionState } from '../../../../utils/clubCalendar'
import { clubGroupName } from '../../../../utils/peopleList'
import { playerboardTeams } from '../../../../utils/playerboardTeams'
import { occasionLink } from '../../../../utils/postOccasions'
import { formatDay, matchAnalysisPath } from '../../../../utils/startPage'
import type { ActiveScope } from '../../../../composables/useScope'

// Plan 062: ein Spiel oder Termin mit allem, was man dazu wissen und tun kann.
definePageMeta({ validate: ({ params }) => ['spiel', 'termin'].includes(String(params.art)) && UuidSchema.safeParse(params.id).success })
const route = useRoute()
const kind = route.params.art === 'spiel' ? 'spiel' : 'termin'
const id = String(route.params.id)
const session = await useSession()
const { organizationId, organization, scope, organizationTimezone: timezone } = await useActiveScope()
const { entries: moduleEntries, isEnabled: isModuleEnabled } = await useScopeModules()
const { occasion, posts, loading, failed, ready } = useClubOccasion(kind, id, organizationId, computed(() => isModuleEnabled('social_media')))
await ready

const group = computed(() => clubGroupName(organization.value, occasion.value?.row.team_id ?? occasion.value?.row.department_id ?? null) ?? (occasion.value?.row.department_id ? null : organization.value?.organizationName ?? null))
const entry = computed(() => {
  if (!occasion.value) return null
  const context = { timeZone: timezone.value, posts: [], groupName: occasion.value.row.team_id ? group.value : null }
  return occasion.value.kind === 'spiel' ? fixtureEntry(occasion.value.row, context) : eventEntry(occasion.value.row, context)
})
const when = computed(() => {
  if (!entry.value?.day) return 'Noch ohne Datum'
  const { day, lastDay, time } = entry.value
  const days = lastDay && lastDay !== day ? `${dayLabel(day)} bis ${dayLabel(lastDay)} ${lastDay.slice(0, 4)}` : `${dayLabel(day)} ${day.slice(0, 4)}`
  return time ? `${days}, ${time === 'offen' ? 'Uhrzeit noch offen' : `${time} Uhr`}` : days
})
const facts = computed(() => {
  if (!occasion.value) return []
  const { kind: art, row } = occasion.value
  const place = art === 'spiel' ? [row.venue_name, row.venue_address] : [row.location_name, row.location_address]
  return [
    ['Stand', { cancelled: 'Abgesagt', postponed: 'Verschoben' }[row.status as string]],
    ['Für', group.value],
    // Ist offen, wer zuhause spielte, sagt nur die Reihenfolge, wessen Tore es sind.
    ['Ergebnis (Heim:Gast)', art === 'spiel' && row.is_home === null && row.home_score !== null && row.away_score !== null ? `${row.home_score}:${row.away_score}` : null],
    ...(art === 'spiel' ? [['Spielort', row.is_home === null ? null : row.is_home ? 'Zuhause' : 'Auswärts'], ['Wettbewerb', row.competition]] : []),
    ['Ort', place.filter(Boolean).join(', ')],
  ].flatMap(([label, value]) => (value ? [{ label: label!, value }] : []))
})
const text = computed(() => (occasion.value?.kind === 'spiel' ? occasion.value.row.note : occasion.value?.row.description) ?? '')
// Die Adresse kommt aus einer fremden Quelle.
const registration = computed(() => {
  const url = occasion.value?.kind === 'termin' ? occasion.value.row.registration_url : null
  return url && /^https?:\/\//i.test(url) ? url : null
})

const writeTo = computed(() => {
  const row = occasion.value?.row
  if (!row || !organization.value || !scope.value) return null
  const canWrite = (target: ActiveScope) => canUsePermissionAtScope(moduleEntries.value, anchorScopes(organization.value, target), target, 'post.create')
  const path = kind === 'spiel' ? `/erstellen?fixtureId=${id}` : `/erstellen?clubEventId=${id}`
  return occasionLink({ kind: kind === 'spiel' ? 'fixture' : 'event', path, departmentId: row.department_id, teamId: row.team_id }, organization.value, scope.value, canWrite)
})
// Von Hand eingetragen und in einer Gruppe, die die Person verwaltet.
const editable = computed(() => {
  if (!occasion.value || occasion.value.row.source_id !== null || !organization.value) return false
  const groups = manageableGroups(organization.value, moduleEntries.value, kind === 'spiel' ? 'fixture.manage' : 'event.manage')
  const own = formFromOccasion(kind, occasion.value.row, timezone.value).group
  return groups.some((group) => group.value === own)
})
const api = useApiClient()
const changing = ref(false)
const changeError = ref('')
async function setCancelled(cancelled: boolean) {
  const current = occasion.value
  if (!current) return
  if (cancelled && posts.value.length && !(await confirmAction({ title: 'Absagen?', description: 'Ein freigegebener Beitrag dazu muss danach neu freigegeben werden.', action: 'Absagen', isHarmless: true }))) return
  changing.value = true
  changeError.value = ''
  try {
    const saved = await api.request(`/v1/${kind === 'spiel' ? 'fixtures' : 'club-events'}/${id}`, { method: 'PATCH', body: { cancelled } }, z.object({ status: FixtureStatusSchema }))
    occasion.value = { ...current, row: { ...current.row, status: saved.status } } as typeof current
  } catch (failure) {
    changeError.value = entryErrorText(failure)
  } finally {
    changing.value = false
  }
}
const analysisTo = computed(() => (occasion.value?.hasAnalysis && isModuleEnabled('playerboard') ? matchAnalysisPath(occasion.value.row, playerboardTeams(session.value?.scopes ?? [], organizationId.value)) : null))
</script>

<template>
  <div>
    <PageHeader :title="entry?.title ?? 'Kalender'" :back-to="entry?.day ? `/kalender?monat=${entry.day.slice(0, 7)}` : '/kalender'" back-label="Zurück zum Kalender">
      <template v-if="entry">{{ when }}</template>
    </PageHeader>

    <p v-if="failed" role="alert" class="card p-5 text-sm text-destructive">Der Eintrag konnte nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-else-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <EmptyState v-else-if="!occasion || !entry" class="card">Diesen Eintrag gibt es hier nicht. Vielleicht gehört er zu einem anderen Verein.</EmptyState>
    <div v-else class="grid max-w-3xl gap-6">
      <section class="card p-6" aria-label="Angaben">
        <p v-if="entry.isResult" class="mb-5 font-display text-4xl font-extrabold tabular-nums">{{ entry.state }}</p>
        <dl class="grid gap-4 sm:grid-cols-2">
          <div v-for="fact in facts" :key="fact.label" class="min-w-0">
            <dt class="text-xs text-muted-foreground">{{ fact.label }}</dt>
            <dd class="mt-0.5 break-words text-sm font-semibold">{{ fact.value }}</dd>
          </div>
        </dl>
        <p v-if="text" class="mt-5 whitespace-pre-line break-words text-sm">{{ text }}</p>
        <p v-if="occasion.row.source_id !== null" class="mt-5 text-xs text-muted-foreground">Kommt aus einer Datenquelle. Änderungen werden von dort übernommen.</p>
        <div v-if="writeTo || analysisTo || registration || editable" class="mt-6 flex flex-wrap gap-2">
          <NuxtLink v-if="writeTo" :to="writeTo" class="focus-ring inline-flex min-h-11 items-center rounded-xl px-5 text-sm font-bold" :class="posts.length ? 'border border-input bg-card text-ink' : 'bg-primary text-white'">{{ posts.length ? 'Weiteren Beitrag schreiben' : 'Beitrag schreiben' }}</NuxtLink>
          <NuxtLink v-if="analysisTo" :to="analysisTo" class="focus-ring inline-flex min-h-11 items-center rounded-xl border border-input bg-card px-5 text-sm font-bold">Auswertung ansehen</NuxtLink>
          <a v-if="registration" :href="registration" target="_blank" rel="noopener noreferrer" class="focus-ring inline-flex min-h-11 items-center rounded-xl border border-input bg-card px-5 text-sm font-bold">Zur Anmeldung</a>
          <template v-if="editable">
            <NuxtLink :to="`/kalender/${kind}/${id}/bearbeiten`" class="focus-ring inline-flex min-h-11 items-center rounded-xl border border-input bg-card px-5 text-sm font-bold">Bearbeiten</NuxtLink>
            <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="changing" @click="setCancelled(occasion.row.status !== 'cancelled')">{{ occasion.row.status === 'cancelled' ? 'Findet doch statt' : 'Absagen' }}</ShadcnButton>
          </template>
        </div>
        <p v-if="changeError" role="alert" class="mt-3 text-sm text-destructive">{{ changeError }}</p>
      </section>
      <section v-if="posts.length" aria-labelledby="posts-heading">
        <h2 id="posts-heading" class="mb-3 font-display text-lg font-bold">{{ posts.length === 1 ? 'Beitrag' : 'Beiträge' }} dazu</h2>
        <ul class="card divide-y divide-border overflow-hidden">
          <li v-for="post in posts" :key="post.id">
            <ListRow :title="post.title || 'Beitrag ohne Titel'" :detail="`${occasionState([post])}${post.status === 'scheduled' && post.scheduled_for ? `, ${formatDay(post.scheduled_for, timezone)}` : ''}`" action="Öffnen" :to="`/beitraege/${post.id}`" />
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
