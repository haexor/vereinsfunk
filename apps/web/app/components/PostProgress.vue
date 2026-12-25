<script setup lang="ts">
import { POST_STEPS } from '../utils/postPage'

// step: aktuelle Station; gleich der Anzahl, wenn alle geschafft sind.
defineProps<{ step: number }>()
</script>

<template>
  <ol class="grid grid-cols-4 gap-2" aria-label="Stand des Beitrags">
    <li
      v-for="(label, index) in POST_STEPS"
      :key="label"
      :aria-current="index === step ? 'step' : undefined"
      class="border-t-4 pt-2 text-xs sm:text-sm"
      :class="index < step ? 'border-primary text-ink' : index === step ? 'border-primary font-bold text-ink' : 'border-border text-muted-foreground'"
    >
      {{ index === POST_STEPS.length - 1 && step === POST_STEPS.length ? 'Erschienen' : label }}<span v-if="index < step" class="sr-only"> erledigt</span>
    </li>
  </ol>
</template>
