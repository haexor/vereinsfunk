<script setup lang="ts">
import { canRecordCard } from '@vereinsfunk/card-renderer'
import { Clapperboard, Image as ImageIcon } from '@lucide/vue'
import { cardFileName } from '../utils/cardContent'
import { drawCardPng, drawCardVideo, type CardLook } from '../utils/cardStage'

// Eine Karte als Bild oder Video laden. Beides entsteht auf dem Geraet.
const props = defineProps<{ look: CardLook; disabled?: boolean }>()

const working = ref<'png' | 'mp4' | null>(null)
const progress = ref(0)
const errorMessage = ref('')

function download(blob: Blob, extension: 'png' | 'mp4') {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = cardFileName(props.look.type, props.look.content.name, extension)
  link.click()
  // Safari liest die Datei erst nach dem Klick.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

async function create(extension: 'png' | 'mp4') {
  if (working.value) return
  working.value = extension
  progress.value = 0
  errorMessage.value = ''
  try {
    if (extension === 'mp4' && !(await canRecordCard())) {
      errorMessage.value = 'Dieser Browser kann kein Video erstellen. Lade stattdessen das Bild.'
      return
    }
    download(extension === 'png' ? await drawCardPng(props.look) : await drawCardVideo(props.look, (share) => { progress.value = share }), extension)
  } catch (error) {
    console.error('Karte konnte nicht erstellt werden', error)
    errorMessage.value = 'Die Datei konnte nicht erstellt werden. Lade die Seite neu und versuche es noch einmal.'
  } finally {
    working.value = null
  }
}
</script>

<template>
  <div>
    <div class="flex flex-wrap justify-center gap-2">
      <ShadcnButton type="button" variant="outline" class="min-h-11" :disabled="disabled || working !== null" @click="create('png')">
        <ImageIcon :size="16" /> {{ working === 'png' ? 'Bild entsteht …' : 'Bild laden' }}
      </ShadcnButton>
      <ShadcnButton type="button" variant="outline" class="min-h-11 tabular-nums" :disabled="disabled || working !== null" @click="create('mp4')">
        <Clapperboard :size="16" /> {{ working === 'mp4' ? `Video ${Math.round(progress * 100)} %` : 'Video laden' }}
      </ShadcnButton>
    </div>
    <p v-if="errorMessage" role="alert" class="mt-2 text-center text-sm text-destructive">{{ errorMessage }}</p>
  </div>
</template>
