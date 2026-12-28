<script setup lang="ts">
import { CameraOff, Copy, Save } from '@lucide/vue'
import {
  PlayerboardPhotoConsentSchema,
  PlayerboardPlayerSchema,
  ScopePlayerboardSettingsSchema,
  type PlayerboardOverridableField,
  type PlayerboardPlayer,
  type PlayerboardSettingsValues,
  type PlayerboardStatsVisibility,
  type ScopePlayerboardSettings,
} from '@vereinsfunk/contracts'
import { playerboardErrorMessage } from '../../utils/playerboardErrors'
import { inheritedSetting, levelSentence, publicPageSentence, restrictionState, settingSentence, settingsPatch } from '../../utils/playerboardSettings'

// Paket 052, PR 3: PlayerBoard-Einstellungen je Ebene. Saisonbeginn und Sichtbarkeit gibt eine
// Ebene vor; darunter laesst sich nur abweichen, wenn sie das freigibt (eine Ebene weit).
// Erlaubnisse (Mannschaftskategorien, oeffentliche Seite) lassen sich nach unten nur verschaerfen.
// Jede Zeile sagt in einem Satz, was gilt und woher es kommt.
const api = useApiClient()
const { levels, organizationId } = await usePlayerboardTeam()

// Plan 063, Paket 4: die Seite gilt fuer das, was oben gewaehlt ist.
const level = computed(() => levels.value.at(-1) ?? null)

const entries = ref<ScopePlayerboardSettings[]>([])
const loading = ref(false)
const errorMessage = ref('')
const saveError = ref('')
const notice = ref('')

// Spaete Antworten frueherer Laeufe (Vereinswechsel waehrend des Ladens) verfallen.
const { reload: load, ready } = useScopedLoad(() => organizationId.value, async (requestedOrganizationId, isLatest) => {
  errorMessage.value = ''
  if (!requestedOrganizationId) return
  loading.value = true
  try {
    const loaded = await api.request(`/v1/organizations/${requestedOrganizationId}/playerboard/settings`, {}, ScopePlayerboardSettingsSchema.array())
    if (isLatest()) entries.value = loaded
  } catch (error) {
    if (isLatest()) errorMessage.value = playerboardErrorMessage(error, 'Die Einstellungen konnten nicht geladen werden.')
  } finally {
    if (isLatest()) loading.value = false
  }
})
await ready

const entry = computed(() => (level.value ? entries.value.find((item) => item.scope === level.value!.scope && item.scopeId === level.value!.scopeId) ?? null : null))
const draft = ref<PlayerboardSettingsValues | null>(null)
watch(entry, (value) => { draft.value = value ? structuredClone(toRaw(value.own)) : null }, { immediate: true })
const patch = computed(() => (entry.value && draft.value ? settingsPatch(entry.value.own, draft.value) : {}))
const dirty = computed(() => Object.keys(patch.value).length > 0)
const canEdit = computed(() => entry.value?.canEdit === true)
const scope = computed(() => entry.value?.scope ?? 'organization')
const levelBelow = computed(() => (scope.value === 'organization' ? 'Abteilungen' : 'Mannschaften'))
watch(() => level.value?.scopeId, () => { notice.value = ''; saveError.value = ''; showPublic.value = false })
const showPublic = ref(false)

// --- Speichern ---------------------------------------------------------------------------------

const saving = ref(false)
async function save() {
  if (!entry.value || !dirty.value) return
  saving.value = true
  saveError.value = ''
  notice.value = ''
  try {
    await api.request('/v1/playerboard/settings', {
      method: 'PUT', body: { scope: entry.value.scope, scopeId: entry.value.scopeId, patch: patch.value },
    }, ScopePlayerboardSettingsSchema)
    // Eine Aenderung wirkt auf die Ebenen darunter -- deshalb alles neu laden.
    await load()
    notice.value = 'Gespeichert.'
  } catch (error) {
    saveError.value = playerboardErrorMessage(error, 'Die Einstellungen konnten nicht gespeichert werden.')
  } finally {
    saving.value = false
  }
}
usePageSaveFab({ label: 'Einstellungen speichern', save, saving, disabled: computed(() => !dirty.value), visible: computed(() => canEdit.value && dirty.value), icon: Save })

// --- Felder ------------------------------------------------------------------------------------

const visibilityLabels: Record<PlayerboardStatsVisibility, string> = {
  team: 'Nur die eigene Mannschaft',
  department: 'Die ganze Abteilung',
  organization: 'Der ganze Verein',
}
const seasonFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const formatSeason = (value: string) => seasonFormat.format(new Date(`${value}T00:00:00Z`))

/** Die beiden ersetzbaren Felder mit ihrem Satz; der folgt schon der noch nicht gespeicherten Wahl. */
const replaceable = computed(() => {
  const current = entry.value
  const values = draft.value
  if (!current || !values) return []
  const season = inheritedSetting(entries.value, current, 'seasonStart')
  const visibility = inheritedSetting(entries.value, current, 'statsVisibility')
  return [
    {
      field: 'seasonStart' as const, release: 'season_start' as const, label: 'Saisonbeginn', locked: season.locked, isOwn: values.seasonStart !== null,
      help: 'Ab hier zählt die Rangliste „Saison“.',
      releaseLabel: `${levelBelow.value} dürfen den Saisonbeginn anders festlegen`,
      sentence: settingSentence({
        own: values.seasonStart && formatSeason(values.seasonStart),
        inherited: { ...season, value: season.value && formatSeason(season.value) },
        fallback: 'Nicht festgelegt',
      }),
    },
    {
      field: 'statsVisibility' as const, release: 'stats_visibility' as const, label: 'Wer sieht Punkte und Rangliste?', locked: visibility.locked, isOwn: values.statsVisibility !== null,
      help: 'Trainingsnotizen und Fotos bleiben immer in der Mannschaft.',
      releaseLabel: `${levelBelow.value} dürfen die Sichtbarkeit anders festlegen`,
      sentence: settingSentence({
        own: values.statsVisibility && visibilityLabels[values.statsVisibility],
        inherited: { ...visibility, value: visibility.value && visibilityLabels[visibility.value] },
        fallback: `Standard: ${visibilityLabels.team}`,
      }),
    },
  ]
})

/** Ein halb getipptes Datum meldet ''; entfernt wird der Wert nur ueber „Zuruecksetzen“. */
function setSeason(value: string) {
  if (value && draft.value) draft.value.seasonStart = value
}
function setOwnSeason(enabled: boolean) {
  if (!draft.value) return
  draft.value.seasonStart = enabled ? (entry.value?.effective.seasonStart ?? `${new Date().getFullYear()}-08-01`) : null
}
function setOwnVisibility(enabled: boolean) {
  if (!draft.value) return
  draft.value.statsVisibility = enabled ? (entry.value?.effective.statsVisibility ?? 'team') : null
}
function setOwn(field: 'seasonStart' | 'statsVisibility', enabled: boolean) {
  if (field === 'seasonStart') setOwnSeason(enabled)
  else setOwnVisibility(enabled)
}
function toggleRelease(field: PlayerboardOverridableField, enabled: boolean) {
  if (!draft.value) return
  const current = draft.value.overridableFields.filter((item) => item !== field)
  draft.value.overridableFields = enabled ? [...current, field] : current
}
function setRestriction(field: 'teamCategoriesAllowed' | 'publicSharingAllowed', restricted: boolean) {
  if (!draft.value) return
  // Nur verschaerfen: false (hier verboten) oder null (erbt die Erlaubnis von oben).
  draft.value[field] = restricted ? false : null
}

const restrictionFields = [
  { field: 'teamCategoriesAllowed' as const, label: 'Eigene Kategorien der Mannschaften' },
  { field: 'publicSharingAllowed' as const, label: 'Öffentliche Mannschaftsseiten' },
]
/** Wer eine Erlaubnis oben ausgeschaltet hat: der Verein, sonst die Abteilung. */
function forbiddenBy(field: 'teamCategoriesAllowed' | 'publicSharingAllowed'): string {
  const club = entries.value.find((item) => item.scope === 'organization')
  return club?.own[field] === false ? 'Vom Verein nicht erlaubt' : 'Von der Abteilung nicht erlaubt'
}

// --- Oeffentliche Mannschaftsseite -------------------------------------------------------------

const publicUrl = computed(() => (entry.value?.publicPath && import.meta.client ? `${window.location.origin}${entry.value.publicPath}` : ''))
const copied = ref(false)
async function copyLink() {
  if (!publicUrl.value) return
  await navigator.clipboard.writeText(publicUrl.value)
  copied.value = true
  setTimeout(() => { copied.value = false }, 2000)
}

// Spieler ohne gueltige Einwilligung fuer oeffentliche Fotos (nur Mannschaftsebene, nur Trainer).
const playersWithoutConsent = ref<PlayerboardPlayer[] | null>(null)
// Nach einem Mannschaftswechsel darf die spaetere Antwort der vorigen Mannschaft deren Spieler
// nicht unter der neuen anzeigen.
const { ready: consentsReady } = useScopedLoad(() => level.value && `${level.value.scope}:${level.value.scopeId}`, async (_levelKey, isLatest) => {
  playersWithoutConsent.value = null
  const current = level.value
  if (current?.scope !== 'team' || !useCan('training.manage', current.permissionScope)) return
  try {
    const [roster, consents] = await Promise.all([
      api.request(`/v1/playerboard/teams/${current.scopeId}/players`, {}, PlayerboardPlayerSchema.array()),
      api.request(`/v1/playerboard/teams/${current.scopeId}/photo-consents`, {}, PlayerboardPhotoConsentSchema.array()),
    ])
    if (!isLatest()) return
    const missing = new Set(consents.filter((consent) => !consent.consentRecordId).map((consent) => consent.playerId))
    playersWithoutConsent.value = roster.filter((player) => player.active && missing.has(player.id))
  } catch {
    if (isLatest()) playersWithoutConsent.value = null
  }
})
await consentsReady

const inputClass = 'focus-ring h-11 min-w-0 rounded-xl border border-input bg-card px-3 text-sm text-ink disabled:bg-muted disabled:text-muted-foreground'
const buttonClass = 'focus-ring min-h-11 shrink-0 rounded-xl border border-input bg-card px-4 text-sm font-semibold text-ink'
const checkClass = 'flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink'
</script>

<template>
  <div>
    <PageHeader title="Einstellungen">
      <template v-if="level">{{ levelSentence(level.scope, level.name) }}</template>
    </PageHeader>

    <p v-if="loading && entries.length === 0" class="text-sm text-muted-foreground">Wird geladen …</p>
    <p v-else-if="errorMessage" class="text-sm text-warning" role="alert">{{ errorMessage }}</p>
    <p v-else-if="!entry || !draft" class="card p-6 text-sm text-muted-foreground">Für diese Ebene liegen keine Einstellungen vor.</p>
    <template v-else>
      <p v-if="!canEdit" class="mb-4 text-sm text-muted-foreground">Du kannst die Einstellungen hier ansehen, aber nicht ändern.</p>
      <p v-if="saveError" class="mb-4 text-sm font-semibold text-warning" role="alert">{{ saveError }}</p>
      <p v-if="notice && !dirty" class="mb-4 text-sm font-semibold text-success" role="status">{{ notice }}</p>

      <ul class="card divide-y divide-border">
        <li v-for="row in replaceable" :key="row.field" class="px-5 py-4">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div class="min-w-0 flex-1 basis-56">
              <p class="text-sm font-bold text-ink">{{ row.label }}</p>
              <p class="text-sm text-ink">{{ row.sentence }}</p>
              <p class="text-xs text-muted-foreground">{{ row.help }}</p>
            </div>
            <span v-if="row.locked" class="text-sm text-muted-foreground">fest</span>
            <template v-else-if="canEdit">
              <template v-if="row.isOwn">
                <input
                  v-if="row.field === 'seasonStart'" :value="draft.seasonStart ?? ''" type="date" aria-label="Saisonbeginn" :class="inputClass"
                  @input="setSeason(($event.target as HTMLInputElement).value)"
                />
                <select v-else v-model="draft.statsVisibility" aria-label="Sichtbarkeit" :class="inputClass">
                  <option v-for="(label, value) in visibilityLabels" :key="value" :value="value">{{ label }}</option>
                </select>
                <button type="button" :class="buttonClass" @click="setOwn(row.field, false)">Zurücksetzen</button>
              </template>
              <button v-else type="button" :class="buttonClass" @click="setOwn(row.field, true)">{{ scope === 'organization' ? 'Festlegen' : 'Anders festlegen' }}</button>
            </template>
          </div>
          <label v-if="scope !== 'team'" :class="checkClass">
            <input type="checkbox" class="h-5 w-5 shrink-0 accent-primary" :checked="draft.overridableFields.includes(row.release)" :disabled="!canEdit" @change="toggleRelease(row.release, ($event.target as HTMLInputElement).checked)" />
            {{ row.releaseLabel }}
          </label>
        </li>

        <template v-if="scope !== 'team'">
          <li v-for="item in restrictionFields" :key="item.field" class="flex items-center gap-4 px-5 py-4">
            <div class="min-w-0 flex-1">
              <p :id="`permission-${item.field}`" class="text-sm font-bold text-ink">{{ item.label }}</p>
              <p class="text-sm text-ink">
                {{ restrictionState(entry, item.field) === 'locked' ? forbiddenBy(item.field) : draft[item.field] === false ? 'Nicht erlaubt' : 'Erlaubt' }}
              </p>
            </div>
            <span v-if="restrictionState(entry, item.field) === 'locked'" class="text-sm text-muted-foreground">fest</span>
            <ShadcnSwitch
              v-else-if="canEdit" :model-value="draft[item.field] !== false" :aria-labelledby="`permission-${item.field}`"
              @update:model-value="setRestriction(item.field, !$event)"
            />
          </li>
        </template>

        <li v-else class="px-5 py-4">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div class="min-w-0 flex-1 basis-56">
              <p class="text-sm font-bold text-ink">Öffentliche Mannschaftsseite</p>
              <p class="text-sm text-ink">{{ entry.effective.publicSharingAllowed ? publicPageSentence(entry.own) : forbiddenBy('publicSharingAllowed') }}</p>
            </div>
            <span v-if="!entry.effective.publicSharingAllowed" class="text-sm text-muted-foreground">fest</span>
            <button v-else type="button" :class="buttonClass" :aria-expanded="showPublic" @click="showPublic = !showPublic">
              {{ showPublic ? 'Schließen' : canEdit ? 'Einrichten' : 'Ansehen' }}
            </button>
          </div>

          <div v-if="showPublic && entry.effective.publicSharingAllowed" class="mt-3 border-t border-border pt-3">
          <div class="mt-3 flex flex-wrap gap-x-6">
            <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" class="h-5 w-5 accent-primary" :checked="draft.publicPointsEnabled === true" :disabled="!canEdit" @change="draft.publicPointsEnabled = ($event.target as HTMLInputElement).checked" />
              Rangliste zeigen
            </label>
            <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" class="h-5 w-5 accent-primary" :checked="draft.publicTrainingsEnabled === true" :disabled="!canEdit" @change="draft.publicTrainingsEnabled = ($event.target as HTMLInputElement).checked" />
              Trainings zeigen
            </label>
            <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" class="h-5 w-5 accent-primary" :checked="draft.publicPhotosEnabled === true" :disabled="!canEdit" @change="draft.publicPhotosEnabled = ($event.target as HTMLInputElement).checked" />
              Geprüfte Trainingsfotos zeigen
            </label>
            <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input type="checkbox" class="h-5 w-5 accent-primary" :checked="draft.publicVeoStatsEnabled === true" :disabled="!canEdit" @change="draft.publicVeoStatsEnabled = ($event.target as HTMLInputElement).checked" />
              Spiele und Veo-Werte zeigen
            </label>
          </div>
          <label class="mt-3 grid max-w-md gap-1.5 text-xs font-semibold text-muted-foreground">
            Spielernamen auf der öffentlichen Seite
            <select v-model="draft.publicPlayerNameFormat" :disabled="!canEdit" :class="inputClass">
              <option value="initials">Initialen (M. K.)</option>
              <option value="first_name_last_initial">Vorname und Nachname abgekürzt (Max K.)</option>
              <option value="full_name">Vollständiger Name (Max König)</option>
            </select>
          </label>
          <div class="mt-3 grid max-w-md gap-1.5 text-xs font-semibold text-muted-foreground">
            Adresse der Seite
            <span class="font-normal text-muted-foreground">Verein und Abteilung stehen fest, das letzte Segment folgt dem Mannschaftsnamen. Nach einer Umbenennung der Mannschaft gilt die neue Adresse, der alte Link zeigt nichts mehr an.</span>
          </div>
          <div v-if="publicUrl" class="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3">
            <code class="min-w-0 flex-1 break-all text-xs text-ink">{{ publicUrl }}</code>
            <button type="button" class="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-input bg-card px-3 text-xs font-semibold text-ink" @click="copyLink">
              <Copy :size="14" /> {{ copied ? 'Kopiert' : 'Link kopieren' }}
            </button>
          </div>
        <div v-if="playersWithoutConsent" class="mt-5 border-t border-border pt-4">
          <h3 class="flex items-center gap-2 text-sm font-semibold text-ink"><CameraOff :size="15" class="text-warning" /> Ohne Einwilligung für öffentliche Fotos</h3>
          <p v-if="playersWithoutConsent.length === 0" class="mt-1 text-xs text-muted-foreground">Für alle aktiven Spieler liegt eine gültige Einwilligung vor.</p>
          <template v-else>
            <p class="mt-1 text-xs text-muted-foreground">Fotos, auf denen sie erkennbar sind, bleiben intern. Einwilligungen holst du unter <NuxtLink to="/mitglieder?filter=einwilligung" class="font-semibold text-forest underline">Mitglieder</NuxtLink> ein.</p>
            <ul class="mt-2 flex flex-wrap gap-2">
              <li v-for="player in playersWithoutConsent" :key="player.id" class="rounded-full bg-warning/10 px-3 py-1 text-xs font-semibold text-warning">
                <PersonLink :person-id="player.directoryPersonId">{{ playerLabel(player) }}</PersonLink>
              </li>
            </ul>
          </template>
        </div>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>
