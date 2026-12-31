<script setup lang="ts">
import { AccountDeletionBlockersSchema, type AccountDeletionBlocker } from '@vereinsfunk/contracts'
import { deletionBlockerLinks, deletionBlockerText } from '../utils/accountDeletion'
import { ApiRequestError } from '../utils/apiClient'
import { forgetDeviceTraces } from '../utils/deviceTraces'

// specs/011: Was entfernt wird, entscheidet die Datenbank (delete_account).
const api = useApiClient()

// null, solange nicht feststeht, ob etwas im Weg steht.
const blockers = ref<AccountDeletionBlocker[] | null>(null)
const busy = ref(false)
const errorMessage = ref('')
// Die Angaben sind schon weg, nur der Zugang fehlt noch: dann ohne neue Rueckfrage weiter.
const isIncomplete = ref(false)

async function loadBlockers() {
  errorMessage.value = ''
  try {
    blockers.value = (await api.request('/v1/me/account-deletion', {}, AccountDeletionBlockersSchema)).blockers
  } catch {
    blockers.value = null
    errorMessage.value = 'Es ließ sich nicht prüfen, ob du dein Konto löschen kannst.'
  }
}
onMounted(loadBlockers)

async function remove() {
  if (!isIncomplete.value && !(await confirmAction({
    title: 'Dein Konto endgültig löschen?',
    description: 'Du verlierst sofort den Zugang zu allen Vereinen und wirst auf allen Geräten abgemeldet. Das lässt sich nicht rückgängig machen.',
    action: 'Konto löschen',
  }))) return
  busy.value = true
  errorMessage.value = ''
  try {
    await api.request('/v1/me/account', { method: 'DELETE' })
    await signOut('/konto-loeschen?geloescht=1')
  } catch (error) {
    const code = error instanceof ApiRequestError ? error.code : undefined
    if (code === 'account_deletion_blocked') return await loadBlockers()
    if (code === 'account_deletion_incomplete') {
      isIncomplete.value = true
      // Vielleicht kommt niemand mehr zurueck: Entwuerfe verschwinden schon jetzt vom Geraet.
      forgetDeviceTraces({ keepSession: true })
    }
    if (code === 'rate_limited') errorMessage.value = 'Das waren zu viele Versuche. Warte zehn Minuten und versuche es noch einmal.'
    else if (isIncomplete.value) errorMessage.value = 'Deine Angaben sind gelöscht, dein Zugang noch nicht. Versuche es noch einmal, sonst entfernen wir ihn in den nächsten Minuten.'
    else errorMessage.value = 'Dein Konto konnte nicht gelöscht werden. Versuche es noch einmal.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="account-deletion-heading">
    <h2 id="account-deletion-heading" class="font-display text-lg font-bold">Konto löschen</h2>
    <p class="mt-1 text-sm text-muted-foreground">Gelöscht werden dein Zugang, dein Anzeigename, deine Gespräche mit dem Assistenten und Texte, aus denen noch kein Beitrag wurde. Nutzt ihr das Konto zu mehreren, verlieren alle den Zugang.</p>
    <p class="mt-2 text-sm text-muted-foreground">Beim Verein bleiben deine Beiträge und das, was er unter „Mitglieder“ über dich eingetragen hat.</p>

    <template v-if="blockers?.length">
      <p class="mt-4 text-sm font-semibold">Das ist vorher zu tun:</p>
      <ul class="mt-1 divide-y divide-border">
        <li v-for="blocker in blockers" :key="`${blocker.reason}-${blocker.organizationId}`" class="py-3 text-sm">
          <p>{{ deletionBlockerText(blocker) }}</p>
          <NuxtLink :to="deletionBlockerLinks[blocker.reason].to" class="focus-ring inline-flex min-h-11 items-center font-semibold underline">{{ deletionBlockerLinks[blocker.reason].label }}</NuxtLink>
        </li>
      </ul>
    </template>

    <p v-if="errorMessage" role="alert" class="mt-4 text-sm text-destructive">{{ errorMessage }}</p>
    <ShadcnButton v-if="blockers === null && errorMessage" type="button" variant="outline" class="mt-4 min-h-11" @click="loadBlockers">Erneut prüfen</ShadcnButton>
    <ShadcnButton v-else-if="blockers && !blockers.length" type="button" variant="destructive" class="mt-4 min-h-11" :disabled="busy" @click="remove">{{ isIncomplete ? 'Erneut versuchen' : 'Konto löschen' }}</ShadcnButton>
  </section>
</template>
