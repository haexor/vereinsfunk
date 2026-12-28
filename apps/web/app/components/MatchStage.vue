<script setup lang="ts">
import type { PhotorealMode, PhotorealScene, PhotorealState, Viewer } from '@matchspace/viewer'
import { Maximize, Minimize, Pause, Play } from '@lucide/vue'
import { abortingWith } from '../utils/matchspaceAccess'
import { playerLabels } from '../utils/matchspaceText'

// specs/007: eine Szene eines Spiels in 3D. Die Buehne zeichnet der Viewer von Matchspace; hier stehen
// nur die Leiste und die Meldungen. Je Szene neu einsetzen (:key), der Viewer laedt nur beim Aufbau.
const props = defineProps<{ base: string; fetch: typeof fetch }>()

const MODES: { value: PhotorealMode; label: string }[] = [
  { value: 'broadcast', label: 'Aufnahme' },
  { value: 'free', label: 'Frei' },
  { value: 'follow', label: 'Verfolgen' },
  { value: 'fp', label: 'Spielersicht' },
]
const SPEEDS = [{ value: '0.25', label: '¼' }, { value: '0.5', label: '½' }, { value: '1', label: 'normal' }]

const host = useTemplateRef<HTMLElement>('host')
const viewer = shallowRef<Viewer | null>(null)
const scene = shallowRef<PhotorealScene | null>(null)
const loadedFigures = ref(0)
const frame = ref(0)
const waiting = ref(false)
const failed = ref<'webgl' | 'load' | null>(null)
const state = reactive<PhotorealState>({ playing: false, mode: 'broadcast', selected: -1, speed: 1 })
const labels = ref(false)
const trail = ref(true)
const surroundings = ref(true)
const leaving = new AbortController()

onMounted(async () => {
  if (!document.createElement('canvas').getContext('webgl2')) {
    failed.value = 'webgl'
    return
  }
  try {
    const { openPhotorealScene } = await import('@matchspace/viewer')
    const opened = await openPhotorealScene(host.value!, { base: props.base, fetch: abortingWith(leaving.signal, props.fetch) },
      { playing: false, labels: labels.value, trail: trail.value, surroundings: surroundings.value, signal: leaving.signal },
      {
        onScene: (value) => { scene.value = value },
        onFigure: (count) => { loadedFigures.value = count },
        onFrame: (value) => { frame.value = value },
        onChange: (next) => Object.assign(state, next),
        onWaiting: (value) => { waiting.value = value },
      })
    if (leaving.signal.aborted) return opened.dispose()
    viewer.value = opened
  } catch (cause) {
    if (leaving.signal.aborted) return
    console.error('the scene could not be loaded', cause)
    failed.value = 'load'
  }
})
onBeforeUnmount(() => {
  leaving.abort()
  viewer.value?.dispose()
})
watch(labels, (on) => viewer.value?.view.setLabels(on))
watch(trail, (on) => viewer.value?.view.setTrail(on))
watch(surroundings, (on) => viewer.value?.view.setSurroundings(on))

const modes = computed(() => MODES.filter((item) => item.value !== 'broadcast' || viewer.value?.hasCameraPath))
const players = computed(() => playerLabels(scene.value?.players.map(({ name }) => name) ?? []))
const missing = computed(() => playerLabels(scene.value?.missing.map(({ name }) => name) ?? []))
const fps = computed(() => scene.value?.fps ?? 1)
const seconds = (value: number) => `${(value / fps.value).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`

function selectPlayer(value: unknown) {
  const view = viewer.value?.view
  if (!view) return
  const index = Number(value)
  view.select(index)
  if (index >= 0 && state.mode !== 'fp') view.setMode('follow')
}

// Gross wird die Ansicht in der Seite selbst: so bleiben die Menues sichtbar, die an <body> haengen, und
// es geht auch ohne Vollbild-API (iPhone). Wo es sie gibt, verschwinden zusaetzlich die Browserleisten.
const full = ref(false)

function toggleFullscreen() {
  full.value = !full.value
  if (full.value) void document.documentElement.requestFullscreen?.().catch(() => {})
  else if (document.fullscreenElement) void document.exitFullscreen()
}

const onFullscreenChange = () => { if (!document.fullscreenElement) full.value = false }
// In der Einfangphase, also bevor ein offenes Menue sich schliesst: dessen Escape gehoert ihm.
const onKeydown = (event: KeyboardEvent) => { if (event.key === 'Escape' && full.value && !document.querySelector('[role="listbox"]')) toggleFullscreen() }
onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('keydown', onKeydown, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('keydown', onKeydown, true)
  if (full.value) toggleFullscreen()
})
</script>

<template>
  <div class="flex flex-col gap-3" :class="full && 'fixed inset-0 z-50 overflow-y-auto bg-oat p-3'">
    <div class="relative min-h-0 overflow-hidden rounded-2xl bg-ink" :class="full ? 'min-h-[50dvh] flex-1' : 'aspect-[4/3] sm:aspect-video sm:max-h-[60dvh] sm:w-full'">
      <div ref="host" class="absolute inset-0 touch-none [&_canvas]:block" />
      <p v-if="failed" role="alert" class="absolute inset-x-4 top-4 rounded-xl bg-card p-4 text-sm text-destructive">
        {{ failed === 'webgl' ? 'Dieser Browser kann die 3D-Ansicht nicht zeigen. Versuche es mit einem aktuellen Browser oder einem anderen Gerät.' : 'Die Szene konnte nicht geladen werden. Lade die Seite neu.' }}
      </p>
      <p v-else-if="!viewer" role="status" class="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white">
        {{ scene ? `${loadedFigures} von ${scene.players.length} Figuren` : 'Wird geladen …' }}
      </p>
      <p v-else-if="waiting" role="status" class="absolute left-3 top-3 rounded-lg bg-card px-3 py-1 text-xs">Lädt nach …</p>
    </div>

    <p v-if="missing.length" class="text-sm text-warning">Nicht alle Spieler sind zu sehen. Es fehlen: {{ missing.join(', ') }}</p>

    <template v-if="viewer && scene">
      <div class="flex items-center gap-3">
        <ShadcnButton size="icon" :aria-label="state.playing ? 'Anhalten' : 'Abspielen'" @click="viewer.view.togglePlay()">
          <component :is="state.playing ? Pause : Play" :size="18" />
        </ShadcnButton>
        <ShadcnSlider
          class="min-w-0 flex-1" aria-label="Zeit" :min="0" :max="scene.frames - 1" :step="1" :model-value="[frame]"
          @update:model-value="(value: number[] | undefined) => value && viewer?.view.setTime(value[0]!)"
        />
        <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{ seconds(frame) }} von {{ seconds(scene.frames - 1) }}</span>
        <ShadcnButton size="icon" variant="outline" :aria-label="full ? 'Verkleinern' : 'Vollbild'" @click="toggleFullscreen"><component :is="full ? Minimize : Maximize" :size="18" /></ShadcnButton>
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select :model-value="state.mode" @update:model-value="(value) => viewer?.view.setMode(value as PhotorealMode)">
          <SelectTrigger class="w-40" aria-label="Kamera"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="item in modes" :key="item.value" :value="item.value">{{ item.label }}</SelectItem>
          </SelectContent>
        </Select>
        <ShadcnButton variant="outline" @click="viewer.view.topView()">Oben</ShadcnButton>
        <Select :model-value="String(state.selected)" @update:model-value="selectPlayer">
          <SelectTrigger class="w-48" aria-label="Spieler"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="-1">Kein Spieler</SelectItem>
            <SelectItem v-for="(name, index) in players" :key="index" :value="String(index)">{{ name }}</SelectItem>
          </SelectContent>
        </Select>
        <Select :model-value="String(state.speed)" @update:model-value="(value) => viewer?.view.setSpeed(Number(value))">
          <SelectTrigger class="w-32" aria-label="Tempo"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="item in SPEEDS" :key="item.value" :value="item.value">{{ item.label }}</SelectItem>
          </SelectContent>
        </Select>
        <label class="flex min-h-11 items-center gap-2 text-sm"><ShadcnSwitch v-model="labels" /> Nummern</label>
        <label class="flex min-h-11 items-center gap-2 text-sm"><ShadcnSwitch v-model="trail" /> Ballspur</label>
        <label class="flex min-h-11 items-center gap-2 text-sm"><ShadcnSwitch v-model="surroundings" /> Umgebung</label>
      </div>
    </template>
  </div>
</template>
