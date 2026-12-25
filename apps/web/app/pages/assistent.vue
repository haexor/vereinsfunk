<script setup lang="ts">
import {
  AgentConversationDetailSchema,
  AgentConversationSchema,
  AgentActionProposalSchema,
  AgentWorkspaceSchema,
  type AgentActionProposal,
  type AgentConversation,
  type AgentMessage,
  type AgentWorkspace,
} from '@vereinsfunk/contracts'
import { ArrowUp, Bot, CalendarDays, CheckCircle2, FileText, History, LoaderCircle, Paperclip, Plus, Send, Sparkles, UserPlus, X } from '@lucide/vue'
import { z } from 'zod'
import { ApiRequestError } from '../utils/apiClient'
import { toAgentScopeRequest, type AgentScopeRequest } from '../utils/agentScope'

const scope = await useScope()
const api = useApiClient()
const workspace = ref<AgentWorkspace | null>(null)
const conversation = ref<AgentConversation | null>(null)
const conversations = ref<AgentConversation[]>([])
const messages = ref<AgentMessage[]>([])
const proposals = ref<AgentActionProposal[]>([])
const prompt = ref('')
const messageMediaAssetIds = ref<string[]>([])
const loading = ref(true)
const sending = ref(false)
const switchingConversationId = ref<string | null>(null)
const startingNewConversation = ref(false)
const actingProposalId = ref<string | null>(null)
const errorMessage = ref('')
const cachedConversation = useState<{ scopeKey: string; id: string } | null>('vf-agent-conversation', () => null)
let initializeRun = 0
let sendRun = 0

const scopeInput = computed(() => {
  if (!scope.value) return null
  return toAgentScopeRequest(scope.value)
})
const scopeLabel = computed(() => scope.value?.teamId ? 'deiner Mannschaft' : scope.value?.departmentId ? 'deiner Abteilung' : 'deinem Verein')
const scopeKey = computed(() => scopeInput.value ? `${scopeInput.value.organizationId}:${scopeInput.value.departmentId ?? ''}:${scopeInput.value.teamId ?? ''}` : '')

async function fetchConversations(input: AgentScopeRequest): Promise<AgentConversation[]> {
  try {
    return await api.request('/v1/agent/conversations', { query: input }, z.array(AgentConversationSchema))
  } catch {
    return []
  }
}

async function initialize() {
  const run = ++initializeRun
  ++sendRun
  const input = scopeInput.value
  const expectedScopeKey = scopeKey.value
  const previousCachedConversation = cachedConversation.value
  workspace.value = null
  conversation.value = null
  conversations.value = []
  messages.value = []
  proposals.value = []
  messageMediaAssetIds.value = []
  cachedConversation.value = null
  sending.value = false
  switchingConversationId.value = null
  startingNewConversation.value = false
  if (!input) { loading.value = false; return }
  loading.value = true
  errorMessage.value = ''
  const isCurrent = () => run === initializeRun && expectedScopeKey === scopeKey.value
  try {
    const [loadedWorkspace, loadedConversations] = await Promise.all([
      api.request('/v1/agent/workspace', { query: input }, AgentWorkspaceSchema),
      fetchConversations(input),
    ])
    if (!isCurrent()) return
    workspace.value = loadedWorkspace
    conversations.value = loadedConversations
    if (previousCachedConversation?.scopeKey === expectedScopeKey) {
      try {
        const detail = await api.request(`/v1/agent/conversations/${previousCachedConversation.id}`, {}, AgentConversationDetailSchema)
        if (!isCurrent()) return
        conversation.value = detail.conversation
        messages.value = detail.messages
        const loadedProposals = await api.request(`/v1/agent/conversations/${detail.conversation.id}/action-proposals`, {}, z.array(AgentActionProposalSchema))
        if (!isCurrent() || conversation.value?.id !== detail.conversation.id) return
        proposals.value = loadedProposals
        return
      } catch {
        if (!isCurrent()) return
        cachedConversation.value = null
      }
    }
    // useState ueberlebt keinen vollen Seitenaufruf. Statt dann jedes Mal eine weitere leere
    // Unterhaltung anzulegen (leere Eintraege im Verlauf), wird eine noch unbenutzte wieder
    // aufgenommen: last_activity_at bleibt bis zur ersten Nachricht auf dem Anlagezeitpunkt
    // (append_agent_conversation_messages setzt es auf den Zeitpunkt der Antwort).
    const unusedConversation = loadedConversations.find((entry) => entry.lastActivityAt === entry.createdAt)
    const createdConversation = unusedConversation ?? await api.request('/v1/agent/conversations', { method: 'POST', body: input }, AgentConversationSchema)
    if (!isCurrent()) return
    conversation.value = createdConversation
    if (!unusedConversation) conversations.value = [createdConversation, ...conversations.value]
    cachedConversation.value = { scopeKey: expectedScopeKey, id: createdConversation.id }
    messages.value = [{ id: `welcome-${createdConversation.id}`, conversationId: createdConversation.id, organizationId: createdConversation.organizationId, role: 'assistant', content: `Hallo! Ich habe den Überblick zu ${scopeLabel.value} geladen. Wobei soll ich dir helfen?`, mediaAssetIds: [], createdAt: new Date().toISOString() }]
  } catch {
    if (!isCurrent()) return
    errorMessage.value = 'Der Assistent konnte nicht geladen werden. Bitte versuche es erneut.'
  } finally {
    if (isCurrent()) loading.value = false
  }
}

await initialize()
watch(scopeInput, () => void initialize(), { deep: true })

async function switchConversation(id: string) {
  if (id === conversation.value?.id || switchingConversationId.value || startingNewConversation.value || sending.value) return
  const run = ++initializeRun
  const expectedScopeKey = scopeKey.value
  const isCurrent = () => run === initializeRun && expectedScopeKey === scopeKey.value
  switchingConversationId.value = id
  errorMessage.value = ''
  try {
    const detail = await api.request(`/v1/agent/conversations/${id}`, {}, AgentConversationDetailSchema)
    if (!isCurrent()) return
    const loadedProposals = await api.request(`/v1/agent/conversations/${id}/action-proposals`, {}, z.array(AgentActionProposalSchema))
    if (!isCurrent()) return
    conversation.value = detail.conversation
    messages.value = detail.messages
    proposals.value = loadedProposals
    messageMediaAssetIds.value = []
    cachedConversation.value = { scopeKey: expectedScopeKey, id }
  } catch {
    if (!isCurrent()) return
    errorMessage.value = 'Die Unterhaltung konnte nicht geladen werden. Bitte versuche es erneut.'
  } finally {
    if (switchingConversationId.value === id) switchingConversationId.value = null
  }
}

async function startNewConversation() {
  const input = scopeInput.value
  if (!input || switchingConversationId.value || startingNewConversation.value || sending.value) return
  const run = ++initializeRun
  const expectedScopeKey = scopeKey.value
  const isCurrent = () => run === initializeRun && expectedScopeKey === scopeKey.value
  startingNewConversation.value = true
  errorMessage.value = ''
  try {
    const createdConversation = await api.request('/v1/agent/conversations', { method: 'POST', body: input }, AgentConversationSchema)
    if (!isCurrent()) return
    conversation.value = createdConversation
    conversations.value = [createdConversation, ...conversations.value]
    messages.value = [{ id: `welcome-${createdConversation.id}`, conversationId: createdConversation.id, organizationId: createdConversation.organizationId, role: 'assistant', content: `Hallo! Ich habe den Überblick zu ${scopeLabel.value} geladen. Wobei soll ich dir helfen?`, mediaAssetIds: [], createdAt: new Date().toISOString() }]
    proposals.value = []
    messageMediaAssetIds.value = []
    cachedConversation.value = { scopeKey: expectedScopeKey, id: createdConversation.id }
  } catch {
    if (!isCurrent()) return
    errorMessage.value = 'Es konnte keine neue Unterhaltung gestartet werden. Bitte versuche es erneut.'
  } finally {
    if (startingNewConversation.value) startingNewConversation.value = false
  }
}

async function send() {
  const content = prompt.value.trim()
  if (!content || !conversation.value || sending.value || switchingConversationId.value || startingNewConversation.value) return
  const run = ++sendRun
  const expectedInitializeRun = initializeRun
  const expectedScopeKey = scopeKey.value
  const conversationId = conversation.value.id
  const isCurrent = () => run === sendRun
    && expectedInitializeRun === initializeRun
    && expectedScopeKey === scopeKey.value
    && conversation.value?.id === conversationId
  sending.value = true
  errorMessage.value = ''
  prompt.value = ''
  // Ab hier ist die Nachricht gespeichert und der Agentenlauf erfolgt. Scheitert danach nur die
  // Aktualisierung, darf die Seite den Text nicht als "keine Aktion ausgefuehrt" zuruecklegen --
  // ein erneutes Senden verdoppelte Nachricht und Agentenlauf.
  let delivered = false
  try {
    const detail = await api.request(
      `/v1/agent/conversations/${conversationId}/messages`,
      { method: 'POST', body: { content, mediaAssetIds: messageMediaAssetIds.value } },
      AgentConversationDetailSchema,
    )
    if (!isCurrent()) return
    delivered = true
    conversation.value = detail.conversation
    conversations.value = [detail.conversation, ...conversations.value.filter((entry) => entry.id !== detail.conversation.id)]
    messages.value = detail.messages
    messageMediaAssetIds.value = []
    const loadedProposals = await api.request(`/v1/agent/conversations/${conversationId}/action-proposals`, {}, z.array(AgentActionProposalSchema))
    if (!isCurrent()) return
    proposals.value = loadedProposals
    if (scopeInput.value) {
      const refreshedWorkspace = await api.request('/v1/agent/workspace', { query: scopeInput.value }, AgentWorkspaceSchema)
      if (!isCurrent()) return
      workspace.value = refreshedWorkspace
    }
  } catch {
    if (!isCurrent()) return
    if (delivered) {
      errorMessage.value = 'Die Nachricht wurde verarbeitet, Vorschläge und Übersicht konnten aber nicht aktualisiert werden. Bitte lade die Seite neu.'
    } else {
      prompt.value = content
      errorMessage.value = 'Die Nachricht konnte nicht verarbeitet werden. Es wurde keine Aktion ausgeführt.'
    }
  } finally {
    if (isCurrent()) sending.value = false
  }
}

async function refreshActionProposals() {
  if (!conversation.value) return
  const conversationId = conversation.value.id
  const loadedProposals = await api.request(`/v1/agent/conversations/${conversationId}/action-proposals`, {}, z.array(AgentActionProposalSchema))
  if (conversation.value?.id !== conversationId) return
  proposals.value = loadedProposals
}

async function actOnProposal(proposal: AgentActionProposal, action: 'confirm' | 'cancel') {
  if (proposal.status !== 'pending' || actingProposalId.value) return
  actingProposalId.value = proposal.id
  errorMessage.value = ''
  // Wie in send(): nach der Bestaetigung ist die Aktion ausgefuehrt. Ein Fehler der folgenden
  // Aktualisierung darf sie nicht als "nicht bestaetigt" melden; die Karte uebernimmt deshalb sofort
  // den zurueckgegebenen Stand, statt auf "offen" stehen zu bleiben.
  let executed = false
  const expectedScopeKey = scopeKey.value
  const isCurrentScope = () => expectedScopeKey === scopeKey.value
  try {
    const updated = await api.request(`/v1/agent/action-proposals/${proposal.id}/${action}`, { method: 'POST' }, AgentActionProposalSchema)
    executed = true
    proposals.value = proposals.value.map((entry) => (entry.id === updated.id ? updated : entry))
    await Promise.all([
      refreshActionProposals(),
      scopeInput.value ? api.request('/v1/agent/workspace', { query: scopeInput.value }, AgentWorkspaceSchema).then((value) => { if (isCurrentScope()) workspace.value = value }) : Promise.resolve(),
    ])
  } catch (error) {
    if (!isCurrentScope()) return
    if (executed) {
      errorMessage.value = action === 'confirm'
        ? 'Die Aktion wurde bestätigt, die Übersicht konnte aber nicht aktualisiert werden. Bitte lade die Seite neu.'
        : 'Der Vorschlag wurde verworfen, die Übersicht konnte aber nicht aktualisiert werden. Bitte lade die Seite neu.'
    } else {
      errorMessage.value = action === 'confirm' ? actionConfirmationError(error) : 'Der Vorschlag konnte nicht verworfen werden.'
    }
  } finally {
    actingProposalId.value = null
  }
}

function actionConfirmationError(error: unknown) {
  const code = error instanceof ApiRequestError ? error.code : undefined
  if (code === 'media_gate_blocked') return 'Die Veröffentlichung wurde wegen einer Medien- oder Einwilligungsprüfung gestoppt.'
  if (code === 'validation_failed') return 'Die Veröffentlichung wurde von der Plattformprüfung abgelehnt.'
  if (code === 'not_due_yet') return 'Die Veröffentlichung ist noch nicht fällig.'
  if (code === 'publishing_disabled') return 'Die Veröffentlichung ist in der Plattformadministration derzeit deaktiviert.'
  if (code === 'publish_failed') return 'Die Plattform konnte den Beitrag nicht veröffentlichen. Der Status wurde für die Nachverfolgung gespeichert.'
  if (code === 'invalid_status') return 'Der Veröffentlichungsstatus hat sich verändert. Es wurde nichts erneut ausgeführt.'
  return 'Die Aktion konnte nicht bestätigt werden. Es wurde nichts erneut ausgeführt.'
}

function publicationActivityDescription(activity: AgentWorkspace['publicationActivities'][number]) {
  if (activity.status === 'action_required') return 'Die Veröffentlichung konnte nicht sicher abgeschlossen werden. Prüfe den Beitrag und den Plattformstatus.'
  if (activity.errorClass === 'validation') return 'Die Plattformprüfung hat den Beitrag abgelehnt.'
  return 'Die Veröffentlichung ist fehlgeschlagen. Prüfe den Beitrag und die Kanalverbindung.'
}

function proposalTitle(proposal: AgentActionProposal) {
  if (proposal.toolName === 'create_event') return `Termin: ${proposal.input.title}`
  if (proposal.toolName === 'create_invitation') return `Einladung: ${proposal.input.email}`
  if (proposal.toolName === 'save_content_brief') return 'Content-Brief speichern'
  if (proposal.toolName === 'start_text_generation') return 'Textgeneration starten'
  if (proposal.toolName === 'accept_text_candidate') return 'Textkandidat übernehmen'
  if (proposal.toolName === 'schedule_publication') return `Beitrag auf ${proposal.input.platform} einplanen`
  if (proposal.toolName === 'execute_publication') return 'Beitrag jetzt veröffentlichen'
  return 'Freigabe anfordern'
}

function proposalDescription(proposal: AgentActionProposal) {
  if (proposal.toolName === 'create_event') return `Beginn: ${formatDate(proposal.input.startsAt)}`
  if (proposal.toolName === 'create_invitation') return `Rolle: ${proposal.input.role} · Der Versand startet erst nach deiner Bestätigung.`
  if (proposal.toolName === 'save_content_brief') return `${Object.keys(proposal.input.sourceMaterial.facts).length} bestätigte Fakten · Die Textwerkstatt startet erst über den nächsten Schritt.`
  if (proposal.toolName === 'start_text_generation') return `${Object.keys(proposal.input.sourceMaterial.facts).length} bestätigte Fakten · Der Textkandidat wird nach deiner Bestätigung asynchron erstellt.`
  if (proposal.toolName === 'accept_text_candidate') return 'Der bereite Textkandidat wird als neue, unveränderliche Beitragsversion übernommen.'
  if (proposal.toolName === 'schedule_publication') return proposal.input.scheduledFor ? `Geplant für ${formatDate(proposal.input.scheduledFor)}.` : 'Wird sofort zur Veröffentlichung eingeplant; die externe Veröffentlichung bleibt ein eigener Schritt.'
  if (proposal.toolName === 'execute_publication') return 'Die Veröffentlichung wird nach deiner Bestätigung extern ausgeführt.'
  return 'Die aktuelle Beitragsversion wird an die bestehende Freigaberoute übergeben.'
}

function contentBriefHref(proposal: AgentActionProposal) {
  if (proposal.toolName !== 'save_content_brief' || proposal.status !== 'confirmed') return null
  const draft = proposal.targetRefs.find((reference) => reference.entityType === 'text_workshop_drafts')
  return draft ? `/erstellen?draftId=${draft.id}` : null
}

function textGenerationHref(proposal: AgentActionProposal) {
  if (proposal.toolName !== 'start_text_generation' || proposal.status !== 'confirmed') return null
  const session = proposal.targetRefs.find((reference) => reference.entityType === 'composition_sessions')
  return session ? `/erstellen?sessionId=${session.id}` : null
}

function formatDate(value: string | null) {
  return value ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Ohne Termin'
}
</script>

<template>
  <div class="mx-auto max-w-7xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="eyebrow mb-3">Arbeitsplatz</div>
        <h1 class="font-display text-3xl font-extrabold tracking-[-.04em]">Vereinsassistent</h1>
        <p class="mt-2 text-sm text-[#727a75]">Organisiere deine Arbeit im Chat. Änderungen und Veröffentlichungen werden immer erst bestätigt.</p>
      </div>
      <span class="inline-flex items-center gap-2 rounded-full bg-[#edf1e8] px-3 py-1.5 text-xs font-semibold text-[#496052]"><Bot :size="15" /> Aktiver Bereich: {{ scopeLabel }}</span>
    </header>

    <p v-if="errorMessage" class="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{{ errorMessage }}</p>
    <div v-if="loading" class="card grid min-h-80 place-items-center text-sm text-[#727a75]"><LoaderCircle class="animate-spin" :size="20" /> <span class="mt-3">Assistent wird vorbereitet …</span></div>
    <div v-else-if="!scopeInput" class="card p-10 text-center text-sm text-[#727a75]">Wähle zuerst einen Verein oder eine Abteilung aus.</div>
    <div v-else class="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,.8fr)]">
      <section class="card flex min-h-[620px] flex-col overflow-hidden">
        <div class="flex items-center gap-3 border-b border-[#e7e8e1] px-5 py-4">
          <span class="grid h-9 w-9 place-items-center rounded-xl bg-primary text-white"><Sparkles :size="17" /></span>
          <div><h2 class="text-sm font-bold">Vereinsfunk-Assistent</h2><p class="text-xs text-[#727a75]">Bereitet Änderungen vor, die du anschließend bestätigst.</p></div>
        </div>
        <div class="flex-1 space-y-4 overflow-y-auto p-5">
          <article v-for="message in messages" :key="message.id" class="flex" :class="message.role === 'user' ? 'justify-end' : 'justify-start'">
            <div class="max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6" :class="message.role === 'user' ? 'bg-primary text-white' : 'bg-[#f2f4ee] text-[#28372e]'">
              <AgentMarkdown v-if="message.role === 'assistant'" :content="message.content" />
              <template v-else>{{ message.content }}</template>
              <p v-if="message.mediaAssetIds.length" class="mt-2 text-[11px]"><Paperclip :size="12" class="mr-1 inline" />{{ message.mediaAssetIds.length }} Anhang{{ message.mediaAssetIds.length === 1 ? '' : 'e' }}</p>
            </div>
          </article>
          <div v-if="sending" class="flex items-center gap-2 text-xs text-[#727a75]"><LoaderCircle class="animate-spin" :size="15" /> Der Assistent prüft den Arbeitsbereich …</div>
        </div>
        <form class="border-t border-[#e7e8e1] p-4" @submit.prevent="send">
          <label class="sr-only" for="assistant-prompt">Nachricht an den Assistenten</label>
          <div class="flex items-end gap-2 rounded-2xl border border-[#dfe2da] bg-white p-2 focus-within:ring-2 focus-within:ring-primary/30">
            <textarea id="assistant-prompt" v-model="prompt" maxlength="4000" rows="2" class="min-h-12 flex-1 resize-none border-0 bg-transparent px-2 py-1 text-sm outline-none" placeholder="Zum Beispiel: Welche Freigaben sind offen?" @keydown.enter.exact.prevent="send" />
            <button type="submit" :disabled="!prompt.trim() || sending || switchingConversationId !== null || startingNewConversation" class="focus-ring grid h-10 w-10 place-items-center rounded-xl bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50" aria-label="Nachricht senden"><ArrowUp :size="18" /></button>
          </div>
          <MediaAttachmentUpload v-if="scope?.organizationId" :key="`${scope.organizationId}:${scope.departmentId ?? 'org'}:${scope.teamId ?? ''}`" v-model="messageMediaAssetIds" class="mt-3 px-2" :organization-id="scope.organizationId" :department-id="scope.departmentId ?? null" :team-id="scope.teamId" :max="10" />
          <p class="mt-2 px-2 text-[11px] text-[#7a827c]">Anhänge bleiben privat. Sie werden nicht automatisch an das Textmodell gesendet; eine Bildbearbeitung braucht immer einen eigenen bestätigten Auftrag. Termine und Einladungen werden als Karte vorbereitet und erst nach deiner Bestätigung ausgeführt.</p>
        </form>
      </section>

      <aside class="space-y-5">
        <section class="card p-5">
          <div class="mb-4 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2"><History :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Verlauf</h2></div>
            <button type="button" class="focus-ring inline-flex items-center gap-1 rounded-lg border border-[#dfe2da] px-2 py-1 text-xs font-semibold text-[#435047] disabled:opacity-50" :disabled="startingNewConversation || sending" @click="startNewConversation"><Plus :size="13" /> Neu</button>
          </div>
          <div v-if="conversations.length" class="space-y-1.5">
            <button
              v-for="entry in conversations" :key="entry.id" type="button"
              class="focus-ring flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition"
              :class="entry.id === conversation?.id ? 'bg-primary text-white' : 'text-[#435047] hover:bg-[#f2f4ee]'"
              :disabled="switchingConversationId !== null || startingNewConversation || sending"
              @click="switchConversation(entry.id)"
            >
              <span class="min-w-0 flex-1 truncate">{{ entry.title || formatDate(entry.lastActivityAt) }}</span>
              <LoaderCircle v-if="switchingConversationId === entry.id" class="animate-spin" :size="13" />
            </button>
          </div>
          <p v-else class="text-sm text-[#727a75]">Noch keine früheren Unterhaltungen.</p>
        </section>
        <section v-if="proposals.length" class="card p-5">
          <div class="mb-4 flex items-center gap-2"><UserPlus :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Vorgeschlagene Aktionen</h2></div>
          <div class="space-y-3">
            <article v-for="proposal in proposals" :key="proposal.id" class="rounded-xl border border-[#e2e5de] p-3">
              <p class="text-sm font-semibold">{{ proposalTitle(proposal) }}</p>
              <p class="mt-1 text-xs text-[#727a75]">{{ proposalDescription(proposal) }}</p>
              <p v-if="proposal.status === 'pending'" class="mt-2 text-[11px] text-[#7a827c]">Bestätigbar bis {{ formatDate(proposal.expiresAt) }}</p>
              <p v-else class="mt-2 text-[11px] capitalize text-[#7a827c]">{{ proposal.status.replaceAll('_', ' ') }}</p>
              <div v-if="proposal.status === 'pending'" class="mt-3 flex gap-2">
                <button class="focus-ring inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50" :disabled="actingProposalId !== null" @click="actOnProposal(proposal, 'confirm')"><CheckCircle2 :size="14" /> Bestätigen</button>
                <button class="focus-ring inline-flex items-center gap-1 rounded-lg border border-[#dfe2da] px-2.5 py-1.5 text-xs font-semibold text-[#536056] disabled:opacity-50" :disabled="actingProposalId !== null" @click="actOnProposal(proposal, 'cancel')"><X :size="14" /> Verwerfen</button>
              </div>
              <NuxtLink v-else-if="contentBriefHref(proposal)" :to="contentBriefHref(proposal)!" class="focus-ring mt-3 inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white"><FileText :size="14" /> In Textwerkstatt öffnen</NuxtLink>
              <NuxtLink v-else-if="textGenerationHref(proposal)" :to="textGenerationHref(proposal)!" class="focus-ring mt-3 inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white"><Sparkles :size="14" /> Kandidat öffnen</NuxtLink>
            </article>
          </div>
        </section>
        <section v-if="workspace?.readyTextCandidates.length" class="card p-5">
          <div class="mb-4 flex items-center gap-2"><Sparkles :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Bereite Textkandidaten</h2></div>
          <div class="space-y-3">
            <NuxtLink v-for="candidate in workspace.readyTextCandidates" :key="candidate.id" :to="`/erstellen?sessionId=${candidate.sessionId}`" class="block rounded-xl border border-[#e2e5de] p-3 transition hover:bg-[#f6f8f3]">
              <p class="text-sm font-semibold">{{ candidate.headline || 'Textkandidat' }}</p>
              <p class="mt-1 text-xs text-[#727a75]">Im Chat kannst du die Übernahme vorbereiten.</p>
            </NuxtLink>
          </div>
        </section>
        <section v-if="workspace?.duePublications.length" class="card p-5">
          <div class="mb-4 flex items-center gap-2"><Send :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Bereit zur Veröffentlichung</h2></div>
          <div class="space-y-3">
            <NuxtLink v-for="publication in workspace.duePublications" :key="publication.id" to="/beitraege" class="block rounded-xl border border-[#e2e5de] p-3 transition hover:bg-[#f6f8f3]">
              <p class="text-sm font-semibold">{{ publication.title || 'Ohne Titel' }}</p>
              <p class="mt-1 text-xs capitalize text-[#727a75]">{{ publication.platform }} · Im Chat kannst du die Veröffentlichung vorbereiten.</p>
            </NuxtLink>
          </div>
        </section>
        <section v-if="workspace?.publicationActivities.length" class="card border-amber-200 p-5">
          <div class="mb-4 flex items-center gap-2"><Send :size="17" class="text-amber-700" /><h2 class="font-display text-base font-bold">Veröffentlichungen prüfen</h2></div>
          <div class="space-y-3">
            <NuxtLink v-for="activity in workspace.publicationActivities" :key="activity.id" to="/beitraege" class="block rounded-xl border border-amber-200 p-3 transition hover:bg-amber-50">
              <p class="text-sm font-semibold">{{ activity.title || 'Ohne Titel' }}</p>
              <p class="mt-1 text-xs text-[#727a75]">{{ publicationActivityDescription(activity) }}</p>
            </NuxtLink>
          </div>
        </section>
        <section class="card p-5">
          <div class="mb-4 flex items-center gap-2"><CheckCircle2 :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Deine offenen Freigaben</h2></div>
          <div v-if="workspace?.pendingApprovals.length" class="space-y-3">
            <NuxtLink v-for="item in workspace.pendingApprovals" :key="item.stageId" :to="`/beitraege/${item.postId}`" class="block rounded-xl border border-[#e2e5de] p-3 transition hover:bg-[#f6f8f3]">
              <p class="text-sm font-semibold">{{ item.title || item.label }}</p><p class="mt-1 text-xs text-[#727a75]">{{ item.label }} · {{ formatDate(item.deadlineAt) }}</p>
            </NuxtLink>
          </div>
          <p v-else class="text-sm text-[#727a75]">Keine Freigaben warten auf dich.</p>
        </section>
        <section class="card p-5">
          <div class="mb-4 flex items-center gap-2"><CalendarDays :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Kommende Termine</h2></div>
          <div v-if="workspace?.events.length" class="space-y-3">
            <NuxtLink v-for="event in workspace.events" :key="event.id" to="/kalender" class="block rounded-xl border border-[#e2e5de] p-3 transition hover:bg-[#f6f8f3]"><p class="text-sm font-semibold">{{ event.title }}</p><p class="mt-1 text-xs text-[#727a75]">{{ formatDate(event.startsAt) }}</p></NuxtLink>
          </div>
          <p v-else class="text-sm text-[#727a75]">Keine kommenden Termine im Bereich.</p>
        </section>
        <section class="card p-5">
          <div class="mb-4 flex items-center gap-2"><FileText :size="17" class="text-forest" /><h2 class="font-display text-base font-bold">Aktuelle Beiträge</h2></div>
          <div v-if="workspace?.posts.length" class="space-y-3">
            <NuxtLink v-for="post in workspace.posts" :key="post.id" to="/beitraege" class="block rounded-xl border border-[#e2e5de] p-3 transition hover:bg-[#f6f8f3]"><p class="text-sm font-semibold">{{ post.title || 'Ohne Titel' }}</p><p class="mt-1 text-xs capitalize text-[#727a75]">{{ post.status.replaceAll('_', ' ') }}</p></NuxtLink>
          </div>
          <p v-else class="text-sm text-[#727a75]">Noch keine Beiträge im Bereich.</p>
        </section>
      </aside>
    </div>
  </div>
</template>
