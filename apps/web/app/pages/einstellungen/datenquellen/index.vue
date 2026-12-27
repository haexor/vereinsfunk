<script setup lang="ts">
import { IntegrationSyncConflictSchema } from '@vereinsfunk/contracts'
import { useDataSources } from '../../../composables/useDataSources'
import { sourceLine, sourceState } from '../../../utils/dataSources'

// Plan 062, PR 4: alle Quellen mit Stand; verwaltet wird auf der Seite jeder Quelle.
const { api, organizationTimezone, canManage, sources, loading, loadError } = await useDataSources()

const openQuestions = ref<Record<string, number>>({})
watch(sources, async (list) => {
  openQuestions.value = {}
  await Promise.all(list.map(async (source) => {
    // Eine Zusatzangabe: laesst sie sich nicht laden, fehlt nur der Hinweis.
    const pending = await api.request(`/v1/integration-sources/${source.id}/conflicts`, { query: { resolution: 'pending' } }, IntegrationSyncConflictSchema.array()).catch(() => [])
    if (sources.value === list) openQuestions.value[source.id] = pending.length
  }))
}, { immediate: true })
</script>

<template>
  <div>
    <PageHeader title="Einstellungen">
      Spielpläne und Mitglieder übernehmen, statt sie abzutippen.
      <template v-if="canManage" #actions>
        <ShadcnButton class="min-h-11" @click="navigateTo('/einstellungen/datenquellen/neu')">Quelle hinzufügen</ShadcnButton>
      </template>
    </PageHeader>

    <p v-if="loading" class="card p-8 text-center text-sm text-muted-foreground">Wird geladen …</p>
    <p v-else-if="loadError" role="alert" class="card p-5 text-sm text-destructive">{{ loadError }}</p>
    <EmptyState v-else-if="!canManage" class="card">Datenquellen richtet die Vereins- oder Abteilungsleitung ein.</EmptyState>
    <EmptyState v-else-if="!sources.length" class="card">Noch keine Quelle.</EmptyState>
    <ul v-else class="card divide-y divide-border overflow-hidden">
      <li v-for="source in sources" :key="source.id">
        <ListRow :title="source.displayName" :detail="sourceLine(source, organizationTimezone)" :to="`/einstellungen/datenquellen/${source.id}`">
          <template #action><span class="font-semibold text-warning">{{ sourceState(source, openQuestions[source.id] ?? 0) }}</span></template>
        </ListRow>
      </li>
    </ul>
  </div>
</template>
