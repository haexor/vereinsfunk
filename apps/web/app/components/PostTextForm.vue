<script setup lang="ts">
import { MAX_CHARACTERS_CEILING } from '@vereinsfunk/contracts'

const props = defineProps<{
  title: string
  caption: string
  needsNewApproval: boolean
  disabled: boolean
}>()
const emit = defineEmits<{ save: [{ title: string; caption: string }]; cancel: [] }>()

const INSTAGRAM_LIMIT = 2_200
const title = ref(props.title)
const caption = ref(props.caption)
const count = computed(() => caption.value.trim().length)
</script>

<template>
  <form @submit.prevent="emit('save', { title: title.trim(), caption: caption.trim() })">
    <UiInput v-model="title" label="Titel" maxlength="200" />
    <p class="mt-1 text-xs text-muted-foreground">Der Titel hilft beim Wiederfinden und erscheint nicht im Beitrag.</p>
    <UiTextarea v-model="caption" label="Text" class="mt-4 [&_textarea]:min-h-48" :maxlength="MAX_CHARACTERS_CEILING" />
    <p class="mt-1 text-xs text-muted-foreground">{{ count.toLocaleString('de-DE') }} Zeichen</p>
    <p v-if="count > INSTAGRAM_LIMIT" class="mt-1 text-sm text-warning">Auf Instagram gehen höchstens {{ INSTAGRAM_LIMIT.toLocaleString('de-DE') }} Zeichen.</p>
    <p v-if="needsNewApproval" class="mt-3 text-sm">Danach braucht der Beitrag eine neue Freigabe.</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="disabled || !count">Text speichern</ShadcnButton>
      <ShadcnButton type="button" class="min-h-11" variant="ghost" :disabled="disabled" @click="emit('cancel')">Abbrechen</ShadcnButton>
    </div>
  </form>
</template>
