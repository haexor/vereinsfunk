<script setup lang="ts">
import { LoaderCircle, MailCheck } from '@lucide/vue'
import { z } from 'zod'

// Paket 057: Anmeldung per Link in der E-Mail statt Passwort (wie playerboard). Ob es zur Adresse
// ein Konto gibt, verraet die Seite nicht -- sie bestaetigt immer gleich; nur das Mail-Limit von
// Supabase Auth wird eigens gemeldet.
definePageMeta({ layout: 'auth' })

const route = useRoute()
const email = ref('')
const loading = ref(false)
const sent = ref(false)
const errorMessage = ref('')
const LoginInputSchema = z.object({ email: z.string().trim().pipe(z.email()) })

// Die serverseitige Middleware kennt nur den Cookie-Hinweis (plugins/supabase.client.ts) -- fehlt
// er, landet auch eine noch gueltige Sitzung hier. Dann direkt zum Ziel statt zu einem neuen Link.
onMounted(async () => {
  const { data } = await useSupabaseClient().auth.getSession()
  if (data.session) await navigateTo(resolveSafeRedirect(route.query.redirect), { replace: true })
})

// Plan 064, Versuch: in der App oeffnet der Link aus der Mail den Browser. Bis zur Code-Anmeldung
// fuegt man ihn hier ein; sein token ist der token_hash fuer verifyOtp.
const isApp = import.meta.client && '__TAURI_INTERNALS__' in window
const mailLink = ref('')
const keystore = ref('')
onMounted(async () => {
  const tauri = (window as { __TAURI_INTERNALS__?: { invoke: (command: string) => Promise<string> } }).__TAURI_INTERNALS__
  if (tauri) keystore.value = await tauri.invoke('keystore_check').catch((error) => String(error))
})
async function signInWithLink() {
  errorMessage.value = ''
  const token = URL.parse(mailLink.value.trim())?.searchParams.get('token')
  const { error } = token
    ? await useSupabaseClient().auth.verifyOtp({ token_hash: token, type: 'email' })
    : { error: new Error('no token') }
  if (error) {
    errorMessage.value = 'Dieser Link funktioniert nicht. Er gilt eine Stunde und nur einmal.'
    return
  }
  await refreshSession()
  await navigateTo(resolveSafeRedirect(route.query.redirect), { replace: true })
}

/** Schickt einen Anmeldelink; der Link fuehrt ueber /auth/callback zum urspruenglichen Ziel. */
async function submit() {
  errorMessage.value = ''
  loading.value = true
  try {
    const supabase = useSupabaseClient()
    const input = LoginInputSchema.parse({ email: email.value })
    const emailRedirectTo = new URL('/auth/callback', window.location.origin)
    const redirectQuery = z.string().optional().safeParse(route.query.redirect)
    const redirectTarget = resolveSafeRedirect(
      redirectQuery.success ? redirectQuery.data : undefined,
    )
    if (redirectTarget !== '/') emailRedirectTo.searchParams.set('redirect', redirectTarget)
    const { error } = await supabase.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false, emailRedirectTo: emailRedirectTo.toString() },
    })
    if (error?.status === 429) {
      errorMessage.value =
        'Gerade wurden zu viele Anmeldelinks verschickt. Bitte versuche es in ein paar Minuten erneut.'
      return
    }
    // So antwortet der Dienst bei shouldCreateUser: false auf eine Adresse ohne Konto -- die Seite
    // bestaetigt trotzdem gleich, damit niemand Konten erfragen kann.
    if (error && error.code !== 'otp_disabled') throw error
    sent.value = true
  } catch {
    errorMessage.value = 'Der Anmeldelink konnte nicht verschickt werden. Bitte versuche es erneut.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div v-if="sent" class="text-center">
    <MailCheck :size="28" class="mx-auto mb-3 text-forest" />
    <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">Schau in dein Postfach.</h1>
    <p class="mt-2 text-sm text-[#6c756f]">
      Wenn es zu {{ email }} ein Konto gibt, ist ein Anmeldelink unterwegs. Er gilt eine Stunde und
      nur einmal.
    </p>
    <form v-if="isApp" class="mt-4 grid gap-2 text-left" @submit.prevent="signInWithLink">
      <label
        ><span class="mb-2 block text-xs font-semibold">Link aus der E-Mail kopieren und hier einfügen</span>
        <input v-model="mailLink" type="url" required class="focus-ring w-full rounded-xl border border-border p-3 text-sm" />
      </label>
      <p v-if="errorMessage" class="text-sm text-amber-800" role="alert">{{ errorMessage }}</p>
      <button type="submit" class="focus-ring rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white">Anmelden</button>
    </form>
    <button
      type="button"
      class="focus-ring mt-4 min-h-11 text-xs font-semibold text-forest"
      @click="sent = false"
    >
      Andere Adresse verwenden
    </button>
  </div>
  <form v-else class="grid gap-4" @submit.prevent="submit">
    <div>
      <h1 class="font-display text-xl font-extrabold tracking-[-.03em]">Willkommen zurück.</h1>
      <p class="mt-1 text-sm text-[#6c756f]">
        Wir schicken dir einen Anmeldelink per E-Mail – kein Passwort nötig.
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
    <p v-if="errorMessage" class="text-sm text-amber-800" role="alert">{{ errorMessage }}</p>
    <button
      type="submit"
      :disabled="loading"
      class="focus-ring flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
    >
      <LoaderCircle v-if="loading" :size="16" class="animate-spin" /> Anmeldelink schicken
    </button>
    <p class="text-center text-xs text-[#6c756f]">
      Noch kein Konto?
      <NuxtLink to="/registrieren" class="focus-ring font-semibold text-forest"
        >Konto erstellen</NuxtLink
      >
    </p>
    <p v-if="keystore" class="text-center text-xs text-muted-foreground">Schlüsselspeicher: {{ keystore }}</p>
  </form>
</template>
