<script setup lang="ts" generic="T extends string">
// Suche und Filter ueber einer Liste; ohne searchLabel nur Filter. Slot: Zusatz, der nur zur laufenden Suche gehoert.
defineProps<{ searchLabel?: string; options: readonly { value: T; label: string; count?: number | undefined }[] }>()
const query = defineModel<string>('query', { default: '' })
const filter = defineModel<T>('filter', { required: true })
</script>

<template>
  <div :class="searchLabel ? 'mb-4' : ''">
    <div class="flex flex-wrap items-center gap-2">
      <input v-if="searchLabel" v-model="query" type="search" maxlength="80" :aria-label="searchLabel" :placeholder="searchLabel" class="focus-ring min-h-11 min-w-0 flex-[1_1_15rem] rounded-xl border border-input bg-card px-4 text-sm" />
      <div class="flex flex-wrap gap-2" role="group" aria-label="Filter">
        <button
          v-for="option in options"
          :key="option.value"
          type="button"
          class="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold sm:px-4 sm:text-sm"
          :class="filter === option.value ? 'border-primary bg-primary text-white' : 'border-input bg-card text-ink'"
          :aria-pressed="filter === option.value"
          @click="filter = option.value"
        >
          {{ option.label }}<span v-if="option.count !== undefined" class="tabular-nums">{{ option.count }}</span>
        </button>
      </div>
    </div>
    <div v-if="query.trim() && $slots.default" class="mt-3"><slot /></div>
  </div>
</template>
