<script setup lang="ts">
import { FileText, Plus, Trash2 } from '@lucide/vue'
import { PostListResponseSchema, TextWorkshopDraftRowSchema, type PostGroup, type PostListItem } from '@vereinsfunk/contracts'
import { z } from 'zod'
import { groupPosts, postAction, postLine } from '../../utils/postPage'
import { nearestGroup } from '../../utils/startPage'

// Plan 060: alle Beitraege der gewaehlten Gruppe, geordnet danach, wer als Naechstes dran ist. Was die
// Person selbst tun kann, bestimmt die API (group, decision, canEdit).
type WorkshopDraft = z.infer<typeof TextWorkshopDraftRowSchema>

const api = useApiClient()
const { organizationId, departmentId, teamId, organization, organizationTimezone } = await useActiveScope()
const groupLogo = useGroupLogo()
const canCreate = computed(() => organizationId.value !== null && useCan('post.create', { organizationId: organizationId.value, departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined }))

const openPosts = ref<PostListItem[]>([])
const donePosts = ref<PostListItem[]>([])
const drafts = ref<WorkshopDraft[]>([])
const hasMore = ref(false)
const loading = ref(true)
const openFailed = ref(false)
const doneFailed = ref(false)
const draftsFailed = ref(false)

const scopeQuery = () => ({ organizationId: organizationId.value!, departmentId: departmentId.value ?? undefined, teamId: teamId.value ?? undefined })
const loadPosts = (view: 'open' | 'done', offset = 0) => api.request('/v1/posts', { query: { ...scopeQuery(), view, offset } }, PostListResponseSchema)
const loadDrafts = () => api.request('/v1/text-workshop/drafts', { query: scopeQuery() }, z.object({ drafts: z.array(TextWorkshopDraftRowSchema) }))

// Die Gruppe wechselt ohne Remount: Nur der zuletzt gestartete Lauf schreibt.
const moreRuns = useLatestRequest()
const loadingMore = ref(false)
const moreFailed = ref(false)
const actionError = ref('')
const { ready } = useScopedLoad(() => `${organizationId.value}:${departmentId.value}:${teamId.value}`, async (_key, isLatest) => {
  // Verwirft auch ein laufendes "Mehr anzeigen" der vorigen Gruppe.
  moreRuns.begin()
  openPosts.value = []; donePosts.value = []; drafts.value = []
  hasMore.value = false; loadingMore.value = false; moreFailed.value = false; actionError.value = ''
  openFailed.value = false; doneFailed.value = false; draftsFailed.value = false
  if (!organizationId.value) { loading.value = false; return }
  loading.value = true
  const [open, done, workshop] = await Promise.all([
    loadPosts('open').catch(() => null),
    loadPosts('done').catch(() => null),
    // Wer nur freigibt, hat keine eigenen Entwuerfe und darf sie nicht abfragen.
    canCreate.value ? loadDrafts().catch(() => null) : { drafts: [] },
  ])
  if (!isLatest()) return
  openPosts.value = open?.items ?? []
  donePosts.value = done?.items ?? []
  drafts.value = workshop?.drafts ?? []
  hasMore.value = done?.hasMore ?? false
  openFailed.value = open === null
  doneFailed.value = done === null
  draftsFailed.value = workshop === null
  loading.value = false
})
await ready

async function showMore() {
  const isLatest = moreRuns.begin()
  loadingMore.value = true
  moreFailed.value = false
  try {
    const page = await loadPosts('done', donePosts.value.length)
    if (!isLatest()) return
    // Kommt inzwischen ein Beitrag dazu, verschiebt sich die Seite und ein schon gezeigter steht noch einmal darin.
    const shown = new Set(donePosts.value.map((post) => post.id))
    donePosts.value = [...donePosts.value, ...page.items.filter((post) => !shown.has(post.id))]
    hasMore.value = page.hasMore
  } catch {
    if (isLatest()) moreFailed.value = true
  } finally {
    if (isLatest()) loadingMore.value = false
  }
}

const GROUP_TITLES: Record<PostGroup, string> = { needs_you: 'Braucht dich', in_progress: 'In Arbeit', planned: 'Geplant', done: 'Abgeschlossen' }
const sections = computed(() => {
  const groups = groupPosts([...openPosts.value, ...donePosts.value])
  return (Object.keys(GROUP_TITLES) as PostGroup[])
    .map((key) => ({ key, title: GROUP_TITLES[key], posts: groups[key], drafts: key === 'in_progress' ? drafts.value : [] }))
    .filter((section) => section.posts.length + section.drafts.length > 0)
})

function groupOf(target: { departmentId: string | null; teamId: string | null }) {
  return organization.value ? nearestGroup(organization.value, target) : null
}
// Die gewaehlte Gruppe steht schon oben auf der Seite; genannt wird nur eine andere.
function withGroup(line: string, target: { departmentId: string | null; teamId: string | null }): string {
  const group = groupOf(target)
  return !group || group.name === groupOf({ departmentId: departmentId.value, teamId: teamId.value })?.name ? line : `${group.name}: ${line}`
}

function draftTitle(draft: WorkshopDraft): string {
  const firstFact = draft.payload.factsText.split('\n').find((line) => line.trim())
  return firstFact?.split(':').slice(1).join(':').trim() || draft.payload.observation.trim().split('\n')[0] || 'Angefangener Beitrag'
}
const deletingId = ref<string | null>(null)
async function deleteDraft(draft: WorkshopDraft) {
  if (!(await confirmAction({ title: 'Entwurf löschen?', description: draftTitle(draft), action: 'Löschen' }))) return
  deletingId.value = draft.id
  actionError.value = ''
  try {
    await api.request(`/v1/text-workshop/drafts/${draft.id}`, { method: 'DELETE' })
    drafts.value = drafts.value.filter((item) => item.id !== draft.id)
  } catch {
    actionError.value = 'Der Entwurf konnte nicht gelöscht werden. Bitte versuche es erneut.'
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-x-4">
      <PageHeader title="Beiträge" />
      <NuxtLink v-if="canCreate" to="/erstellen" class="focus-ring mb-8 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white">
        <Plus :size="17" /> Neuer Beitrag
      </NuxtLink>
    </div>

    <p v-if="openFailed" role="alert" class="card mb-6 p-5 text-sm text-destructive">Die offenen Beiträge konnten nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-if="draftsFailed" role="alert" class="card mb-6 p-5 text-sm text-destructive">Deine angefangenen Beiträge konnten nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-if="actionError" role="alert" class="mb-6 text-sm text-destructive">{{ actionError }}</p>

    <p v-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Beiträge werden geladen …</p>
    <div v-else-if="sections.length" class="space-y-8">
      <section v-for="section in sections" :key="section.key" :aria-labelledby="`posts-${section.key}`">
        <h2 :id="`posts-${section.key}`" class="mb-3 font-display text-lg font-bold">{{ section.title }}</h2>
        <ul class="card divide-y divide-border overflow-hidden">
          <li v-for="post in section.posts" :key="post.id">
            <ListRow :title="post.version?.title || 'Beitrag ohne Titel'" :detail="withGroup(postLine(post, organizationTimezone), post)" :action="postAction(post)" :to="`/beitraege/${post.id}`">
              <img v-if="post.thumbnailUrl" :src="post.thumbnailUrl" alt="" class="h-12 w-12 shrink-0 rounded-xl object-cover" />
              <span v-else class="grid h-12 w-12 shrink-0 place-items-center"><GroupLogo :name="groupOf(post)?.name ?? ''" :logo-url="groupLogo(groupOf(post)?.scope ?? { organizationId: post.organizationId, departmentId: null, teamId: null })" /></span>
              <template v-if="post.decision?.isOverdue" #note>, <span class="font-semibold text-warning">überfällig</span></template>
            </ListRow>
          </li>
          <li v-for="draft in section.drafts" :key="draft.id" class="flex items-center">
            <ListRow class="min-w-0 flex-1" :title="draftTitle(draft)" detail="Noch ohne fertigen Text" action="Weiter" :to="`/erstellen?draftId=${draft.id}`">
              <span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><FileText :size="18" /></span>
            </ListRow>
            <button type="button" :disabled="deletingId === draft.id" class="focus-ring mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:text-destructive disabled:opacity-60" :aria-label="`Entwurf löschen: ${draftTitle(draft)}`" @click="deleteDraft(draft)">
              <Trash2 :size="17" />
            </button>
          </li>
        </ul>
        <div v-if="section.key === 'done' && hasMore" class="mt-3 text-center">
          <p v-if="moreFailed" role="alert" class="mb-2 text-sm text-destructive">Weitere Beiträge konnten nicht geladen werden.</p>
          <ShadcnButton class="min-h-11" variant="outline" :disabled="loadingMore" @click="showMore">Mehr anzeigen</ShadcnButton>
        </div>
      </section>
    </div>
    <EmptyState v-else-if="!openFailed && !draftsFailed && !doneFailed" class="card">Noch keine Beiträge. Hier siehst du später, was angefangen, geplant und erschienen ist.</EmptyState>
    <p v-if="doneFailed" role="alert" class="card mt-6 p-5 text-sm text-destructive">Die abgeschlossenen Beiträge konnten nicht geladen werden. Bitte lade die Seite neu.</p>
  </div>
</template>
