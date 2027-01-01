<script setup lang="ts">
import { LoaderCircle, MailCheck } from '@lucide/vue'
import { z } from 'zod'
import { continueSignedIn } from '../utils/continueSignedIn'
import { forgetPendingCode, readPendingCode, rememberPendingCode, wasJustSent } from '../utils/emailCode'

definePageMeta({ layout: 'auth' })

const route = useRoute()

const displayName = ref('')
const email = ref('')
const loading = ref(false)
const errorMessage = ref('')
// Wann die Mail hinausging; gesetzt zeigt die Seite den Code-Schritt.
const sentAt = ref<number | null>(null)
// Angemeldet, aber die Rechte laden nicht.
const isStuck = ref(false)
const target = computed(() => resolveSafeRedirect(route.query.redirect))
const RegistrationInputSchema = z.object({
  email: z.string().trim().pipe(z.email()),
  displayName: z.string().trim().min(1).max(120),
})

onMounted(async () => {
  const pending = readPendingCode('registrieren')
  if (!pending) return
  email.value = pending.email
  displayName.value = pending.displayName ?? ''
  sentAt.value = pending.sentAt
  isStuck.value = !(await continueSignedIn(target.value, pending))
})

/** Fordert Link und Code mit Anzeigenamen an und erhaelt das sichere Weiterleitungsziel. Gibt die Fehlermeldung zurueck. */
async function send(): Promise<string> {
  try {
    const supabase = useSupabaseClient()
    const input = RegistrationInputSchema.parse({
      email: email.value,
      displayName: displayName.value,
    })
    // Traegt einen Einladungslink (siehe /einladung) ueber die E-Mail-Bestaetigung hinweg
    // weiter -- auth/callback.vue leitet redirect bereits generisch weiter.
    const emailRedirectTo = webUrl('/auth/callback')
    if (target.value !== '/') emailRedirectTo.searchParams.set('redirect', target.value)
    // Paket 057: ohne Passwort -- Link oder Code aus der Mail bestaetigen die Adresse und melden an.
    const { error } = await supabase.auth.signInWithOtp({
      email: input.email,
      options: {
        shouldCreateUser: true,
        data: { display_name: input.displayName },
        emailRedirectTo: emailRedirectTo.toString(),
      },
    })
    if (error?.status === 429 && !wasJustSent(error))
      return 'Gerade wurden zu viele E-Mails verschickt. Bitte versuche es in ein paar Minuten erneut.'
    if (error && !wasJustSent(error)) throw error
    // Das Feld blieb waehrend der Anfrage bedienbar; der Code gilt fuer die verschickte Adresse.
    email.value = input.email
    sentAt.value = Date.now()
    rememberPendingCode({ page: 'registrieren', email: input.email, displayName: input.displayName, sentAt: sentAt.value })
    return ''
  } catch {
    return 'Registrierung nicht möglich. Bitte Angaben prüfen und erneut versuchen.'
  }
}

async function submit() {
  loading.value = true
  errorMessage.value = ''
  errorMessage.value = await send()
  loading.value = false
}

/** Zurueck zur Eingabe der Adresse. */
function startOver() {
  forgetPendingCode()
  sentAt.value = null
}
</script>

<template>
  <div>
    <p v-if="isStuck" role="alert" class="mb-5 text-sm text-destructive">
      Du bist angemeldet, aber deine Daten ließen sich nicht laden.
      <a :href="target" class="focus-ring font-semibold underline">Noch einmal versuchen</a>
    </p>
    <div v-if="sentAt" class="text-center">
      <MailCheck :size="28" class="mx-auto mb-3 text-forest" />
      <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">Fast geschafft.</h1>
      <p class="mt-2 text-sm text-[#6c756f]">
        Wir haben eine E-Mail an {{ email }} geschickt. Tippe den Code daraus hier ein oder öffne den
        Link. Beides bestätigt die Adresse und meldet dich an, gilt eine Stunde und nur einmal.
      </p>
      <EmailCodeForm :email="email" :target="target" :sent-at="sentAt" :send="send" class="mt-5" @restart="startOver" />
    </div>
    <form v-else class="grid gap-4" @submit.prevent="submit">
      <div>
        <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">
          Verein bei Vereinsfunk anmelden.
        </h1>
        <p class="mt-1 text-sm text-[#6c756f]">
          Lege deinen persönlichen Zugang an. Anmelden kannst du dich künftig mit einem Code oder Link aus der E-Mail.
        </p>
      </div>
      <label
        ><span class="mb-2 block text-xs font-semibold">Anzeigename</span>
        <input
          v-model="displayName"
          required
          class="focus-ring w-full rounded-xl border border-[#dfe0d9] p-3 text-sm"
        />
      </label>
      <label
        ><span class="mb-2 block text-xs font-semibold">E-Mail</span>
        <input
          v-model="email"
          type="email"
          required
          class="focus-ring w-full rounded-xl border border-[#dfe0d9] p-3 text-sm"
        />
      </label>
      <p v-if="errorMessage" class="text-sm text-amber-800">{{ errorMessage }}</p>
      <button
        type="submit"
        :disabled="loading"
        class="focus-ring flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        <LoaderCircle v-if="loading" :size="16" class="animate-spin" /> Konto erstellen
      </button>
      <p class="text-center text-xs text-[#6c756f]">
        Schon registriert?
        <NuxtLink to="/anmelden" class="focus-ring font-semibold text-forest">Anmelden</NuxtLink>
      </p>
    </form>
  </div>
</template>
