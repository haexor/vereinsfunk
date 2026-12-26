<script setup lang="ts">
import type { SocialPlatform, TextGenerationPlatformAvailability } from '@vereinsfunk/contracts'

const props = defineProps<{ platforms: TextGenerationPlatformAvailability[] }>()
const selected = defineModel<SocialPlatform[]>({ required: true })

type UnavailableReason = NonNullable<TextGenerationPlatformAvailability['reason']>
// Der Grund, der tatsaechlich vorliegt: Ein pauschales "kein Kanal eingerichtet" schickte ein Mitglied
// einen Kanal anlegen, den es laengst gibt.
const EXPLANATIONS: Record<UnavailableReason, string> = {
  no_channel: 'Ausgegraut: für diese Plattform ist in diesem Bereich kein Kanal eingerichtet.',
  restricted_by_policy: 'Ausgegraut: für diese Plattform gibt es einen Kanal, eine Richtlinie schließt ihn hier aber aus.',
}
const unavailableReasons = computed(() => [...new Set(props.platforms.flatMap((entry) => (!entry.available && entry.reason ? [entry.reason] : [])))])
</script>

<template>
  <fieldset>
    <legend class="mb-2 text-sm font-semibold">Wo soll er erscheinen?</legend>
    <div v-if="platforms.length" class="flex flex-wrap gap-2">
      <button
        v-for="entry in platforms" :key="entry.platform" type="button"
        class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        :style="selected.includes(entry.platform) ? { borderColor: platformColors[entry.platform], backgroundColor: `${platformColors[entry.platform]}1a` } : {}"
        :aria-pressed="selected.includes(entry.platform)"
        :disabled="!entry.available"
        @click="selected = toggleExclusivePlatform(selected, entry.platform)"
      >
        <PlatformIcon :platform="entry.platform" />
        {{ platformLabels[entry.platform] }}
      </button>
    </div>
    <p v-else class="text-sm text-destructive">Die Plattformen konnten nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-for="reason in unavailableReasons" :key="reason" class="mt-2 text-xs text-muted-foreground">{{ EXPLANATIONS[reason] }}</p>
  </fieldset>
</template>
