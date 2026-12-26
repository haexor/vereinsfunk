<script setup lang="ts">
// "Mehr einstellen": alles, wofuer es eine Vorgabe gibt. Der Slot nimmt auf, was nur manchmal hierher gehoert.
defineProps<{ profileGroups: { label: string; items: { value: string; label: string; description: string }[] }[] }>()
const isOpen = defineModel<boolean>('open', { required: true })
const goal = defineModel<string>('goal', { required: true })
const profile = defineModel<string>('profile', { required: true })
const maxCharacters = defineModel<string | number>('maxCharacters', { required: true })

const GOALS = { inform: 'Informieren', invite: 'Einladen', thank: 'Danken', recruit: 'Mitglieder gewinnen', inspire: 'Begeistern' }
</script>

<template>
  <details class="rounded-xl border border-border px-4" :open="isOpen" @toggle="isOpen = ($event.target as HTMLDetailsElement).open">
    <summary class="focus-ring min-h-11 cursor-pointer rounded-lg py-3 text-sm font-semibold">Mehr einstellen</summary>
    <div class="grid gap-5 pb-4 pt-2">
      <fieldset>
        <legend class="mb-2 text-sm font-semibold">Stil</legend>
        <SearchableSelect v-model="profile" :groups="profileGroups" placeholder="Stil wählen …" />
        <NuxtLink to="/stilprofile" class="focus-ring mt-1 inline-flex min-h-11 items-center rounded-lg text-sm font-semibold underline underline-offset-4">Eigene Stile verwalten</NuxtLink>
      </fieldset>
      <label>
        <span class="mb-2 block text-sm font-semibold">Der Beitrag soll</span>
        <Select v-model="goal">
          <SelectTrigger class="sm:max-w-xs"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem v-for="(label, value) in GOALS" :key="value" :value="value">{{ label }}</SelectItem></SelectContent>
        </Select>
      </label>
      <div class="sm:max-w-xs">
        <UiInput v-model="maxCharacters" type="number" min="100" max="10000" label="Höchstens so viele Zeichen" />
        <p class="mt-1 text-xs text-muted-foreground">Ohne Angabe gilt die Grenze der Plattformen.</p>
      </div>
      <slot />
    </div>
  </details>
</template>
