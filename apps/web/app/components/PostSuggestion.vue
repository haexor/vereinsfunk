<script setup lang="ts">
import type { Candidate } from '../utils/textWorkshopDraft'

// Vorschlag der KI, wenn er nicht von selbst auf der Beitragsseite aufgeht: beim Neuschreiben eines
// Beitrags und beim Wiederoeffnen eines fertigen Vorschlags.
defineProps<{ candidate: Candidate | null; canOpen: boolean; disabled: boolean }>()
const emit = defineEmits<{ accept: []; revise: [instruction: string] }>()
const instruction = ref('')
</script>

<template>
  <section class="card grid gap-5 p-5 sm:p-7">
    <p v-if="candidate?.generated_content" class="whitespace-pre-line text-sm leading-6">{{ candidate.generated_content.caption }}</p>
    <div v-if="canOpen"><ShadcnButton class="min-h-11" :disabled="disabled" @click="emit('accept')">Beitrag öffnen</ShadcnButton></div>
    <form class="grid gap-3" @submit.prevent="emit('revise', instruction.trim())">
      <UiTextarea v-model="instruction" label="Was soll anders werden?" :maxlength="500" />
      <div><ShadcnButton type="submit" class="min-h-11" :variant="canOpen ? 'outline' : 'default'" :disabled="disabled || !instruction.trim()">Neu schreiben lassen</ShadcnButton></div>
    </form>
  </section>
</template>
