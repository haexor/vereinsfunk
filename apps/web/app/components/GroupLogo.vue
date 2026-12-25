<script setup lang="ts">
import { initialsOf } from '../utils/initials'

const props = defineProps<{
  name: string
  // undefined: laedt noch, '': kein Logo.
  logoUrl: string | undefined
}>()

const initials = computed(() => initialsOf(props.name))
// Laesst sich das Bild nicht darstellen, faellt die Kachel auf die Initialen zurueck.
const brokenLogoUrl = ref('')
</script>

<template>
  <img
    v-if="logoUrl && logoUrl !== brokenLogoUrl"
    :src="logoUrl"
    :alt="`${name} Logo`"
    class="h-10 w-10 shrink-0 rounded-xl border border-black/5 bg-white p-1.5 shadow-sm"
    @error="brokenLogoUrl = logoUrl"
  />
  <span
    v-else-if="logoUrl === undefined"
    class="h-10 w-10 shrink-0 rounded-xl border border-black/5 bg-white shadow-sm"
  />
  <span
    v-else
    class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-accent font-display text-sm font-extrabold text-on-brand-accent"
    >{{ initials }}</span
  >
</template>
