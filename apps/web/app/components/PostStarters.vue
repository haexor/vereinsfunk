<script setup lang="ts">
import { anchorScopes, canUsePermissionAtScope } from '../modules/registry'
import { textDraftKey, storedDraftText } from '../utils/textWorkshopDraft'
import { idsWithPost } from '../utils/occasionPosts'
import { occasionLink, postOccasions } from '../utils/postOccasions'

// Erster Schritt eines neuen Beitrags: Anlass waehlen. Jede Wahl ist eine Adresse, der zweite Schritt
// (PostComposer) liest daraus, womit er beginnt.
const session = await useSession()
const activeScope = await useActiveScope()
const { organization, scope, organizationTimezone: timezone } = activeScope
const { entries: moduleEntries } = await useScopeModules()
const { recentMatches, dates, loading, failed, ready } = useStartSchedule(activeScope)

const occasions = computed(() => {
  const organizationScope = organization.value
  const selected = scope.value
  if (!organizationScope || !selected) return []
  const canWrite = (target: typeof selected) => canUsePermissionAtScope(moduleEntries.value, anchorScopes(organizationScope, target), target, 'post.create')
  return postOccasions(recentMatches.value, dates.value, timezone.value).flatMap((occasion) => {
    const to = occasionLink(occasion, organizationScope, selected, canWrite)
    return to ? [{ ...occasion, to }] : []
  })
})

const startedText = ref('')
watch(scope, (selected) => {
  startedText.value = import.meta.client && session.value && selected ? storedDraftText(localStorage.getItem(textDraftKey(session.value.userId, selected))) : ''
}, { immediate: true })

// Nur ein Hinweis: Schlaegt die Abfrage fehl, fehlt er, nicht der Anlass.
const written = ref(new Set<string>())
const { begin } = useLatestRequest()
async function markWritten() {
  const isLatest = begin()
  written.value = new Set()
  const selected = scope.value
  if (!selected || !occasions.value.length) return
  const idsOf = (kind: 'fixture' | 'event') => occasions.value.filter((occasion) => occasion.kind === kind).map((occasion) => occasion.id)
  const found = await Promise.all([
    idsWithPost(useSupabaseClient(), selected.organizationId, 'fixture_id', idsOf('fixture')),
    idsWithPost(useSupabaseClient(), selected.organizationId, 'club_event_id', idsOf('event')),
  ])
  if (isLatest()) written.value = new Set(found.flatMap((ids) => [...(ids ?? [])]))
}
watch(occasions, () => { void markWritten().catch(() => undefined) })
await ready
</script>

<template>
  <div>
    <p v-if="failed" role="alert" class="mb-4 text-sm text-destructive">Die Spiele und Termine konnten nicht geladen werden. Du kannst trotzdem frei schreiben.</p>
    <p v-if="loading" class="mb-4 text-sm text-muted-foreground">Spiele und Termine werden geladen …</p>
    <ul class="card divide-y divide-border overflow-hidden">
      <li v-if="startedText">
        <ListRow class="min-w-0" title="Angefangenen Beitrag weiterschreiben" :detail="startedText.length > 80 ? `${startedText.slice(0, 80)} …` : startedText" action="Weiter" to="/erstellen?weiter=1" />
      </li>
      <li v-for="occasion in occasions" :key="occasion.key">
        <ListRow :title="occasion.title" :detail="occasion.detail" :action="occasion.action" :to="occasion.to">
          <template v-if="written.has(occasion.id)" #note>, hat schon einen Beitrag</template>
        </ListRow>
      </li>
      <li><ListRow title="Etwas anderes" detail="Eigenes Thema, ohne Termin" action="Schreiben" to="/erstellen?neu=1" /></li>
    </ul>
  </div>
</template>
