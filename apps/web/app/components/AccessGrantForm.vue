<script setup lang="ts">
import { MemberRoleEntrySchema, PlayerboardInviteResponseSchema, type PersonAccess } from '@vereinsfunk/contracts'
import { roleDescriptions, roleLabels } from '../composables/roleLabels'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from '../utils/apiClient'
import { accessErrorMessage, placeLabel, startPlace } from '../utils/personAccess'

// Ohne Konto geht eine Einladung raus; mit Konto kommt die Aufgabe sofort dazu.
const props = defineProps<{
  grantable: PersonAccess['grantable']
  organizationId: string
  organization: SessionScope | null
  accountId: string | null
  personId: string | null
  ownGroupId: string | null
  email: string | null
}>()
const emit = defineEmits<{ done: [message: string, problem: string]; cancel: [] }>()
const api = useApiClient()

const email = ref(props.email ?? '')
const placeId = ref(startPlace(props.grantable, props.ownGroupId))
const place = computed(() => props.grantable.find((entry) => entry.scopeId === placeId.value))
const role = ref('')
watch(place, (chosen) => { if (!chosen?.roles.some((item) => item === role.value)) role.value = chosen?.roles.length === 1 ? chosen.roles[0]! : '' }, { immediate: true })
const busy = ref(false)
const errorMessage = ref('')

const departmentIdOf = (teamId: string) => props.organization?.departments.find((department) => department.teams.some((team) => team.id === teamId))?.id

// Die Adresse hat in dieser Gruppe schon ein Konto, etwa das der Eltern fuer das zweite Kind.
async function connectExisting() {
  if (!(await confirmAction({
    title: 'Vorhandenes Konto verbinden?',
    description: 'Zu dieser Adresse gibt es in dieser Gruppe schon ein Konto. Auch Geschwister können sich eins teilen.',
    action: 'Verbinden',
    isHarmless: true,
  }))) return
  try {
    await api.request(`/v1/people/${props.personId}/account`, { method: 'POST', body: { email: email.value.trim() } })
    emit('done', 'Das Konto ist verbunden.', '')
  } catch (error) {
    errorMessage.value = accessErrorMessage(error instanceof ApiRequestError ? error.code : undefined, 'Das Konto konnte nicht verbunden werden.')
  }
}

async function submit() {
  const chosen = place.value
  if (!chosen) return
  if (!role.value) { errorMessage.value = 'Bitte wähle eine Aufgabe.'; return }
  busy.value = true
  errorMessage.value = ''
  try {
    if (props.accountId) {
      await api.request('/v1/memberships', { method: 'POST', body: { scope: chosen.scope, scopeId: chosen.scopeId, userId: props.accountId, role: role.value } }, MemberRoleEntrySchema)
      emit('done', 'Die Aufgabe gilt ab sofort.', '')
      return
    }
    const { emailDelivered } = await api.request('/v1/invitations', {
      method: 'POST',
      body: {
        organizationId: props.organizationId, directoryPersonId: props.personId, email: email.value.trim(), role: role.value,
        ...(chosen.scope === 'department' ? { departmentId: chosen.scopeId } : {}),
        ...(chosen.scope === 'team' ? { departmentId: departmentIdOf(chosen.scopeId), teamId: chosen.scopeId } : {}),
      },
    }, PlayerboardInviteResponseSchema)
    // Die Einladung ist auch dann gespeichert, wenn der Versand scheitert.
    if (emailDelivered) emit('done', 'Die Einladung ist raus.', '')
    else emit('done', '', 'Die Einladung ist gespeichert, aber die E-Mail ging nicht raus. Bitte sende sie noch einmal.')
  } catch (error) {
    const code = error instanceof ApiRequestError ? error.code : undefined
    if (code === 'already_a_member' && props.personId && !props.accountId) await connectExisting()
    else errorMessage.value = accessErrorMessage(code, props.accountId ? 'Die Aufgabe konnte nicht vergeben werden.' : 'Die Einladung konnte nicht geschickt werden.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form @submit.prevent="submit">
    <fieldset :disabled="busy" class="grid gap-5">
      <label v-if="!accountId" class="block max-w-sm"><span class="mb-1 block text-sm font-semibold">E-Mail</span>
        <input v-model="email" type="email" required maxlength="254" autocomplete="off" class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" />
      </label>
      <label v-if="grantable.length > 1" class="block max-w-sm"><span class="mb-1 block text-sm font-semibold">Wo?</span>
        <Select v-model="placeId">
          <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="entry in grantable" :key="entry.scopeId" :value="entry.scopeId">{{ placeLabel(organization, entry.scope, entry.scopeId) }}</SelectItem></SelectContent>
        </Select>
      </label>
      <div v-if="place" role="radiogroup" aria-labelledby="grant-role">
        <p id="grant-role" class="mb-2 text-sm font-semibold">Welche Aufgabe?</p>
        <div class="grid gap-2">
          <label v-for="item in place.roles" :key="item" class="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3" :class="role === item ? 'border-primary bg-primary/10' : 'border-input bg-card'">
            <input v-model="role" type="radio" name="grant-role" :value="item" class="focus-ring mt-0.5 h-4 w-4 shrink-0 accent-primary" />
            <span><span class="block text-sm font-semibold">{{ roleLabels[item] }}</span><span class="mt-0.5 block text-sm text-muted-foreground">{{ roleDescriptions[item] }}</span></span>
          </label>
        </div>
      </div>
    </fieldset>
    <p v-if="errorMessage" role="alert" class="mt-4 text-sm text-destructive">{{ errorMessage }}</p>
    <div class="mt-5 flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="busy">{{ accountId ? (busy ? 'Wird gespeichert …' : 'Aufgabe geben') : busy ? 'Wird geschickt …' : 'Einladung senden' }}</ShadcnButton>
      <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="emit('cancel')">Abbrechen</ShadcnButton>
    </div>
  </form>
</template>
