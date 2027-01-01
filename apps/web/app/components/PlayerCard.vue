<script setup lang="ts">
import { CARD_ASPECT } from '@vereinsfunk/card-renderer'
import { addCardView, type CardLook } from '../utils/cardStage'
import { cardTypeLabels } from '../utils/cardContent'

// Eine gezeichnete Sammelkarte; fuellt die Breite. detail: Schaerfe von Schrift und Foto, 1 fuer eine grosse Karte.
// movable: Ziehen verschiebt das Foto, gemeldet in den Einheiten der Karte (1000 breit). Mit Finger oder Stift erst mit
// touchMovable, sonst liesse sich die Seite ueber der Karte nicht scrollen.
const props = withDefaults(defineProps<{ look: CardLook; detail?: number; movable?: boolean; touchMovable?: boolean }>(), { detail: 1 })
const emit = defineEmits<{ move: [x: number, y: number] }>()

// Um die Karte (1200 von 1488 Punkten) liegt der Lichtschein.
const UNITS_ACROSS = (1000 * 1488) / 1200
const MAX_PIXELS = 992

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const errorMessage = ref('')
const drawnOnce = ref(false)
const label = computed(() => {
  const { type, content } = props.look
  return [`${cardTypeLabels[type]}: ${content.name}`, content.position, content.rating && `Gesamtwert ${content.rating.value}`, content.occasionLine, content.roleTitle].filter(Boolean).join(', ')
})

let stage: ReturnType<typeof addCardView> | null = null
// Der Finger, der das Foto zieht; ein zweiter zaehlt nicht.
let drag: { pointerId: number; x: number; y: number } | null = null

function showError(error: unknown) {
  console.error('Karte konnte nicht gezeichnet werden', error)
  errorMessage.value = error instanceof Error && error.message === 'webgl2_unavailable'
    ? 'Dieser Browser kann die Karten nicht zeichnen. Versuche es mit einem aktuellen Browser oder einem anderen Gerät.'
    : 'Die Karte konnte nicht gezeichnet werden. Lade die Seite neu.'
}

async function show() {
  try {
    await stage?.show(props.look)
    errorMessage.value = ''
    drawnOnce.value = true
  } catch (error) {
    showError(error)
  }
}

onMounted(() => {
  const element = canvas.value!
  stage = addCardView(element, props.detail, showError)
  const { view } = stage
  const resize = new ResizeObserver(() => {
    const width = Math.min(MAX_PIXELS, Math.round(element.clientWidth * Math.min(devicePixelRatio, 2)))
    const height = Math.round(width / CARD_ASPECT)
    if (width === element.width && height === element.height) return
    element.width = width
    element.height = height
    view.isStale = true
  })
  resize.observe(element)
  let isWanted = false
  const visible = new IntersectionObserver(([entry]) => {
    view.visible = entry!.isIntersecting
    // Erst zeichnen, wenn die Karte zu sehen ist; danach folgt sie jeder Aenderung.
    if (!view.visible || isWanted) return
    isWanted = true
    void show()
  }, { rootMargin: '200px' })
  visible.observe(element)
  const stopWatching = watch(() => props.look, () => { if (isWanted) void show() })
  onBeforeUnmount(() => {
    stopWatching()
    resize.disconnect()
    visible.disconnect()
    stage?.remove()
    stage = null
  })
})

const units = () => UNITS_ACROSS / (canvas.value?.clientWidth || 1)

function onPointerDown(event: PointerEvent) {
  if (!props.movable || drag) return
  if (event.pointerType !== 'mouse' && !props.touchMovable) return
  canvas.value?.setPointerCapture(event.pointerId)
  drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
}
function onPointerMove(event: PointerEvent) {
  if (!stage) return
  if (drag) {
    if (event.pointerId !== drag.pointerId) return
    // Beim Ziehen liegt die Karte flach, sonst liefe das Foto dem Finger davon.
    stage.view.pointer = [0, 0]
    emit('move', (event.clientX - drag.x) * units(), (event.clientY - drag.y) * units())
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    return
  }
  const box = canvas.value!.parentElement!.getBoundingClientRect()
  stage.view.pointer = [((event.clientX - box.left) / box.width) * 2 - 1, ((event.clientY - box.top) / box.height) * 2 - 1]
}
function onPointerEnd(event: PointerEvent) {
  if (drag && event.pointerId !== drag.pointerId) return
  drag = null
  if (stage) stage.view.pointer = null
}
</script>

<template>
  <div class="relative w-full [perspective:900px]" :style="{ aspectRatio: CARD_ASPECT }">
    <canvas
      ref="canvas" role="img" :aria-label="label" class="block h-full w-full" :class="[touchMovable ? 'touch-none' : 'touch-pan-y', movable && 'cursor-grab active:cursor-grabbing']"
      @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerEnd" @pointercancel="onPointerEnd" @pointerleave="onPointerEnd"
    />
    <p v-if="errorMessage" role="alert" class="absolute inset-0 grid place-items-center p-3 text-center text-xs text-destructive">{{ errorMessage }}</p>
    <div v-else-if="!drawnOnce" class="absolute inset-[9%] animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" aria-hidden="true" />
  </div>
</template>
