<script setup lang="ts">
import { ArrowRight, Plus } from '@lucide/vue'
import { withScope } from '../composables/useScope'
import { anchorScopes, canUsePermissionAtScope } from '../modules/registry'
import { teamsInScope } from '../utils/playerboardTeams'
import { matchAnalysisPath, nearestGroup, taskDetail } from '../utils/startPage'

// Plan 059, PR 4: Aufgaben aus allen Gruppen der Person, daneben Spiel und Termine der gewaehlten Gruppe.
const session = await useSession()
const activeScope = await useActiveScope()
const { organization, organizationTimezone: timezone } = activeScope
const { entries: moduleEntries, isEnabled: isModuleEnabled, canUseAtActiveScope } = await useScopeModules()
const canCreatePost = computed(() => isModuleEnabled('social_media') && canUseAtActiveScope('post.create'))

const groupLogo = useGroupLogo()
const { tasks, loading: tasksLoading, failed: tasksFailed, ready: tasksReady } = useStartTasks(session)
const { lastMatch, hasAnalysis, dates, loading: scheduleLoading, failed: scheduleFailed, ready: scheduleReady } = useStartSchedule(activeScope)
await Promise.all([tasksReady, scheduleReady])

const matchDetailsTo = computed(() =>
  lastMatch.value && hasAnalysis.value && isModuleEnabled('playerboard')
    ? matchAnalysisPath(lastMatch.value, teamsInScope(session.value?.scopes ?? [], activeScope.scope.value))
    : null,
)
// Ein Spiel gehoert zu einer Abteilung; auf Vereinsebene faende die Textwerkstatt es nicht.
const matchPostTo = computed(() => {
  const match = lastMatch.value
  if (!match?.department_id || !organization.value) return null
  const target = nearestGroup(organization.value, { departmentId: match.department_id, teamId: match.team_id }).scope
  const anchors = anchorScopes(organization.value, target)
  if (!target.departmentId || !canUsePermissionAtScope(moduleEntries.value, anchors, target, 'post.create')) return null
  return withScope(`/erstellen?fixtureId=${match.id}`, target)
})
const hasSeveralClubs = computed(() => (session.value?.scopes.length ?? 0) > 1)
const firstName = computed(() => session.value?.displayName.split(/\s+/)[0] ?? '')
const todayLabel = computed(() =>
  new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone.value }).format(new Date()),
)
</script>

<template>
  <div>
    <header class="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
      <div>
        <h1 class="font-display text-3xl font-extrabold tracking-[-.04em]">Guten Tag, {{ firstName }}.</h1>
        <p class="mt-2 text-sm text-muted-foreground">{{ todayLabel }}. Das steht für dich an.</p>
      </div>
      <NuxtLink
        v-if="canCreatePost"
        to="/erstellen"
        class="focus-ring inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white transition hover:-translate-y-0.5"
      >
        <Plus :size="17" /> Neuer Beitrag
      </NuxtLink>
    </header>

    <div class="grid items-start gap-6" :class="{ 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]': lastMatch }">
      <section class="card overflow-hidden" aria-labelledby="tasks-heading">
        <div class="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <h2 id="tasks-heading" class="font-display text-lg font-bold">Meine Aufgaben</h2>
          <span v-if="tasks.length" class="text-sm text-muted-foreground">{{ tasks.length }} offen</span>
        </div>
        <p v-if="tasksFailed" role="alert" class="border-b border-border px-5 py-4 text-sm text-destructive sm:px-6">
          Nicht alle Aufgaben konnten geladen werden. Bitte lade die Seite neu.
        </p>
        <p v-if="tasksLoading" class="p-8 text-center text-sm text-muted-foreground">Aufgaben werden geladen …</p>
        <ul v-else-if="tasks.length" class="divide-y divide-border">
          <li v-for="task in tasks" :key="task.key">
            <!-- Der Link bringt die Gruppe der Aufgabe mit, damit Seite und Marke zusammenpassen. -->
            <ListRow :title="task.title" :detail="taskDetail(task, hasSeveralClubs)" :action="task.action" :to="withScope(task.to, task.scope)">
              <GroupLogo :name="task.groupName" :logo-url="groupLogo(task.scope)" />
              <template v-if="task.isOverdue" #note>, <span class="font-semibold text-warning">überfällig</span></template>
            </ListRow>
          </li>
        </ul>
        <EmptyState v-else-if="!tasksFailed">Alles erledigt. Neue Aufgaben erscheinen hier.</EmptyState>
      </section>

      <LastMatchCard
        v-if="lastMatch"
        :match="lastMatch"
        :timezone="timezone"
        :details-to="matchDetailsTo"
        :post-to="matchPostTo"
      />
    </div>

    <section class="mt-10" aria-labelledby="dates-heading">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h2 id="dates-heading" class="font-display text-lg font-bold">Nächste Termine</h2>
        <NuxtLink to="/kalender" class="focus-ring inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-semibold text-forest">
          Zum Kalender <ArrowRight :size="14" />
        </NuxtLink>
      </div>
      <p v-if="scheduleFailed" role="alert" class="card p-5 text-sm text-destructive">Die Termine konnten nicht geladen werden. Bitte lade die Seite neu.</p>
      <p v-else-if="scheduleLoading" class="card p-5 text-sm text-muted-foreground">Termine werden geladen …</p>
      <ul v-else-if="dates.length" class="grid gap-4 md:grid-cols-3">
        <li v-for="date in dates" :key="date.key" class="card p-5">
          <p class="text-sm text-muted-foreground">{{ date.day }}</p>
          <p class="mt-1 font-semibold">{{ date.title }}</p>
          <p v-if="date.detail" class="mt-1 text-sm text-muted-foreground">{{ date.detail }}</p>
        </li>
      </ul>
      <div v-else class="card"><EmptyState>Keine Termine geplant.</EmptyState></div>
    </section>
  </div>
</template>
