<script setup lang="ts">
// Plan 047, PR 0: hebt die fruehere Grenze aus Plan 045 ("hoechstens ein Foto, kein Karussell")
// auf der UI-Ebene auf, ohne PhotoAttachment.vue selbst anzufassen -- Upload/Personen-Pruefung
// bleiben pro Foto exakt dieselbe, bereits funktionierende Einheit, hier nur mehrfach
// nebeneinander gestellt. Die Reihenfolge der Slots wird zur Reihenfolge in mediaAssetIds und
// spaeter zur position der post_media-Zeilen (routes/textWorkshop.ts).
const props = withDefaults(defineProps<{ organizationId: string; departmentId: string | null; teamId?: string | null; max?: number; initialMediaAssetIds?: string[] }>(), { max: 10 })
const mediaAssetIds = defineModel<string[]>('mediaAssetIds', { required: true })

// Deckelt jeden Aufrufwert auf die Contract-Obergrenze (CreateCompositionSessionSchema.mediaAssetIds,
// max(10)) -- ein hoeherer max-Wert liesse hier mehr Slots entstehen, als die API je annehmen wuerde.
const effectiveMax = computed(() => Math.min(props.max, 10))

interface Slot { id: number; isStarted: boolean; value: string | null; initialMediaAssetId: string | null }
let nextSlotId = 1
// initialMediaAssetIds wird nur beim Erzeugen der Komponente ausgewertet (Wiederverwendung eines
// Fotos aus der Medienuebersicht per Query-Parameter in PostComposer.vue) -- kein reaktiver Watcher,
// derselbe Zeitpunkt wie die Query-Parameter-Auswertung dort. value startet trotzdem bei null:
// PhotoAttachment.vue setzt es erst nach erfolgreicher Hydration auf die Asset-ID. Waere es hier
// schon vorbelegt, wäre diese spätere Zuweisung ein No-Op (identischer Wert) und der deep watch
// unten würde nie feuern -- das wiederverwendete Foto käme nie in mediaAssetIds an.
const slots = ref<Slot[]>(
  props.initialMediaAssetIds?.length
    ? props.initialMediaAssetIds.slice(0, effectiveMax.value).map((assetId) => ({ id: nextSlotId++, isStarted: false, value: null, initialMediaAssetId: assetId }))
    : [{ id: 0, isStarted: false, value: null, initialMediaAssetId: null }],
)

watch(slots, () => {
  mediaAssetIds.value = slots.value.map((slot) => slot.value).filter((value): value is string => value !== null)
}, { deep: true })

// Ein von aussen gesetztes leeres Array (z.B. Ebenenwechsel in PostComposer.vue) waehrend intern noch
// Fotos angehaengt sind, ist ein externer Reset -- dieselbe Reaktion wie PhotoAttachment.vue selbst
// auf ein von aussen gesetztes null zeigt (siehe dessen eigener watch(mediaAssetId, ...)). Der
// Zusatz-Check verhindert eine Schleife: wenn die eigene Herleitung oben mediaAssetIds bereits
// selbst auf [] gesetzt hat, sind alle Slot-Werte zu diesem Zeitpunkt schon null.
watch(mediaAssetIds, (ids) => {
  if (ids.length === 0 && slots.value.some((slot) => slot.value !== null)) {
    slots.value = [{ id: nextSlotId++, isStarted: false, value: null, initialMediaAssetId: null }]
  }
})

function addSlot() {
  if (slots.value.length >= effectiveMax.value) return
  slots.value = [...slots.value, { id: nextSlotId++, isStarted: false, value: null, initialMediaAssetId: null }]
}
// Ein vorhandenes Bild tritt an die Stelle eines leeren Platzes, laufende Uploads bleiben unberuehrt.
const showsPicker = ref(false)
const usedSlots = computed(() => slots.value.filter((slot) => slot.isStarted || slot.initialMediaAssetId))
function pickExisting(assetId: string) {
  slots.value = [...usedSlots.value, { id: nextSlotId++, isStarted: false, value: null, initialMediaAssetId: assetId }]
  showsPicker.value = false
}
function removeSlot(id: number) {
  const remaining = slots.value.filter((slot) => slot.id !== id)
  // Immer mindestens ein (leerer) Slot sichtbar -- sonst verschwindet die Foto-Anhang-Steuerung
  // komplett aus der Seite, sobald der letzte Slot entfernt wird.
  slots.value = remaining.length > 0 ? remaining : [{ id: nextSlotId++, isStarted: false, value: null, initialMediaAssetId: null }]
}
</script>

<template>
  <div class="space-y-3">
    <div v-for="(slot, index) in slots" :key="slot.id" class="rounded-xl border border-border p-3">
      <div v-if="slots.length > 1" class="mb-1 flex items-center justify-between">
        <span class="text-xs font-semibold text-muted-foreground">Foto {{ index + 1 }}</span>
        <button type="button" class="text-xs text-destructive underline" @click="removeSlot(slot.id)">Foto entfernen</button>
      </div>
      <PhotoAttachment v-model="slot.value" :organization-id="organizationId" :department-id="departmentId" :team-id="teamId" :initial-media-asset-id="slot.initialMediaAssetId" @started="slot.isStarted = $event" />
    </div>
    <div class="flex flex-wrap gap-2">
      <ShadcnButton v-if="usedSlots.length === slots.length && slots.length < effectiveMax" class="min-h-11" variant="outline" @click="addSlot">Weiteres Foto</ShadcnButton>
      <ShadcnButton v-if="usedSlots.length < effectiveMax" class="min-h-11" variant="outline" :aria-expanded="showsPicker" @click="showsPicker = !showsPicker">Vorhandenes Bild wählen</ShadcnButton>
    </div>
    <ReviewedImagePicker v-if="showsPicker" :organization-id="organizationId" :department-id="departmentId" :team-id="teamId" :used-ids="mediaAssetIds" @pick="pickExisting" />
  </div>
</template>
