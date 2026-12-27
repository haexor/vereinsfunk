<script setup lang="ts">
import { BRAND_RULES, isRuleLocked, toggleRule } from '../utils/brandPage'

// Was Gruppen darunter an der Marke aendern duerfen.
const props = defineProps<{
  title: string
  name: string
  allowed: boolean
  // Nur der Verein legt fest, was trotzdem gleich bleibt.
  lockedFields: readonly string[] | null
}>()
const emit = defineEmits<{ 'update:allowed': [value: boolean]; 'update:lockedFields': [value: string[]] }>()
</script>

<template>
  <section class="card p-6" aria-labelledby="group-rules-heading">
    <div class="flex items-center gap-4">
      <div class="min-w-0 flex-1">
        <h2 id="group-rules-heading" class="font-display text-lg font-bold">{{ title }}</h2>
        <p class="mt-0.5 text-sm text-muted-foreground">Sonst sehen alle aus wie {{ name }}.</p>
      </div>
      <ShadcnSwitch
        :model-value="allowed"
        aria-labelledby="group-rules-heading"
        @update:model-value="emit('update:allowed', $event)"
      />
    </div>
    <div v-if="allowed && props.lockedFields" role="group" aria-labelledby="locks-heading" class="mt-4 border-t border-border pt-4">
      <p id="locks-heading" class="text-sm font-bold">Das bleibt trotzdem überall gleich</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="rule in BRAND_RULES"
          :key="rule.key"
          type="button"
          class="focus-ring min-h-11 rounded-full border px-5 text-sm font-semibold"
          :class="isRuleLocked(props.lockedFields, rule.key) ? 'border-primary bg-primary/10 text-ink' : 'border-border bg-card'"
          :aria-pressed="isRuleLocked(props.lockedFields, rule.key)"
          @click="emit('update:lockedFields', toggleRule(props.lockedFields, rule.key))"
        >
          {{ rule.label }}
        </button>
      </div>
    </div>
  </section>
</template>
