<script setup lang="ts">
import type { PostDetail, SocialPlatform } from '@vereinsfunk/contracts'
import { useNow } from '@vueuse/core'
import { platformLabels } from '../composables/platformLabels'
import { localDateKey, zonedTimeIso } from '../utils/memberDates'
import { timeChoices } from '../utils/postSchedule'

// channels weglassen, wenn nur eine neue Zeit gefragt ist.
const props = defineProps<{
  channels?: NonNullable<PostDetail['publishing']>['channels']
  timeZone: string
  disabled: boolean
}>()
// scheduledFor null heisst: sofort.
const emit = defineEmits<{ submit: [{ socialConnectionIds: string[]; scheduledFor: string | null }] }>()

const chosenChannels = ref((props.channels ?? []).filter((channel) => !channel.needsPicture).map((channel) => channel.id))
// Nach dem Neuladen kann ein gewaehlter Kanal weggefallen sein.
const offeredChoice = computed(() => (props.channels ?? []).filter((channel) => !channel.needsPicture && chosenChannels.value.includes(channel.id)).map((channel) => channel.id))
function toggleChannel(id: string) {
  chosenChannels.value = chosenChannels.value.includes(id) ? chosenChannels.value.filter((entry) => entry !== id) : [...chosenChannels.value, id]
}

// Bleibt die Seite ueber Nacht offen, muss "Morgen" trotzdem stimmen.
const now = useNow({ interval: 60_000 })
const choices = computed(() => [{ label: 'Jetzt', scheduledFor: null }, ...timeChoices(now.value, props.timeZone)])
const choice = ref<number | 'own'>(1)
const ownTime = ref(`${localDateKey(now.value, props.timeZone)}T18:00`)
const isNow = computed(() => choice.value === 0)

function submit() {
  const scheduledFor = choice.value === 'own' ? zonedTimeIso(ownTime.value, props.timeZone) : choices.value[choice.value]!.scheduledFor
  emit('submit', { socialConnectionIds: offeredChoice.value, scheduledFor })
}

const chipClass = (active: boolean) => [
  'focus-ring min-h-11 rounded-full border px-4 text-sm font-semibold disabled:opacity-60',
  active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card',
]
</script>

<template>
  <form class="space-y-5" @submit.prevent="submit">
    <fieldset v-if="channels">
      <legend class="mb-2 text-sm font-semibold">Wo?</legend>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="channel in channels" :key="channel.id" type="button"
          :class="chipClass(chosenChannels.includes(channel.id))" :aria-pressed="chosenChannels.includes(channel.id)" :disabled="channel.needsPicture" @click="toggleChannel(channel.id)"
        >
          {{ platformLabels[channel.platform as SocialPlatform] ?? channel.platform }}: {{ channel.name }}
        </button>
      </div>
      <p v-if="channels.some((channel) => channel.needsPicture)" class="mt-2 text-sm text-muted-foreground">Auf Instagram geht nur ein Beitrag mit Bild.</p>
      <p v-else-if="!offeredChoice.length" class="mt-2 text-sm text-warning">Wähle mindestens einen Kanal.</p>
    </fieldset>
    <fieldset>
      <legend class="mb-2 text-sm font-semibold">Wann?</legend>
      <div class="flex flex-wrap gap-2">
        <button v-for="(item, index) in choices" :key="item.label" type="button" :class="chipClass(choice === index)" :aria-pressed="choice === index" @click="choice = index">{{ item.label }}</button>
        <button type="button" :class="chipClass(choice === 'own')" :aria-pressed="choice === 'own'" @click="choice = 'own'">Andere Zeit</button>
      </div>
      <label v-if="choice === 'own'" class="mt-3 block text-sm font-semibold">
        Tag und Uhrzeit
        <input v-model="ownTime" type="datetime-local" required class="focus-ring mt-1 block min-h-11 w-full max-w-xs rounded-xl border border-border bg-card px-3 font-normal" />
      </label>
    </fieldset>
    <div class="flex flex-wrap gap-2">
      <ShadcnButton type="submit" class="min-h-11" :disabled="disabled || (channels !== undefined && !offeredChoice.length)">{{ isNow ? 'Jetzt veröffentlichen' : channels ? 'Einplanen' : 'Zeit speichern' }}</ShadcnButton>
      <slot />
    </div>
  </form>
</template>
