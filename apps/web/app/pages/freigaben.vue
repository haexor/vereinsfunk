<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { AssignedApprovalStageSchema, StalledApprovalRequestSchema, type AssignedApprovalStage, type StalledApprovalRequest } from '@vereinsfunk/contracts'
import { approvalTask, sortTasks } from '../utils/startPage'

// Offene Freigaben als Liste; entschieden wird auf der Seite des Beitrags, mit Text und Bild (Plan 060).
const api = useApiClient()
const { organizationId, organization } = await useActiveScope()
const groupLogo = useGroupLogo()

const loading = ref(true)
const errorMessage = ref('')
const stages = ref<AssignedApprovalStage[]>([])
const tasks = computed(() => (organization.value ? sortTasks(stages.value.map((stage) => approvalTask(organization.value!, stage))) : []))

const { reload: load, ready } = useScopedLoad(() => organizationId.value, async (currentOrganizationId, isLatest) => {
  if (!currentOrganizationId) { stages.value = []; loading.value = false; return }
  loading.value = true
  errorMessage.value = ''
  try {
    // Auf den aktiven Verein begrenzt: wer in mehreren Vereinen prüft, soll hier nur die Freigaben
    // des gerade gewählten sehen.
    const loaded = await api.request('/v1/approval-stages/mine', { query: { organizationId: currentOrganizationId } }, AssignedApprovalStageSchema.array())
    if (isLatest()) stages.value = loaded
  } catch {
    if (isLatest()) errorMessage.value = 'Die offenen Freigaben konnten nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})

// Paket 024: festhaengende Freigaben der eigenen Ebene -- getrennt von "wartet auf mich" oben, weil
// eine verwaltende Person hier nicht zwingend selbst Pruefer ist. GET /v1/approval-requests/stalled
// liefert ueber RLS ohnehin nur, was die aufrufende Person sehen darf (department.manage genuegt);
// eine leere Liste ist deshalb der Normalfall fuer die meisten Mitglieder, kein Fehler.
const stalledRequests = ref<StalledApprovalRequest[]>([])
const reresolveReasonDraft = reactive<Record<string, string>>({})
const reresolveOpenId = ref<string | null>(null)
const reresolvingId = ref<string | null>(null)
const reresolveError = ref('')
const stalledError = ref('')

const { reload: loadStalled, ready: stalledReady } = useScopedLoad(() => organizationId.value, async (currentOrganizationId, isLatest) => {
  if (!currentOrganizationId) { stalledRequests.value = []; return }
  stalledError.value = ''
  try {
    const loaded = await api.request('/v1/approval-requests/stalled', { query: { organizationId: currentOrganizationId } }, StalledApprovalRequestSchema.array())
    if (isLatest()) stalledRequests.value = loaded
  } catch {
    if (!isLatest()) return
    stalledRequests.value = []
    stalledError.value = 'Die festhängenden Freigaben konnten nicht geladen werden.'
  }
})
await Promise.all([ready, stalledReady])

async function reresolve(item: StalledApprovalRequest) {
  const reason = reresolveReasonDraft[item.approvalRequestId]?.trim() ?? ''
  if (reason.length < 10) { reresolveError.value = 'Die Begründung muss mindestens 10 Zeichen lang sein.'; return }
  reresolvingId.value = item.approvalRequestId
  reresolveError.value = ''
  try {
    await api.request(`/v1/approval-requests/${item.approvalRequestId}/reresolve`, {
      method: 'POST', body: { reason },
    })
    reresolveOpenId.value = null
    delete reresolveReasonDraft[item.approvalRequestId]
    await Promise.all([loadStalled(), load()])
  } catch {
    reresolveError.value = 'Die Route konnte nicht neu aufgelöst werden.'
  } finally {
    reresolvingId.value = null
  }
}
</script>

<template>
  <div>
    <PageHeader eyebrow="Qualitätssicherung" title="Offene Freigaben">
      Beiträge, die auf deine Entscheidung warten.
    </PageHeader>

    <p v-if="loading" class="p-8 text-center text-sm text-muted-foreground">Freigaben werden geladen …</p>
    <p v-else-if="errorMessage" role="alert" class="card p-5 text-sm text-destructive">{{ errorMessage }}</p>
    <div v-else class="card overflow-hidden">
      <ul v-if="tasks.length" class="divide-y divide-border">
        <li v-for="task in tasks" :key="task.key">
          <ListRow :title="task.title" :detail="task.groupName" action="Prüfen" :to="withScope(task.to, task.scope)">
            <GroupLogo :name="task.groupName" :logo-url="groupLogo(task.scope)" />
            <template v-if="task.isOverdue" #note>, <span class="font-semibold text-warning">überfällig</span></template>
          </ListRow>
        </li>
      </ul>
      <EmptyState v-else>Keine Freigaben warten derzeit auf dich.</EmptyState>
    </div>

    <!-- Paket 024: festhaengende Freigaben der eigenen Ebene -- nur sichtbar, wenn tatsaechlich
         etwas haengt (leere Liste ist der Normalfall). stalledError bleibt sichtbar, auch wenn die
         Liste dadurch leer ist -- sonst ist ein Ladefehler von "nichts haengt fest" nicht zu
         unterscheiden. -->
    <p v-if="stalledError" class="mt-10 text-sm text-amber-800">{{ stalledError }}</p>
    <section v-if="stalledRequests.length" class="mt-10">
      <header class="mb-4">
        <h2 class="font-display text-xl font-bold tracking-[-.03em]">Festhängende Freigaben deiner Ebene</h2>
        <p class="mt-1 text-sm text-[#727a75]">Überfällig oder durch ein geändertes Medium ungültig geworden. Eine Neuauflösung ersetzt den Prüferkreis anhand der aktuellen Richtlinie.</p>
      </header>
      <p v-if="reresolveError" class="mb-4 text-sm text-amber-800">{{ reresolveError }}</p>
      <div class="grid gap-4 lg:grid-cols-2">
        <article v-for="item in stalledRequests" :key="item.approvalRequestId" class="card p-5">
          <div class="flex items-start justify-between gap-4">
            <h3 class="font-display text-sm font-bold">{{ item.postTitle || 'Ohne Titel' }}</h3>
            <div class="flex shrink-0 gap-1.5">
              <span v-if="item.isOverdue" class="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold text-amber-800">Überfällig</span>
              <span v-if="item.invalidated" class="rounded-full bg-rose-100 px-3 py-1 text-[11px] font-bold text-rose-800">Medium geändert</span>
            </div>
          </div>
          <template v-if="reresolveOpenId === item.approvalRequestId">
            <label class="mt-4 mb-3 block"><span class="mb-1 block text-xs font-semibold">Begründung für die Neuauflösung (mind. 10 Zeichen, für den Autor sichtbar)</span>
              <input v-model="reresolveReasonDraft[item.approvalRequestId]" maxlength="2000" class="focus-ring w-full rounded-lg border border-[#dfe0d9] p-2 text-xs" />
            </label>
            <div class="flex gap-2">
              <button
                type="button" class="focus-ring flex-1 rounded-xl border border-[#dfe0d9] px-3 py-2.5 text-xs font-semibold"
                @click="reresolveOpenId = null"
              >
                Abbrechen
              </button>
              <button
                type="button" :disabled="reresolvingId === item.approvalRequestId"
                class="focus-ring flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-white disabled:opacity-60"
                @click="reresolve(item)"
              >
                <RefreshCw :size="14" /> Route neu auflösen
              </button>
            </div>
          </template>
          <button
            v-else type="button"
            class="focus-ring mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#dfe0d9] px-3 py-2.5 text-xs font-semibold"
            @click="reresolveOpenId = item.approvalRequestId"
          >
            <RefreshCw :size="14" /> Neu auflösen
          </button>
        </article>
      </div>
    </section>
  </div>
</template>
