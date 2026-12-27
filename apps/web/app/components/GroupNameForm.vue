<script setup lang="ts">
// Name einer Abteilung oder Mannschaft: anlegen und umbenennen.
const props = defineProps<{ label: string; action: string; initial?: string; busy: boolean; error: string }>()
const emit = defineEmits<{ save: [name: string]; cancel: [] }>()

const name = ref(props.initial ?? '')
</script>

<template>
  <form class="max-w-xl" @submit.prevent="emit('save', name.trim())">
    <fieldset :disabled="busy" class="[&_[data-slot=input-group]]:h-11">
      <UiInput v-model="name" :label="label" required maxlength="120" autocomplete="off" />
    </fieldset>
    <p v-if="error" role="alert" class="mt-3 text-sm text-destructive">{{ error }}</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="busy || !name.trim()">{{ busy ? 'Wird gespeichert …' : action }}</ShadcnButton>
      <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="emit('cancel')">Abbrechen</ShadcnButton>
    </div>
  </form>
</template>
