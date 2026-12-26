<script setup lang="ts">
import { AlertTriangle, ArrowLeft, ShieldCheck } from '@lucide/vue'
import { PostDetailSchema, RequestApprovalResponseSchema, ReresolveApprovalRouteResponseSchema, type PostDetail } from '@vereinsfunk/contracts'
import { mediaGateLabels } from '../../composables/mediaGateLabels'
import { ApiRequestError } from '../../utils/apiClient'
import { historyLabel, isPublishing, postStep, postSummary } from '../../utils/postPage'
import { scheduleErrorMessage } from '../../utils/postSchedule'
import { postTextActions, submitErrorMessage, textErrorMessage } from '../../utils/postText'
import { nearestGroup } from '../../utils/startPage'

// Plan 060: Wie sieht der Beitrag aus, wo steht er, was ist als Naechstes zu tun? Was jemand sieht und
// entscheiden darf, bestimmt die API.
const route = useRoute()
const api = useApiClient()
const { organizationId, organizationTimezone } = await useActiveScope()
const session = await useSession()
const groupLogo = useGroupLogo()
const postId = computed(() => String(route.params.id))

const post = ref<PostDetail | null>(null)
const notFound = ref(false)
const loadError = ref('')
const { reload, ready } = useScopedLoad(() => postId.value, async (id, isLatest) => {
  notFound.value = false
  loadError.value = ''
  try {
    const loaded = await api.request(`/v1/posts/${id}`, {}, PostDetailSchema)
    if (isLatest()) post.value = loaded
  } catch (error) {
    if (!isLatest()) return
    if (error instanceof ApiRequestError && error.statusCode === 404) notFound.value = true
    else loadError.value = 'Der Beitrag konnte nicht geladen werden. Bitte lade die Seite neu.'
  }
})
// Waehrend der Beitrag gerade erscheint, holt die Seite das Ergebnis selbst.
const { refresh, ensurePolling } = usePolling(async () => {
  const before = post.value?.status
  await reload()
  // Die Meldung der letzten Aktion gilt nicht mehr, sobald sich der Beitrag von selbst weiterbewegt.
  if (!deciding.value && post.value?.status !== before) done.value = ''
}, () => post.value !== null && isPublishing(post.value), 10_000)
await ready
ensurePolling()
// Ein Beitrag gehoert zu einem Verein; nach dem Wechsel geht es mit dessen Liste weiter.
watch(organizationId, () => { void navigateTo('/beitraege') })

const group = computed(() => {
  const organization = session.value?.scopes.find((item) => item.organizationId === post.value?.organizationId)
  return organization && post.value ? nearestGroup(organization, post.value) : null
})
const summary = computed(() => (post.value ? postSummary(post.value, organizationTimezone.value) : null))
const step = computed(() => (post.value ? postStep(post.value) : null))

const reason = ref('')
const returning = ref(false)
const deciding = ref(false)
const decisionError = ref('')
const reasonError = ref('')
const done = ref('')
const DONE_MESSAGES = { approved: 'Deine Freigabe ist gespeichert.', changes_requested: 'Der Beitrag ist zurückgegeben.', rejected: 'Der Beitrag ist abgelehnt.' }

async function decide(decision: 'approved' | 'changes_requested' | 'rejected') {
  const stageId = post.value?.decision?.stageId
  if (!stageId) return
  reasonError.value = ''
  decisionError.value = ''
  if (decision !== 'approved' && !reason.value.trim()) {
    reasonError.value = 'Bitte schreib kurz, woran es liegt.'
    return
  }
  deciding.value = true
  try {
    await api.request(`/v1/approval-stages/${stageId}/decide`, { method: 'POST', body: { decision, reason: decision === 'approved' ? null : reason.value.trim() } })
    done.value = DONE_MESSAGES[decision]
    returning.value = false
    reason.value = ''
    await reload()
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === 'approval_invalidated') {
      decisionError.value = 'Der Beitrag wurde inzwischen geändert. Die Freigabe muss neu starten.'
      await reload()
    } else if (error instanceof ApiRequestError && error.statusCode !== undefined && [403, 409].includes(error.statusCode)) {
      // Jemand anderes hat schon entschieden oder es gibt eine neue Fassung: Erneut versuchen hilft nicht.
      decisionError.value = 'Deine Entscheidung wurde nicht gespeichert, weil sich der Stand inzwischen geändert hat.'
      returning.value = false
      await reload()
    } else {
      decisionError.value = 'Die Entscheidung konnte nicht gespeichert werden. Bitte versuche es erneut.'
    }
  } finally {
    deciding.value = false
  }
}

// Eine haengende Freigabe neu starten: Die API bestimmt die Pruefenden neu und verlangt eine Begruendung.
const RESTART_MESSAGES: Record<string, string> = {
  approved: 'Es ist keine weitere Prüfung nötig.',
  changes_requested: 'Der Beitrag geht zurück, weil er sich seit der Prüfung geändert hat.',
}
const restarting = ref(false)
const restartReason = ref('')
async function restartApproval() {
  const approvalId = post.value?.restartableApprovalId
  if (!approvalId) return
  reasonError.value = ''
  decisionError.value = ''
  if (restartReason.value.trim().length < 10) {
    reasonError.value = 'Bitte schreib mindestens 10 Zeichen.'
    return
  }
  deciding.value = true
  try {
    const restarted = await api.request(`/v1/approval-requests/${approvalId}/reresolve`, { method: 'POST', body: { reason: restartReason.value.trim() } }, ReresolveApprovalRouteResponseSchema)
    done.value = RESTART_MESSAGES[restarted.status] ?? 'Die Freigabe läuft neu.'
    restarting.value = false
    restartReason.value = ''
    await reload()
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === 'only_author_as_reviewer') {
      decisionError.value = 'Außer der Person, die den Beitrag geschrieben hat, darf ihn niemand prüfen. Gib zuerst jemandem das Recht dazu.'
    } else if (error instanceof ApiRequestError && error.statusCode !== undefined && [403, 404, 409].includes(error.statusCode)) {
      decisionError.value = 'Die Freigabe wurde nicht neu gestartet, weil sich der Stand inzwischen geändert hat.'
      restarting.value = false
      await reload()
    } else {
      decisionError.value = 'Die Freigabe konnte nicht neu gestartet werden. Bitte versuche es erneut.'
    }
  } finally {
    deciding.value = false
  }
}

// Einplanen, Zeit aendern und Aufheben gelten immer fuer alle Kanaele, die noch nicht begonnen haben.
const changingTime = ref(false)
// Geht das Aendern inzwischen nicht mehr, treten die Knoepfe wieder an die Stelle der Zeitwahl.
const showsTimeForm = computed(() => changingTime.value && Boolean(post.value?.publishing?.isEnabled && post.value.publishing.canChange))
const hasFailed = computed(() => post.value?.publications.some((item) => item.status === 'failed') ?? false)
// Aufheben trifft auch wartende Kanaele; von Aufgeben ist nur die Rede, wenn keiner mehr wartet.
const givesUp = computed(() => hasFailed.value && !post.value?.publications.some((item) => item.status === 'queued'))
async function updateSchedule(path: string, body: Record<string, unknown> | null, message: string) {
  decisionError.value = ''
  done.value = ''
  deciding.value = true
  try {
    await api.request(path, { method: 'POST', ...(body ? { body } : {}) })
    changingTime.value = false
    await refresh()
    done.value = message
  } catch (error) {
    decisionError.value = scheduleErrorMessage(error)
    // Eine falsche Zeit bleibt zum Verbessern stehen; sonst zeigt die Seite den neuen Stand.
    if (error instanceof ApiRequestError && error.code !== 'time_in_past') await refresh()
  } finally {
    deciding.value = false
  }
}
const schedule = (input: { socialConnectionIds: string[]; scheduledFor: string | null }) =>
  updateSchedule(`/v1/post-versions/${post.value!.version!.id}/schedule-channels`, input, 'Eingeplant. Du musst nichts weiter tun.')
const changeTime = ({ scheduledFor }: { scheduledFor: string | null }) => updateSchedule(`/v1/posts/${post.value!.id}/reschedule`, { scheduledFor }, 'Die neue Zeit ist gespeichert.')
const cancelSchedule = () => updateSchedule(`/v1/posts/${post.value!.id}/unschedule`, null, givesUp.value ? 'Es bleibt dabei.' : 'Die Planung ist aufgehoben.')

// Text aendern und einreichen. Beides gilt der Fassung, die die Person gerade sieht.
const editingText = ref(false)
const showsTextForm = computed(() => editingText.value && Boolean(post.value?.canChangeText))
// Ein Aenderungswunsch bleibt beim Schreiben stehen.
const hidesSummary = computed(() => showsTextForm.value && post.value?.status !== 'changes_requested')
const textActions = computed(() => (post.value ? postTextActions(post.value) : null))
function editText() {
  decisionError.value = ''
  done.value = ''
  editingText.value = true
}
async function saveText(text: { title: string; caption: string }) {
  decisionError.value = ''
  deciding.value = true
  try {
    await api.request(`/v1/posts/${post.value!.id}/versions`, { method: 'POST', body: { expectedVersionId: post.value!.version!.id, ...text } })
    editingText.value = false
    await reload()
    done.value = 'Der Text ist gespeichert.'
  } catch (error) {
    decisionError.value = textErrorMessage(error)
    // Das Getippte bleibt stehen, solange sich der Text noch aendern laesst.
    if (error instanceof ApiRequestError && error.statusCode !== undefined && [403, 404, 409].includes(error.statusCode)) await reload()
  } finally {
    deciding.value = false
  }
}
async function submitForApproval() {
  decisionError.value = ''
  done.value = ''
  deciding.value = true
  try {
    await api.request(`/v1/post-versions/${post.value!.version!.id}/request-approval`, { method: 'POST' }, RequestApprovalResponseSchema)
    await reload()
    done.value = 'Der Beitrag ist abgeschickt.'
  } catch (error) {
    decisionError.value = submitErrorMessage(error)
    if (error instanceof ApiRequestError && error.statusCode === 409) await reload()
  } finally {
    deciding.value = false
  }
}

async function deletePost() {
  if (!post.value || !(await confirmAction({ title: 'Entwurf löschen?', action: 'Löschen' }))) return
  decisionError.value = ''
  deciding.value = true
  try {
    await api.request(`/v1/posts/${post.value.id}`, { method: 'DELETE' })
    await navigateTo('/beitraege')
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === 'post_not_deletable') {
      decisionError.value = 'Der Beitrag war schon in der Freigabe und bleibt als Nachweis erhalten.'
      await reload()
    } else {
      decisionError.value = 'Der Entwurf konnte nicht gelöscht werden. Bitte versuche es erneut.'
    }
  } finally {
    deciding.value = false
  }
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('de-DE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: organizationTimezone.value })
}
</script>

<template>
  <div>
    <NuxtLink to="/beitraege" class="focus-ring mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-forest">
      <ArrowLeft :size="15" /> Alle Beiträge
    </NuxtLink>

    <p v-if="notFound" class="card p-6 text-sm">Diesen Beitrag gibt es nicht, oder du darfst ihn nicht sehen.</p>
    <p v-else-if="loadError && !post" role="alert" class="card p-6 text-sm text-destructive">{{ loadError }}</p>
    <template v-else-if="post && summary">
      <PageHeader :eyebrow="group?.name ?? 'Social Media'" :title="post.version?.title || 'Beitrag ohne Titel'">
        <template v-if="post.version?.authorName">Von {{ post.version.authorName }}</template>
      </PageHeader>
      <p v-if="loadError" role="alert" class="mb-6 text-sm text-destructive">{{ loadError }}</p>
      <PostProgress v-if="step !== null" :step="step" class="mb-8" />

      <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <PostPreview v-if="post.version" :group-name="group?.name ?? ''" :logo-url="group ? groupLogo(group.scope) : undefined" :caption="post.version.caption" :media="post.media" />
        <div v-else class="card"><EmptyState>Hier erscheint die Vorschau, sobald es einen Text gibt.</EmptyState></div>

        <!-- Auf dem Telefon steht der naechste Schritt oben, ausser es ist etwas zu pruefen. -->
        <div class="space-y-6" :class="{ 'max-lg:order-first': !post.decision }">
          <section class="card p-5 sm:p-6" aria-labelledby="post-step">
            <p v-if="done" role="status" class="mb-3 text-sm font-semibold text-success">{{ done }}</p>
            <h2 id="post-step" class="font-display text-lg font-bold">{{ hidesSummary ? 'Text bearbeiten' : summary.title }}</h2>
            <p v-if="!hidesSummary" class="mt-1 text-sm break-words whitespace-pre-line text-muted-foreground">{{ summary.text }}</p>
            <p v-if="decisionError" role="alert" class="mt-3 text-sm text-destructive">{{ decisionError }}</p>

            <PostTextForm
              v-if="showsTextForm" :key="post.id" class="mt-5" :title="post.version?.title ?? ''" :caption="post.version?.caption ?? ''"
              :needs-new-approval="textActions?.needsNewApproval ?? false" :disabled="deciding" @save="saveText" @cancel="editingText = false; decisionError = ''"
            />
            <template v-else-if="post.decision">
              <p v-if="post.decision.isOverdue" class="mt-3 text-sm font-semibold text-warning">Die Freigabe ist überfällig.</p>
              <p v-if="post.decision.isMinorStage" class="mt-3 flex items-center gap-2 text-sm">
                <ShieldCheck :size="16" class="shrink-0 text-forest" /> Diese Prüfung schützt Minderjährige und kann nicht entfallen.
              </p>
              <ul v-if="post.decision.blockers.length" class="mt-3 space-y-1.5">
                <li v-for="blocker in post.decision.blockers" :key="blocker" class="flex items-center gap-2 text-sm text-warning">
                  <AlertTriangle :size="16" class="shrink-0" /> {{ mediaGateLabels[blocker] }}
                </li>
              </ul>

              <div v-if="returning" class="mt-5">
                <UiTextarea v-model="reason" label="Was soll sich ändern?" maxlength="2000" rows="4" />
                <p v-if="reasonError" role="alert" class="mt-1 text-sm text-destructive">{{ reasonError }}</p>
                <div class="mt-4 flex flex-wrap gap-2">
                  <ShadcnButton class="min-h-11" :disabled="deciding" @click="decide('changes_requested')">Zur Änderung zurückgeben</ShadcnButton>
                  <ShadcnButton class="min-h-11" variant="outline" :disabled="deciding" @click="decide('rejected')">Ganz ablehnen</ShadcnButton>
                  <ShadcnButton class="min-h-11" variant="ghost" :disabled="deciding" @click="returning = false">Abbrechen</ShadcnButton>
                </div>
              </div>
              <div v-else class="mt-5 flex flex-wrap gap-2">
                <ShadcnButton class="min-h-11" :disabled="deciding" @click="decide('approved')">Freigeben</ShadcnButton>
                <ShadcnButton class="min-h-11" variant="outline" :disabled="deciding" @click="returning = true">Zurückgeben</ShadcnButton>
              </div>
            </template>
            <div v-else-if="post.publishing" class="mt-5 space-y-5">
              <ul v-if="post.publishing.blockers.length" class="space-y-1.5">
                <li v-for="blocker in post.publishing.blockers" :key="blocker" class="flex items-center gap-2 text-sm text-warning">
                  <AlertTriangle :size="16" class="shrink-0" /> {{ mediaGateLabels[blocker] }}
                </li>
              </ul>
              <p v-if="!post.publishing.isEnabled" class="text-sm text-warning">Das Veröffentlichen ist gerade für alle Vereine abgeschaltet. Bis es wieder läuft, erscheint nichts.</p>
              <template v-else-if="post.publishing.canSchedule">
                <PostSchedule v-if="post.publishing.channels.length" :key="post.id" :channels="post.publishing.channels" :time-zone="organizationTimezone" :disabled="deciding || post.publishing.blockers.length > 0" @submit="schedule" />
                <p v-else class="text-sm">
                  Es gibt noch keinen Kanal, auf dem der Beitrag erscheinen darf.
                  <NuxtLink to="/kanaele" class="focus-ring rounded font-semibold underline underline-offset-4">Kanäle ansehen</NuxtLink>
                </p>
              </template>
              <PostSchedule v-else-if="showsTimeForm" :time-zone="organizationTimezone" :disabled="deciding" @submit="changeTime">
                <ShadcnButton type="button" class="min-h-11" variant="ghost" :disabled="deciding" @click="changingTime = false">Abbrechen</ShadcnButton>
              </PostSchedule>
              <div v-if="post.publishing.canCancel && !showsTimeForm" class="flex flex-wrap gap-2">
                <ShadcnButton v-if="post.publishing.canChange && post.publishing.isEnabled" class="min-h-11" :variant="post.group === 'needs_you' ? 'default' : 'outline'" :disabled="deciding" @click="changingTime = true">{{ hasFailed ? 'Noch einmal versuchen' : post.needsTime ? 'Neue Zeit wählen' : 'Zeit ändern' }}</ShadcnButton>
                <ShadcnButton class="min-h-11" variant="outline" :disabled="deciding" @click="cancelSchedule">{{ givesUp ? 'Nicht mehr versuchen' : 'Planung aufheben' }}</ShadcnButton>
              </div>
            </div>
            <div v-if="textActions && (post.canSubmit || post.canChangeText) && !showsTextForm && !returning && !restarting && !showsTimeForm" class="mt-5 flex flex-wrap items-center gap-2">
              <ShadcnButton v-if="post.canSubmit" class="min-h-11" :variant="textActions.primary === 'submit' ? 'default' : 'outline'" :disabled="deciding" @click="submitForApproval">Zur Freigabe schicken</ShadcnButton>
              <ShadcnButton v-if="post.canChangeText" class="min-h-11" :variant="textActions.primary === 'text' ? 'default' : 'outline'" :disabled="deciding" @click="editText">Text bearbeiten</ShadcnButton>
              <NuxtLink v-if="post.canRewrite" :to="`/erstellen?postId=${post.id}`" class="focus-ring inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold underline underline-offset-4">Mit KI neu schreiben</NuxtLink>
            </div>
            <!-- Auch wer selbst entscheiden kann, darf den Kreis der Pruefenden neu bestimmen lassen. -->
            <template v-if="post.restartableApprovalId && !returning && !showsTextForm">
              <div v-if="restarting" class="mt-5">
                <UiTextarea v-model="restartReason" label="Grund" maxlength="2000" rows="3" />
                <p class="mt-1 text-xs text-muted-foreground">Wer den Beitrag geschrieben hat, kann den Grund lesen.</p>
                <p v-if="reasonError" role="alert" class="mt-1 text-sm text-destructive">{{ reasonError }}</p>
                <div class="mt-4 flex flex-wrap gap-2">
                  <ShadcnButton class="min-h-11" :disabled="deciding" @click="restartApproval">Neu starten</ShadcnButton>
                  <ShadcnButton class="min-h-11" variant="ghost" :disabled="deciding" @click="restarting = false">Abbrechen</ShadcnButton>
                </div>
              </div>
              <ShadcnButton v-else class="mt-5 min-h-11" :variant="post.decision ? 'outline' : 'default'" @click="restarting = true">Freigabe neu starten</ShadcnButton>
            </template>
            <ShadcnButton v-if="post.canDelete && !showsTextForm" class="mt-5 min-h-11" variant="outline" :disabled="deciding" @click="deletePost">Entwurf löschen</ShadcnButton>
          </section>

          <section v-if="post.history.length" class="card p-5 sm:p-6" aria-labelledby="post-history">
            <h2 id="post-history" class="font-display text-lg font-bold">Verlauf</h2>
            <ol class="mt-3 space-y-4">
              <li v-for="entry in post.history" :key="`${entry.kind}:${entry.id}`">
                <p class="text-sm font-semibold">{{ historyLabel(entry) }}</p>
                <p v-if="entry.reason" class="text-sm break-words whitespace-pre-line">{{ entry.reason }}</p>
                <time class="text-xs text-muted-foreground" :datetime="entry.createdAt">{{ formatTime(entry.createdAt) }}</time>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
