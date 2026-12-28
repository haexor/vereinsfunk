<script setup lang="ts">
import { CameraOff, Check, CloudOff, LoaderCircle, Minus, Plus, RotateCw } from '@lucide/vue'
import { PlayerboardPointEntrySchema, type PlayerboardCategory, type PlayerboardPlayer, type PlayerboardPointEntry } from '@vereinsfunk/contracts'
import { playerboardErrorMessage } from '../utils/playerboardErrors'
import { createPointSaveQueue, parsePointInput, pointKey, stepPoint, type PointKey, type PointSaveState } from '../utils/playerboardPoints'

// Paket 052, PR 3: Punkteeingabe am Platzrand (Plan: >= 44 px Touchziele, 360 px Breite). Plan 063: oben eine
// Kategorie waehlen, darunter je Spieler eine Zeile mit -/Wert/+. Aenderungen sammeln sich kurz und gehen gemeinsam an PUT .../points (alles oder nichts); scheitert das
// Speichern, bleiben sie offen und lassen sich erneut senden.
const props = defineProps<{
  trainingId: string
  players: readonly PlayerboardPlayer[]
  categories: readonly PlayerboardCategory[]
  entries: readonly PlayerboardPointEntry[]
  canEdit: boolean
  // Kaderspieler ohne gueltige Einwilligung fuer oeffentliche Fotos (Hinweis am Namen).
  missingConsent?: ReadonlySet<string>
}>()

const api = useApiClient()
// Die gewaehlte Kategorie; faellt sie weg, gilt die erste.
const chosenId = ref('')
const category = computed(() => props.categories.find((item) => item.id === chosenId.value) ?? props.categories[0] ?? null)
const inputError = ref('')
const values = reactive<Record<PointKey, number | null>>({})
const drafts = reactive<Record<PointKey, string>>({})
const invalid = reactive<Record<PointKey, boolean>>({})
const saveState = ref<PointSaveState>('idle')
const saveError = ref('')

watch(
  () => props.entries,
  (entries) => {
    for (const entry of entries) {
      const key = pointKey(entry.playerId, entry.categoryId)
      if (!(key in values)) values[key] = entry.value
    }
  },
  { immediate: true },
)

const queue = createPointSaveQueue({
  read: (key) => values[key] ?? null,
  save: async (changes) => {
    const entries = changes.map(({ key, value }) => {
      const [playerId, categoryId] = key.split(':') as [string, string]
      return { playerId, categoryId, value }
    })
    await api.request(`/v1/playerboard/trainings/${props.trainingId}/points`, { method: 'PUT', body: { entries } }, PlayerboardPointEntrySchema.array())
  },
  onState: (state, error) => {
    saveState.value = state
    saveError.value = state === 'error' ? playerboardErrorMessage(error, 'Die Werte konnten nicht gespeichert werden. Prüfe die Verbindung.') : ''
  },
})

const hasInvalid = computed(() => Object.values(invalid).some(Boolean))
const INVALID_HINT = 'Korrigiere zuerst den markierten Wert.'

// Ein ungueltiger Wert ist nirgends gespeichert; seine Kategorie bleibt deshalb sichtbar.
function choose(id: string) {
  if (hasInvalid.value) {
    inputError.value = INVALID_HINT
    return
  }
  chosenId.value = id
}
watch(hasInvalid, (value) => { if (!value) inputError.value = '' })

/** Sendet alles Offene; false, wenn ein Wert ungueltig oder nicht gespeichert ist. */
async function saveAll(): Promise<boolean> {
  if (hasInvalid.value) {
    inputError.value = INVALID_HINT
    return false
  }
  await queue.flush()
  return !queue.hasUnsaved()
}
defineExpose({ saveAll })

function valueOf(playerId: string, categoryId: string): number | null {
  return values[pointKey(playerId, categoryId)] ?? null
}

function setValue(key: PointKey, value: number | null) {
  values[key] = value
  delete drafts[key]
  invalid[key] = false
  queue.change(key)
}

function step(player: PlayerboardPlayer, category: PlayerboardCategory, delta: number) {
  const key = pointKey(player.id, category.id)
  setValue(key, stepPoint(values[key] ?? null, delta, category.valueMin, category.valueMax))
}

function onInput(player: PlayerboardPlayer, category: PlayerboardCategory, raw: string) {
  const key = pointKey(player.id, category.id)
  drafts[key] = raw
  const parsed = parsePointInput(raw, category.valueMin, category.valueMax)
  if (!parsed.ok) {
    invalid[key] = true
    return
  }
  if (parsed.value === (values[key] ?? null)) {
    invalid[key] = false
    return
  }
  setValue(key, parsed.value)
}

function displayValue(player: PlayerboardPlayer, category: PlayerboardCategory): string {
  const key = pointKey(player.id, category.id)
  if (key in drafts) return drafts[key]!
  const value = values[key]
  return value === null || value === undefined ? '' : String(value)
}

function jersey(player: PlayerboardPlayer): string {
  return player.jerseyNumber === null ? '–' : String(player.jerseyNumber)
}

// Beim Verlassen der Seite noch offene Werte senden; scheitert das, nachfragen statt still zu verwerfen.
onBeforeRouteLeave(async () => {
  if (!queue.hasUnsaved()) return true
  await queue.flush()
  if (!queue.hasUnsaved()) return true
  return confirmAction({
    title: 'Seite trotzdem verlassen?',
    description: 'Nicht alle Werte sind gespeichert. Ungespeicherte Werte gehen verloren.',
    action: 'Seite verlassen',
  })
})
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (!queue.hasUnsaved()) return
  event.preventDefault()
  void queue.flush()
}
onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  void queue.flush().finally(() => queue.dispose())
})
</script>

<template>
  <section aria-label="Punkte">
    <p v-if="!category" class="card p-5 text-sm text-muted-foreground">
      Für diese Mannschaft gilt noch keine Kategorie.
      <template v-if="canEdit"> Lege unter „Einstellungen“ eine an, zum Beispiel „Einsatz“ oder „Technik“.</template>
    </p>
    <p v-else-if="players.length === 0" class="card p-5 text-sm text-muted-foreground">Im Kader steht noch kein aktiver Spieler.</p>

    <template v-else>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Kategorie">
        <button
          v-for="item in categories"
          :key="item.id"
          type="button"
          role="radio"
          :aria-checked="category.id === item.id"
          class="focus-ring min-h-11 rounded-xl border px-4 text-sm font-semibold text-ink"
          :class="category.id === item.id ? 'border-primary bg-primary/10' : 'border-border bg-card'"
          @click="choose(item.id)"
        >
          {{ item.name }}
        </button>
      </div>
      <p v-if="canEdit" class="mt-2 text-xs text-muted-foreground">Werte von {{ category.valueMin }} bis {{ category.valueMax }}</p>
      <p v-if="inputError" class="mt-1 text-sm font-semibold text-destructive" role="alert">{{ inputError }}</p>

      <ul class="card mt-3 divide-y divide-border">
        <li v-for="player in players" :key="player.id" class="flex items-center gap-2 px-3 py-2" :data-testid="`points-${player.id}`">
          <span class="grid h-8 min-w-8 shrink-0 place-items-center rounded-full bg-muted px-1 text-xs font-bold text-ink">{{ jersey(player) }}</span>
          <span class="min-w-0 flex-1 truncate text-sm font-semibold text-ink"><PersonLink :person-id="player.directoryPersonId">{{ player.firstName }} {{ player.lastName }}</PersonLink></span>
          <span v-if="missingConsent?.has(player.id)" class="shrink-0 text-warning" title="Keine Einwilligung für öffentliche Fotos">
            <CameraOff :size="16" aria-hidden="true" /><span class="sr-only">Keine Einwilligung für öffentliche Fotos</span>
          </span>
          <template v-if="canEdit">
            <button
              type="button"
              class="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-ink active:bg-muted disabled:opacity-40"
              :disabled="valueOf(player.id, category.id) === category.valueMin"
              :aria-label="`${player.firstName} ${player.lastName}, ${category.name} verringern`"
              @click="step(player, category, -1)"
            >
              <Minus :size="18" />
            </button>
            <input
              :value="displayValue(player, category)"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              placeholder="–"
              :aria-label="`${player.firstName} ${player.lastName}, ${category.name}`"
              :aria-invalid="invalid[pointKey(player.id, category.id)] === true"
              class="focus-ring h-11 w-12 shrink-0 rounded-xl border bg-transparent text-center text-xl font-bold text-ink"
              :class="invalid[pointKey(player.id, category.id)] ? 'border-destructive' : 'border-transparent'"
              @input="onInput(player, category, ($event.target as HTMLInputElement).value)"
            />
            <button
              type="button"
              class="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-ink active:bg-muted disabled:opacity-40"
              :disabled="valueOf(player.id, category.id) === category.valueMax"
              :aria-label="`${player.firstName} ${player.lastName}, ${category.name} erhöhen`"
              @click="step(player, category, 1)"
            >
              <Plus :size="18" />
            </button>
          </template>
          <span v-else class="w-12 text-right text-xl font-bold text-ink">{{ valueOf(player.id, category.id) ?? '–' }}</span>
        </li>
      </ul>
    </template>

    <!-- Am Handy sitzt die Leiste ueber dem Hauptmenue. -->
    <div v-if="canEdit" class="sticky bottom-[var(--menu-height,0px)] z-10 -mx-1 mt-3 space-y-2 bg-oat/95 px-1 py-3 backdrop-blur lg:bottom-0">
      <p class="flex min-h-5 items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground" role="status" aria-live="polite">
        <template v-if="saveState === 'saving'"><LoaderCircle :size="14" class="animate-spin" />Wird gespeichert …</template>
        <template v-else-if="saveState === 'pending'">Änderungen werden gleich gespeichert</template>
        <template v-else-if="saveState === 'saved'"><Check :size="14" class="text-success" />Alles gespeichert</template>
        <template v-else-if="saveState === 'error'">
          <CloudOff :size="14" class="text-destructive" /><span class="text-destructive">{{ saveError }}</span>
          <ShadcnButton variant="outline" class="min-h-11" @click="queue.flush()"><RotateCw :size="14" /> Erneut senden</ShadcnButton>
        </template>
      </p>
      <slot name="action" />
    </div>
  </section>
</template>
