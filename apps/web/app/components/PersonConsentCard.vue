<script setup lang="ts">
import { ConsentRecordSchema, ConsentRequestSchema, PeopleListResponseSchema, type DirectoryPerson, type PersonListItem } from '@vereinsfunk/contracts'
import { z } from 'zod'
import type { ActiveScope } from '../composables/useScope'
import { ApiRequestError } from '../utils/apiClient'
import { CONSENT_PURPOSE_OPTIONS } from '../utils/consentPurposes'
import {
  MEDIA_KIND_OPTIONS, consentActions, consentErrorMessage, consentSummary, hasLaterOpenPerson, nextOpenPerson, paperRequest, requestBody, startValues, submitProblem,
  type ConsentAction, type ConsentForm, type PersonConsent,
} from '../utils/personConsent'

// Plan 061: der Stand ist die Ueberschrift, darunter steht nur, was jetzt naheliegt.
const props = defineProps<{ person: DirectoryPerson; consent: PersonConsent; scope: ActiveScope | null }>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

const SentRequestSchema = ConsentRequestSchema.extend({ emailDelivered: z.boolean() })
const LABELS: Readonly<Record<ConsentAction, string>> = {
  paper: 'Formular hinterlegen', change: 'Ändern', request: 'Per E-Mail anfragen', resend: 'Noch einmal senden', revoke: 'Widerruf eintragen',
}

const summary = computed(() => consentSummary(props.consent, props.person, new Date()))
const labelOf = (action: ConsentAction) => (action === 'request' && props.consent.openRequest ? 'An andere Adresse senden' : LABELS[action])
const actions = computed(() => consentActions(props.consent, props.person))
const form = ref<ConsentForm | null>(null)
const values = ref(startValues('paper', props.consent, props.person))
const busy = ref(false)
const errorMessage = ref('')
const notice = ref('')
const next = ref<PersonListItem | null>(null)

function start(action: ConsentAction) {
  if (action === 'revoke') return void revoke()
  if (action === 'resend') return void resend()
  errorMessage.value = ''
  notice.value = ''
  values.value = startValues(action, props.consent, props.person)
  form.value = action
  if (action !== 'change') void findNext()
}

// Vor dem Speichern, denn danach fehlt die Person in der Liste und mit ihr die Stelle, an der es weitergeht.
async function findNext() {
  const { scope, person } = props
  if (scope?.organizationId !== person.organizationId) return
  try {
    const load = (offset: number) => api.request(`/v1/organizations/${scope.organizationId}/people`, {
      query: { departmentId: scope.departmentId ?? undefined, teamId: scope.teamId ?? undefined, filter: 'consent_open', offset },
    }, PeopleListResponseSchema)
    let page = await load(0)
    const open = [...page.items]
    while (page.hasMore && !hasLaterOpenPerson(open, person.id)) {
      page = await load(open.length)
      open.push(...page.items)
    }
    next.value = nextOpenPerson(open, person.id)
  } catch {
    // Der Weg zur naechsten Person ist eine Abkuerzung; ohne sie bleibt die Liste.
    next.value = null
  }
}

async function run(fallback: string, action: () => Promise<string>) {
  busy.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    notice.value = await action()
    form.value = null
  } catch (error) {
    errorMessage.value = consentErrorMessage(error instanceof ApiRequestError ? error.code : undefined, fallback)
  } finally {
    busy.value = false
  }
}

function noticeOf(sent: z.infer<typeof SentRequestSchema>): string {
  emit('changed')
  if (!sent.emailDelivered) {
    errorMessage.value = 'Die Anfrage ist gespeichert, aber die E-Mail ging nicht raus. Bitte sende sie noch einmal.'
    return ''
  }
  return 'Die Anfrage ist raus.'
}

async function submit() {
  const chosen = form.value
  if (!chosen) return
  const problem = submitProblem(values.value)
  if (problem) { errorMessage.value = problem; return }
  if (chosen === 'request') {
    await run('Die Anfrage konnte nicht geschickt werden.', async () =>
      noticeOf(await api.request('/v1/consent-requests', { method: 'POST', body: requestBody(values.value, props.person) }, SentRequestSchema)))
    return
  }
  await run('Das Formular konnte nicht gespeichert werden.', async () => {
    const { path, body } = paperRequest(chosen, values.value, props.person, props.consent.record)
    await api.request(path, { method: 'POST', body }, ConsentRecordSchema)
    emit('changed')
    return 'Gespeichert.'
  })
}

async function resend() {
  const request = props.consent.openRequest
  if (!request) return
  await run('Die Anfrage konnte nicht noch einmal geschickt werden.', async () =>
    noticeOf(await api.request(`/v1/consent-requests/${request.id}/resend`, { method: 'POST' }, SentRequestSchema)))
}

async function revoke() {
  const confirmed = await confirmWithReason({
    title: 'Widerruf eintragen?',
    description: 'Offene Freigaben und geplante Veröffentlichungen sind sofort betroffen.',
    action: 'Widerrufen',
    reason: { label: 'Grund (optional)', maxLength: 500 },
  })
  if (!confirmed) return
  next.value = null
  await run('Der Widerruf konnte nicht gespeichert werden.', async () => {
    try {
      // Neben einem Formular kann eine digitale Einwilligung gelten: Der Widerruf meint beide.
      for (const id of props.consent.liveRecordIds) {
        try {
          await api.request(`/v1/consents/${id}/revoke`, { method: 'POST', body: { revokedBy: 'organization', reason: confirmed.reason } }, ConsentRecordSchema)
        } catch (error) {
          if (!(error instanceof ApiRequestError && error.code === 'already_revoked')) throw error
        }
      }
    } finally {
      emit('changed')
    }
    return 'Gespeichert.'
  })
}

function toggle(list: 'purposes' | 'mediaKinds', value: string) {
  const chosen = values.value[list]
  values.value[list] = chosen.includes(value) ? chosen.filter((item) => item !== value) : [...chosen, value]
}
const toggleClass = (active: boolean) => ['focus-ring min-h-11 rounded-xl border px-4 text-sm font-semibold', active ? 'border-primary bg-primary text-white' : 'border-input bg-card text-ink']
const pickFile = (event: Event) => { values.value.file = (event.target as HTMLInputElement).files?.[0] ?? null }
</script>

<template>
  <section class="card p-6" aria-labelledby="consent-heading">
    <h2 id="consent-heading" class="font-display text-lg font-bold">{{ summary.title }}</h2>
    <p v-if="summary.text" class="mt-1 text-sm text-muted-foreground">{{ summary.text }}</p>

    <form v-if="form" class="mt-5 grid gap-5 border-t border-border pt-5" @submit.prevent="submit">
      <div role="group" aria-labelledby="consent-purposes">
        <p id="consent-purposes" class="mb-2 text-sm font-semibold">Wofür gilt sie?</p>
        <div class="flex flex-wrap gap-2">
          <button v-for="option in CONSENT_PURPOSE_OPTIONS" :key="option.value" type="button" :aria-pressed="values.purposes.includes(option.value)" :class="toggleClass(values.purposes.includes(option.value))" @click="toggle('purposes', option.value)">{{ option.label }}</button>
        </div>
      </div>
      <div role="group" aria-labelledby="consent-media">
        <p id="consent-media" class="mb-2 text-sm font-semibold">Was darf gezeigt werden?</p>
        <div class="flex flex-wrap gap-2">
          <button v-for="option in MEDIA_KIND_OPTIONS" :key="option.value" type="button" :aria-pressed="values.mediaKinds.includes(option.value)" :class="toggleClass(values.mediaKinds.includes(option.value))" @click="toggle('mediaKinds', option.value)">{{ option.label }}</button>
          <button type="button" :aria-pressed="values.namingAllowed" :class="toggleClass(values.namingAllowed)" @click="values.namingAllowed = !values.namingAllowed">Name</button>
        </div>
      </div>
      <div v-if="form === 'request'">
        <label class="block max-w-sm"><span class="mb-1 block text-sm font-semibold">{{ person.isMinor ? 'E-Mail der Eltern' : 'E-Mail' }}</span>
          <input v-model="values.recipientEmail" type="email" required maxlength="254" autocomplete="off" class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" />
        </label>
        <p class="mt-2 text-xs text-muted-foreground">Ein Link per E-Mail belegt nicht, wer geantwortet hat. Sicherer ist das unterschriebene Formular.</p>
      </div>
      <div v-else class="grid gap-4 sm:grid-cols-2">
        <label><span class="mb-1 block text-sm font-semibold">Unterschrieben am</span>
          <input v-model="values.signedAt" type="date" required class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm" />
        </label>
        <!-- Eine Aenderung behaelt den Nachweis des gespeicherten Formulars. -->
        <label v-if="form === 'paper'"><span class="mb-1 block text-sm font-semibold">Foto oder PDF vom Formular <span class="font-normal text-muted-foreground">freiwillig</span></span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" class="focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 py-2.5 text-sm" @change="pickFile" />
        </label>
      </div>
      <label v-if="person.isMinor && form !== 'request'" class="flex min-h-11 items-center gap-2 text-sm"><input v-model="values.guardianConfirmed" type="checkbox" required class="focus-ring h-4 w-4 shrink-0 accent-primary" /> Die Eltern haben unterschrieben</label>
      <p v-if="errorMessage" role="alert" class="text-sm text-destructive">{{ errorMessage }}</p>
      <div class="flex flex-wrap gap-2">
        <ShadcnButton type="submit" class="min-h-11" :disabled="busy">{{ form === 'request' ? (busy ? 'Wird geschickt …' : 'Anfrage senden') : busy ? 'Wird gespeichert …' : 'Speichern' }}</ShadcnButton>
        <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="form = null; errorMessage = ''">Abbrechen</ShadcnButton>
      </div>
    </form>
    <template v-else>
      <p v-if="errorMessage" role="alert" class="mt-4 text-sm text-destructive">{{ errorMessage }}</p>
      <p role="status" class="text-sm text-success" :class="notice ? 'mt-4' : ''">{{ notice }}</p>
      <div v-if="actions.length" class="mt-4 flex flex-wrap gap-2">
        <NuxtLink v-if="notice && next" :to="`/personen/${next.personId}`" replace class="focus-ring inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-white">Weiter mit {{ next.name }}</NuxtLink>
        <ShadcnButton v-for="(action, index) in actions" :key="action" type="button" class="min-h-11" :variant="index === 0 && action !== 'change' && !(notice && next) ? 'default' : 'outline'" :disabled="busy" @click="start(action)">{{ labelOf(action) }}</ShadcnButton>
      </div>
      <p v-if="consent.canManage && !person.assignments.length" class="mt-3 text-xs text-muted-foreground">Per E-Mail anfragen geht erst, wenn die Person zu einer Abteilung gehört.</p>
    </template>
  </section>
</template>
