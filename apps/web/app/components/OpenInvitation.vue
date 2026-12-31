<script setup lang="ts">
import { PlayerboardInviteResponseSchema, type Invitation } from '@vereinsfunk/contracts'
import type { SessionScope } from '../composables/useSession'
import { ApiRequestError } from '../utils/apiClient'
import { accessErrorMessage, invitationLine } from '../utils/personAccess'

const props = defineProps<{ invitation: Invitation; organization: SessionScope | null; timezone: string; resendBlocked?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

const busy = ref(false)
const errorMessage = ref('')
const notice = ref('')

async function run(fallback: string, action: () => Promise<void>) {
  busy.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    await action()
  } catch (error) {
    errorMessage.value = accessErrorMessage(error instanceof ApiRequestError ? error.code : undefined, fallback)
  } finally {
    busy.value = false
  }
}

const resend = () => run('Die Einladung konnte nicht noch einmal geschickt werden.', async () => {
  const { emailDelivered } = await api.request(`/v1/invitations/${props.invitation.id}/resend`, { method: 'POST' }, PlayerboardInviteResponseSchema)
  if (emailDelivered) notice.value = 'Noch einmal geschickt.'
  else errorMessage.value = 'Die E-Mail ging nicht raus. Bitte versuche es später noch einmal.'
})

async function revoke() {
  if (!(await confirmAction({ title: 'Einladung zurückziehen?', description: 'Der Link in der E-Mail gilt dann nicht mehr.', action: 'Zurückziehen' }))) return
  await run('Die Einladung konnte nicht zurückgezogen werden.', async () => {
    await api.request(`/v1/invitations/${props.invitation.id}/revoke`, { method: 'POST' })
    emit('changed')
  })
}
</script>

<template>
  <li class="py-4">
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-0 flex-1 basis-56">
        <p class="break-words text-sm font-semibold">{{ invitation.email }}</p>
        <p class="mt-0.5 text-xs text-muted-foreground">{{ invitationLine(invitation, organization, timezone) }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <ShadcnButton v-if="!resendBlocked" type="button" variant="outline" class="min-h-11" :disabled="busy" @click="resend">Noch einmal senden</ShadcnButton>
        <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="revoke">Zurückziehen</ShadcnButton>
      </div>
    </div>
    <p v-if="errorMessage" role="alert" class="mt-2 text-sm text-destructive">{{ errorMessage }}</p>
    <p role="status" class="text-sm text-success" :class="notice ? 'mt-2' : ''">{{ notice }}</p>
  </li>
</template>
