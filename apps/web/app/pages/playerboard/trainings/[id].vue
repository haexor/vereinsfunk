<script setup lang="ts">
import { RotateCcw, Trash2 } from '@lucide/vue'
import {
  PlayerboardCategorySchema,
  PlayerboardPhotoConsentSchema,
  PlayerboardPlayerSchema,
  PlayerboardTrainingDetailSchema,
  type PlayerboardCategory,
  type PlayerboardPhotoConsent,
  type PlayerboardPlayer,
  type PlayerboardTrainingDetail,
} from '@vereinsfunk/contracts'
import { localDateKey } from '../../../utils/memberDates'
import { playerboardErrorMessage } from '../../../utils/playerboardErrors'

// Paket 052, PR 3: ein Training -- Kopf (Datum, Titel, Notiz, Entwurf/abgeschlossen), mobile
// Punkteeingabe und Fotos. Die Mannschaft ergibt sich aus dem Training, nicht aus der Auswahl:
// ein Link auf ein Training funktioniert unabhaengig vom gewaehlten Arbeitsbereich.
const route = useRoute()
const api = useApiClient()
const session = await useSession()
const trainingId = computed(() => String(route.params.id))

const detail = ref<PlayerboardTrainingDetail | null>(null)
const players = ref<PlayerboardPlayer[]>([])
const categories = ref<PlayerboardCategory[]>([])
const consents = ref<PlayerboardPhotoConsent[] | null>(null)
const loadError = ref('')
const actionError = ref('')

const teamPath = computed(() => {
  const teamId = detail.value?.training.teamId
  for (const organization of session.value?.scopes ?? []) {
    for (const department of organization.departments) {
      const team = department.teams.find((item) => item.id === teamId)
      if (team) return { organizationId: organization.organizationId, departmentId: department.id, teamId: team.id, teamName: team.name, timezone: organization.organizationTimezone }
    }
  }
  return null
})
// Farben und Daten sollen derselben Mannschaft gehoeren: die Seite stellt oben die des Trainings ein,
// und wer oben wechselt, landet in der Liste der anderen Mannschaft.
const activeScope = await useScope()
const { teamId: activeTeamId } = await usePlayerboardTeam()
watch(() => teamPath.value?.teamId, () => {
  if (!teamPath.value) return
  const { organizationId, departmentId, teamId } = teamPath.value
  activeScope.value = { organizationId, departmentId, teamId }
}, { immediate: true })
watch(activeTeamId, (id) => { if (teamPath.value && id !== teamPath.value.teamId) void navigateTo('/playerboard/trainings') })
const canManage = computed(() => (teamPath.value ? useCan('training.manage', teamPath.value) : false))
const activePlayers = computed(() => players.value.filter((player) => player.active))
const effectiveCategories = computed(() => categories.value.filter((category) => category.effective))
const missingConsent = computed(() => new Set((consents.value ?? []).filter((consent) => !consent.consentRecordId).map((consent) => consent.playerId)))

async function load() {
  loadError.value = ''
  try {
    detail.value = await api.request(`/v1/playerboard/trainings/${trainingId.value}`, {}, PlayerboardTrainingDetailSchema)
    const teamId = detail.value.training.teamId
    const [roster, teamCategories] = await Promise.all([
      api.request(`/v1/playerboard/teams/${teamId}/players`, {}, PlayerboardPlayerSchema.array()),
      api.request('/v1/playerboard/categories', { query: { scope: 'team', scopeId: teamId } }, PlayerboardCategorySchema.array()),
    ])
    players.value = roster
    categories.value = teamCategories
    consents.value = canManage.value
      ? await api.request(`/v1/playerboard/teams/${teamId}/photo-consents`, {}, PlayerboardPhotoConsentSchema.array()).catch(() => null)
      : null
  } catch (error) {
    loadError.value = playerboardErrorMessage(error, 'Das Training konnte nicht geladen werden.')
  }
}
await load()

// --- Kopf bearbeiten ---------------------------------------------------------------------------

const editing = ref(false)
const form = reactive({ trainingDate: '', title: '', note: '' })
const saving = ref(false)
const today = computed(() => localDateKey(new Date(), teamPath.value?.timezone ?? 'Europe/Berlin'))

function startEdit() {
  if (!detail.value) return
  form.trainingDate = detail.value.training.trainingDate
  form.title = detail.value.training.title ?? ''
  form.note = detail.value.training.note ?? ''
  editing.value = true
}

async function patch(body: Record<string, unknown>, fallback: string) {
  saving.value = true
  actionError.value = ''
  try {
    detail.value = await api.request(`/v1/playerboard/trainings/${trainingId.value}`, { method: 'PATCH', body }, PlayerboardTrainingDetailSchema)
    return true
  } catch (error) {
    actionError.value = playerboardErrorMessage(error, fallback)
    return false
  } finally {
    saving.value = false
  }
}

async function saveHead() {
  const saved = await patch({ trainingDate: form.trainingDate, title: form.title.trim() || null, note: form.note.trim() || null }, 'Die Änderungen konnten nicht gespeichert werden.')
  if (saved) editing.value = false
}

const pointEntry = useTemplateRef<{ saveAll: () => Promise<boolean> }>('pointEntry')

async function setStatus(status: 'draft' | 'saved') {
  // Die Mannschaft soll nichts sehen, dem noch Werte fehlen.
  if (status === 'saved') {
    if (!(await pointEntry.value?.saveAll())) {
      actionError.value = 'Noch nicht alle Werte sind gespeichert. Das Training bleibt ein Entwurf.'
      return
    }
  }
  await patch({ status }, status === 'saved' ? 'Das Training konnte nicht abgeschlossen werden.' : 'Das Training konnte nicht geöffnet werden.')
}

async function remove() {
  if (!(await confirmAction({ title: 'Training mit allen Punkten und Fotos löschen?', action: 'Löschen' }))) return
  saving.value = true
  try {
    await api.request(`/v1/playerboard/trainings/${trainingId.value}`, { method: 'DELETE' })
    await navigateTo('/playerboard/trainings')
  } catch (error) {
    actionError.value = playerboardErrorMessage(error, 'Das Training konnte nicht gelöscht werden.')
  } finally {
    saving.value = false
  }
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' })
const formattedDate = computed(() => (detail.value ? dateFormat.format(new Date(`${detail.value.training.trainingDate}T00:00:00Z`)) : ''))
</script>

<template>
  <div>
    <PageHeader :title="formattedDate || 'Training'" back-to="/playerboard/trainings" back-label="Alle Trainings">
      <template v-if="detail">
        <template v-if="detail.training.title">{{ detail.training.title }} · </template>
        {{ detail.training.status === 'draft' ? 'Entwurf, nur Trainer sehen ihn' : 'Freigegeben, die Mannschaft sieht es' }}
      </template>
      <template v-if="detail && canManage && !editing" #actions>
        <ShadcnButton variant="outline" class="min-h-11" @click="startEdit">Bearbeiten</ShadcnButton>
      </template>
    </PageHeader>

    <p v-if="loadError" class="card p-6 text-sm text-destructive">{{ loadError }}</p>
    <template v-else-if="detail">
      <div class="mb-6 space-y-4 empty:hidden">
        <p v-if="detail.training.note && !editing" class="whitespace-pre-line rounded-xl bg-card p-3 text-sm text-ink">{{ detail.training.note }}</p>

        <form v-if="editing" class="card grid gap-3 p-4" @submit.prevent="saveHead">
          <label class="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            Datum
            <input v-model="form.trainingDate" type="date" required :max="today" class="focus-ring h-11 rounded-xl border border-border bg-card px-3 text-sm text-ink" />
          </label>
          <label class="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            Titel
            <input v-model="form.title" maxlength="120" class="focus-ring h-11 rounded-xl border border-border bg-card px-3 text-sm text-ink" />
          </label>
          <label class="grid gap-1.5 text-xs font-semibold text-muted-foreground">
            Notiz
            <textarea v-model="form.note" maxlength="2000" rows="3" class="focus-ring rounded-xl border border-border bg-card p-3 text-sm text-ink" />
          </label>
          <p v-if="actionError" class="text-sm font-semibold text-destructive" role="alert">{{ actionError }}</p>
          <div class="flex flex-wrap gap-2">
            <ShadcnButton type="submit" class="min-h-11" :disabled="saving">Speichern</ShadcnButton>
            <ShadcnButton type="button" variant="outline" class="min-h-11" @click="editing = false">Abbrechen</ShadcnButton>
            <ShadcnButton type="button" v-if="detail.training.status === 'saved'" variant="outline" class="min-h-11" :disabled="saving" @click="setStatus('draft')">
              <RotateCcw :size="15" /> Wieder als Entwurf
            </ShadcnButton>
            <ShadcnButton type="button" variant="ghost" class="ml-auto min-h-11 text-destructive" :disabled="saving" @click="remove">
              <Trash2 :size="15" /> Löschen
            </ShadcnButton>
          </div>
        </form>
      </div>

      <PlayerboardPointEntry
        ref="pointEntry"
        :training-id="detail.training.id"
        :players="activePlayers"
        :categories="effectiveCategories"
        :entries="detail.entries"
        :can-edit="canManage"
        :missing-consent="missingConsent"
      >
        <template #action>
          <p v-if="actionError && !editing" class="text-center text-sm font-semibold text-destructive" role="alert">{{ actionError }}</p>
          <ShadcnButton v-if="detail.training.status === 'draft'" class="min-h-11 w-full" :disabled="saving" @click="setStatus('saved')">
            Für die Mannschaft freigeben
          </ShadcnButton>
        </template>
      </PlayerboardPointEntry>

      <!-- Foto-Reviews muessen auch bereits zugeordnete, inzwischen inaktive Personen erneut
           anbieten koennen; sonst wuerde ein erneutes Speichern ihre Zuordnung entfernen. -->
      <PlayerboardTrainingPhotos :training-id="detail.training.id" :players="players" :consents="consents" :can-manage="canManage" />
    </template>
  </div>
</template>
