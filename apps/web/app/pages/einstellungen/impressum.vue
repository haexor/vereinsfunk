<script setup lang="ts">
import { MemberSchema, OrganizationProfileSchema, type Member, type OrganizationProfile } from '@vereinsfunk/contracts'
import { useClubAdmin } from '../../composables/useClubAdmin'
import { ApiRequestError } from '../../utils/apiClient'
import { imprintBody, imprintDraft, type ImprintDraft } from '../../utils/imprint'

// Plan 062, PR 5: was im oeffentlichen Impressum des Vereins steht, und ob es jemand sieht.
const { api, organizationId, canManage, clubId } = await useClubAdmin()
const session = await useSession()

const profile = ref<OrganizationProfile | null>(null)
const draft = ref<ImprintDraft | null>(null)
const members = ref<Member[]>([])
const loading = ref(true)
const loadError = ref('')
const errorMessage = ref('')
const message = ref('')
const { ready } = useScopedLoad(() => clubId.value, async (id, isLatest) => {
  profile.value = null
  draft.value = null
  errorMessage.value = ''
  message.value = ''
  loadError.value = ''
  if (!id) { loading.value = false; return }
  loading.value = true
  try {
    const [loaded, loadedMembers] = await Promise.all([
      api.request(`/v1/organizations/${id}/profile`, {}, OrganizationProfileSchema),
      api.request(`/v1/organizations/${id}/members`, {}, MemberSchema.array()),
    ])
    if (!isLatest()) return
    profile.value = loaded
    draft.value = imprintDraft(loaded)
    members.value = loadedMembers
  } catch {
    if (isLatest()) loadError.value = 'Die Angaben konnten nicht geladen werden.'
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const saving = ref(false)
async function patch(body: Record<string, unknown>, done: string) {
  const id = organizationId.value
  if (!id) return
  saving.value = true
  errorMessage.value = ''
  message.value = ''
  try {
    const updated = await api.request(`/v1/organizations/${id}/profile`, { method: 'PATCH', body }, OrganizationProfileSchema)
    // Nach einem Vereinswechsel gehoert die Antwort nicht mehr auf diese Seite.
    if (organizationId.value !== id) return
    profile.value = updated
    message.value = done
  } catch (error) {
    if (organizationId.value !== id) return
    errorMessage.value = error instanceof ApiRequestError && error.code === 'invalid_responsible_person'
      ? 'Die gewählte Person ist kein aktives Mitglied dieses Vereins.'
      : 'Die Angaben konnten nicht gespeichert werden.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader title="Einstellungen">Was im öffentlichen Impressum eures Vereins steht.</PageHeader>

    <ClubAdminGate :can-manage="canManage" :loading="loading" :error="loadError">
      <div v-if="profile && draft" class="grid max-w-3xl gap-5">
        <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
        <p v-if="message" role="status" class="text-sm text-success">{{ message }}</p>
        <section class="card flex items-center gap-4 p-6">
          <div class="min-w-0 flex-1">
            <h2 id="imprint-public" class="font-display text-lg font-bold">Impressum öffentlich zeigen</h2>
            <p class="mt-1 text-sm text-muted-foreground">
              <template v-if="profile.imprintPublished">Jeder mit dem Link kann es sehen: <NuxtLink :to="`/impressum/${profile.organizationId}`" target="_blank" class="focus-ring font-semibold underline">Impressum ansehen</NuxtLink></template>
              <template v-else>Im Moment sieht es niemand.</template>
            </p>
          </div>
          <ShadcnSwitch :model-value="profile.imprintPublished" :disabled="saving" aria-labelledby="imprint-public" @update:model-value="patch({ imprintPublished: $event }, $event ? 'Das Impressum ist jetzt öffentlich.' : 'Das Impressum ist nicht mehr öffentlich.')" />
        </section>
        <LegalOrganizationProfileForm v-model:draft="draft" :members="members" :current-user-id="session?.userId ?? null" :saving="saving" @save="patch(imprintBody(draft), 'Gespeichert.')" />
      </div>
    </ClubAdminGate>
  </div>
</template>
