<script setup lang="ts">
import { ChevronRight, Users } from '@lucide/vue'
import type { Permission } from '@vereinsfunk/authorization'

// Plan 063: PlayerBoard und Matchspace zeigen immer eine Mannschaft. Steht oben der Verein oder eine
// Abteilung, fragt die Seite und schaltet oben um; wer nur eine hat, wird nicht gefragt.
// permission: nur Mannschaften anbieten, in denen die Person dieses Recht (oder eines davon) hat.
const props = defineProps<{ moduleName: string; permission?: Permission | readonly Permission[] }>()
const { teams, teamId } = await useModuleTeam(props.permission)
// Erst im Browser: die Wahl haengt am Arbeitsbereich, und der kann wechseln, waehrend die Frage steht.
onMounted(() => {
  watch(teams, () => {
    // Steht oben schon eine andere Mannschaft, entscheidet die Person selbst.
    if (!teamId.value && teams.value.length === 1) teamId.value = teams.value[0]!.id
  }, { immediate: true })
})
</script>

<template>
  <section v-if="teams.length === 0" class="card">
    <EmptyState :icon="Users">
      In diesem Arbeitsbereich gibt es keine Mannschaft, auf die du Zugriff hast. Wähle oben eine andere Gruppe oder lege unter „Abteilungen“ eine Mannschaft an.
    </EmptyState>
  </section>
  <section v-else class="max-w-xl">
    <h2 class="font-display text-lg font-bold">Welche Mannschaft?</h2>
    <p class="mt-1 text-sm text-muted-foreground">{{ moduleName }} zeigt immer eine Mannschaft. Du kannst oben jederzeit wechseln.</p>
    <ul class="card mt-4 divide-y divide-border">
      <li v-for="item in teams" :key="item.id">
        <button type="button" class="focus-ring flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left" @click="teamId = item.id">
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold">{{ item.name }}</span>
            <span class="block truncate text-sm text-muted-foreground">{{ item.departmentName }}</span>
          </span>
          <ChevronRight :size="18" class="text-muted-foreground" />
        </button>
      </li>
    </ul>
  </section>
</template>
