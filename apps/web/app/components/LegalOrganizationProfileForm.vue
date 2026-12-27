<script setup lang="ts">
import type { Member } from '@vereinsfunk/contracts'
import { LEGAL_FORMS, type ImprintDraft } from '../utils/imprint'

defineProps<{ members: Member[]; currentUserId: string | null; saving: boolean }>()
const draft = defineModel<ImprintDraft>('draft', { required: true })
const emit = defineEmits<{ save: [] }>()

const legalFormModel = computed({
  get: () => draft.value.legalForm || '__none__',
  set: (value: string) => { draft.value.legalForm = value === '__none__' ? '' : (value as ImprintDraft['legalForm']) },
})
const personModel = computed({
  get: () => draft.value.responsiblePersonProfileId || '__none__',
  set: (value: string) => { draft.value.responsiblePersonProfileId = value === '__none__' ? '' : value },
})

const field = 'focus-ring mt-1 block min-h-11 w-full rounded-xl border border-border bg-card px-3 font-normal'
const label = 'text-sm font-bold'
</script>

<template>
  <form class="card grid gap-6 p-6" @submit.prevent="emit('save')">
    <fieldset class="grid gap-4 sm:grid-cols-2">
      <legend class="mb-3 font-display text-lg font-bold">Verein</legend>
      <div class="sm:col-span-2">
        <label :class="label">Verantwortliche Ansprechperson
          <Select v-model="personModel">
            <SelectTrigger class="mt-1 min-h-11 rounded-xl px-3 text-sm font-normal"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Noch niemand benannt</SelectItem>
              <SelectItem v-for="member in members" :key="member.userId" :value="member.userId">{{ member.displayName }}</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <p class="mt-2 text-sm text-muted-foreground">Verantwortlich für den Inhalt eurer Beiträge (§ 18 Abs. 2 MStV).</p>
        <div v-if="!draft.responsiblePersonProfileId" class="mt-2 flex flex-wrap items-center gap-3">
          <p class="text-sm font-semibold text-warning">Bitte wählt jemanden aus. Bis dahin bleibt die Aufgabe auf der Startseite offen.</p>
          <button v-if="members.some((member) => member.userId === currentUserId)" type="button" class="focus-ring min-h-11 rounded-xl border border-border px-4 text-sm font-semibold" @click="draft.responsiblePersonProfileId = currentUserId ?? ''">Mich eintragen</button>
        </div>
      </div>
      <label :class="[label, 'sm:col-span-2']">Name des Vereins<input v-model="draft.legalName" maxlength="160" :class="field" /></label>
      <label :class="label">Rechtsform
        <Select v-model="legalFormModel">
          <SelectTrigger class="mt-1 min-h-11 rounded-xl px-3 text-sm font-normal"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Keine Angabe</SelectItem>
            <SelectItem v-for="item in LEGAL_FORMS" :key="item.id" :value="item.id">{{ item.label }}</SelectItem>
          </SelectContent>
        </Select>
      </label>
      <label :class="label">Gründungsjahr<input v-model="draft.foundedYear" type="number" min="1800" max="2100" :class="field" /></label>
    </fieldset>
    <fieldset class="grid gap-4 sm:grid-cols-2">
      <legend class="mb-3 font-display text-lg font-bold">Anschrift und Kontakt</legend>
      <label :class="label">Straße<input v-model="draft.street" maxlength="160" autocomplete="address-line1" :class="field" /></label>
      <label :class="label">Hausnummer<input v-model="draft.houseNumber" maxlength="20" :class="field" /></label>
      <label :class="label">Postleitzahl<input v-model="draft.postalCode" maxlength="20" autocomplete="postal-code" :class="field" /></label>
      <label :class="label">Ort<input v-model="draft.city" maxlength="120" autocomplete="address-level2" :class="field" /></label>
      <label :class="label">Land (zwei Buchstaben)<input v-model="draft.countryCode" required maxlength="2" pattern="\s*[A-Za-z]{2}\s*" :class="field" /></label>
      <label :class="label">E-Mail<input v-model="draft.contactEmail" type="email" :class="field" /></label>
      <label :class="label">Telefon<input v-model="draft.contactPhone" type="tel" maxlength="40" :class="field" /></label>
      <label :class="label">Homepage<input v-model="draft.websiteUrl" type="url" placeholder="https://" :class="field" /></label>
    </fieldset>
    <fieldset class="grid gap-4 sm:grid-cols-2">
      <legend class="mb-3 font-display text-lg font-bold">Vereinsregister</legend>
      <label :class="label">Registergericht<input v-model="draft.registerCourt" maxlength="160" :class="field" /></label>
      <label :class="label">Registernummer<input v-model="draft.registerNumber" maxlength="80" :class="field" /></label>
    </fieldset>
    <ShadcnButton type="submit" class="min-h-11 justify-self-start" :disabled="saving">Speichern</ShadcnButton>
  </form>
</template>
