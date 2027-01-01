<script setup lang="ts">
import { LoaderCircle, MailCheck } from '@lucide/vue'
import { z } from 'zod'
import { continueSignedIn } from '../utils/continueSignedIn'
import { forgetPendingCode, readPendingCode, rememberPendingCode, wasJustSent } from '../utils/emailCode'

// Paket 057: Anmeldung per E-Mail statt Passwort (wie playerboard), mit Link oder Code. Ob es zur Adresse
// ein Konto gibt, verraet die Seite nicht -- sie bestaetigt immer gleich; nur das Mail-Limit von
// Supabase Auth wird eigens gemeldet.
definePageMeta({ layout: 'auth' })

const route = useRoute()
const email = ref('')
const loading = ref(false)
// Wann die Mail hinausging; gesetzt zeigt die Seite den Code-Schritt.
const sentAt = ref<number | null>(null)
// Angemeldet, aber die Rechte laden nicht.
const isStuck = ref(false)
const { hasKeystore } = useAppStart()
const errorMessage = ref('')
const target = computed(() => resolveSafeRedirect(route.query.redirect))
const LoginInputSchema = z.object({ email: z.string().trim().pipe(z.email()) })

// Die serverseitige Middleware kennt nur den Cookie-Hinweis (plugins/supabase.client.ts) -- fehlt
// er, landet auch eine noch gueltige Sitzung hier. Dann direkt zum Ziel statt zu einem neuen Link.
onMounted(async () => {
  const pending = readPendingCode('anmelden')
  if (pending) {
    email.value = pending.email
    sentAt.value = pending.sentAt
  }
  isStuck.value = !(await continueSignedIn(target.value, pending))
})

/** Schickt Link und Code; der Link fuehrt ueber /auth/callback zum urspruenglichen Ziel. Gibt die Fehlermeldung zurueck. */
async function send(): Promise<string> {
  try {
    const supabase = useSupabaseClient()
    const input = LoginInputSchema.parse({ email: email.value })
    const emailRedirectTo = webUrl('/auth/callback')
    if (target.value !== '/') emailRedirectTo.searchParams.set('redirect', target.value)
    const { error } = await supabase.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false, emailRedirectTo: emailRedirectTo.toString() },
    })
    if (error?.status === 429 && !wasJustSent(error))
      return 'Gerade wurden zu viele E-Mails verschickt. Bitte versuche es in ein paar Minuten erneut.'
    // So antwortet der Dienst bei shouldCreateUser: false auf eine Adresse ohne Konto -- die Seite
    // bestaetigt trotzdem gleich, damit niemand Konten erfragen kann.
    if (error && !wasJustSent(error) && error.code !== 'otp_disabled') throw error
    // Das Feld blieb waehrend der Anfrage bedienbar; der Code gilt fuer die verschickte Adresse.
    email.value = input.email
    sentAt.value = Date.now()
    rememberPendingCode({ page: 'anmelden', email: input.email, sentAt: sentAt.value })
    return ''
  } catch {
    return 'Die E-Mail konnte nicht verschickt werden. Bitte versuche es erneut.'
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
      <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">Schau in dein Postfach.</h1>
      <p class="mt-2 text-sm text-[#6c756f]">
        Wenn es zu {{ email }} ein Konto gibt, ist eine E-Mail unterwegs. Tippe den Code daraus hier
        ein oder öffne den Link. Beides gilt eine Stunde und nur einmal.
      </p>
      <EmailCodeForm :email="email" :target="target" :sent-at="sentAt" :send="send" class="mt-5" @restart="startOver" />
    </div>
    <form v-else class="grid gap-4" @submit.prevent="submit">
      <div>
        <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">Willkommen zurück.</h1>
        <p class="mt-1 text-sm text-[#6c756f]">
          Wir schicken dir einen Code und einen Link per E-Mail – kein Passwort nötig.
        </p>
      </div>
      <label
        ><span class="mb-2 block text-xs font-semibold">E-Mail</span>
        <input
          v-model="email"
          type="email"
          autocomplete="email"
          required
          class="focus-ring w-full rounded-xl border border-[#dfe0d9] p-3 text-sm"
        />
      </label>
      <p v-if="!hasKeystore" class="text-sm text-muted-foreground">
        Auf diesem Gerät läuft kein Schlüsselbund. Du bleibst angemeldet, bis du die App beendest.
      </p>
      <p v-if="errorMessage" class="text-sm text-amber-800" role="alert">{{ errorMessage }}</p>
      <button
        type="submit"
        :disabled="loading"
        class="focus-ring flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        <LoaderCircle v-if="loading" :size="16" class="animate-spin" /> E-Mail schicken
      </button>
      <p class="text-center text-xs text-[#6c756f]">
        Noch kein Konto?
        <NuxtLink to="/registrieren" class="focus-ring font-semibold text-forest"
          >Konto erstellen</NuxtLink
        >
      </p>
    </form>
  </div>
</template>
