<script setup lang="ts">
import type { PolicyFlag } from '@vereinsfunk/contracts'
import { groupErrorMessage, hasModule, lockedBy, type ClubGroup } from '../utils/clubStructure'

// Eine Gruppe kann eine Regel nur ausschalten. Ist sie weiter oben aus, waere ein Schalter hier wirkungslos:
// Dann steht da, wer sie ausgeschaltet hat.
const props = defineProps<{ group: ClubGroup; groups: readonly ClubGroup[] }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()
const { entries } = await useScopeModules()

const rules = computed(() => {
  const { setting } = props.group
  if (!setting) return []
  const below = { organization: ' Gilt für alle Abteilungen und Mannschaften.', department: ' Gilt auch für ihre Mannschaften.', team: '' }[props.group.scope]
  return [
    { flag: 'invite_allowed' as const, field: 'inviteAllowed' as const, label: 'Zugang vergeben', help: `Ist das aus, kann hier niemand Personen einladen oder ihnen neue Aufgaben geben.${below}` },
    ...(hasModule(entries.value, props.group, 'social_media')
      ? [{ flag: 'posts_visible_org_wide' as const, field: 'postsVisibleOrgWide' as const, label: 'Beiträge im ganzen Verein sichtbar', help: `Ist das aus, sieht geplante und veröffentlichte Beiträge nur die eigene Gruppe.${below}` }]
      : []),
  ].map((rule) => ({ ...rule, state: setting[rule.field], lock: lockedBy(props.group, props.groups, rule.field) }))
})

const busy = ref(false)
const errorMessage = ref('')
async function change(flag: PolicyFlag, isOn: boolean) {
  busy.value = true
  errorMessage.value = ''
  try {
    // null: keine eigene Regel, es gilt die Ebene darueber.
    await api.request('/v1/policy-settings', { method: 'PUT', body: { scope: props.group.scope, scopeId: props.group.id, flag, value: isOn ? null : false } })
    emit('changed')
  } catch (error) {
    errorMessage.value = groupErrorMessage(error, 'Die Regel konnte nicht geändert werden.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="rules.length" class="card p-6" aria-labelledby="rules-heading">
    <h2 id="rules-heading" class="font-display text-lg font-bold">Regeln</h2>
    <p v-if="errorMessage" role="alert" class="mt-2 text-sm text-destructive">{{ errorMessage }}</p>
    <ul class="mt-2 divide-y divide-border">
      <li v-for="rule in rules" :key="rule.flag" class="flex items-center gap-4 py-4 last:pb-0">
        <div class="min-w-0 flex-1">
          <p :id="`rule-${rule.flag}`" class="text-sm font-semibold">{{ rule.label }}</p>
          <p :id="`rule-${rule.flag}-help`" class="mt-0.5 text-sm text-muted-foreground">{{ rule.lock ? `Ausgeschaltet von ${rule.lock}.` : rule.help }}</p>
        </div>
        <ShadcnSwitch
          v-if="rule.state.canEdit && !rule.lock"
          :model-value="rule.state.effective"
          :disabled="busy"
          :aria-labelledby="`rule-${rule.flag}`"
          :aria-describedby="`rule-${rule.flag}-help`"
          @update:model-value="change(rule.flag, $event)"
        />
        <span v-else class="shrink-0 text-sm font-semibold">{{ rule.state.effective ? 'An' : 'Aus' }}</span>
      </li>
    </ul>
  </section>
</template>
