<script setup lang="ts">
import { emailCodeError, forgetPendingCode, parseEmailCode } from '../utils/emailCode'

// specs/011: Zweiter Schritt von Anmeldung und Registrierung. Er sieht ohne Konto genauso aus, damit
// niemand Konten erfragen kann.
const props = defineProps<{
  email: string
  /** Sicheres Ziel nach der Anmeldung. */
  target: string
  /** Wann die letzte Mail hinausging, in Millisekunden. */
  sentAt: number
  /** Verschickt die Mail noch einmal, setzt sentAt und gibt eine Fehlermeldung zurueck, bei Erfolg ''. */
  send: () => Promise<string>
}>()

const emit = defineEmits<{ restart: [] }>()

// Frueher lehnt der Anmeldedienst eine weitere Mail ab, aber nur bei Adressen mit Konto.
const RESEND_SECONDS = 60

const code = ref('')
const codeError = ref('')
const sendError = ref('')
const notice = ref('')
const busy = ref(false)
const now = ref(props.sentAt)
const secondsLeft = computed(() => Math.max(0, Math.ceil((props.sentAt - now.value) / 1000) + RESEND_SECONDS))
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  now.value = Date.now()
  timer = setInterval(() => { now.value = Date.now() }, 1000)
})
onUnmounted(() => clearInterval(timer))

async function submit() {
  if (busy.value) return
  notice.value = ''
  sendError.value = ''
  codeError.value = ''
  const token = parseEmailCode(code.value)
  if (!token) {
    codeError.value = 'Gib den Code aus der E-Mail ein. Er besteht nur aus Ziffern.'
    return
  }
  busy.value = true
  try {
    const { error } = await useSupabaseClient().auth.verifyOtp({ email: props.email, token, type: 'email' })
    if (!error) {
      forgetPendingCode()
      // Neu laden wie auth/callback.vue: Im Speicher der App kann noch Stand der vorherigen Person liegen.
      window.location.replace(props.target)
      return
    }
    codeError.value = emailCodeError(error)
  } catch {
    codeError.value = emailCodeError({})
  }
  busy.value = false
}

async function resend() {
  busy.value = true
  notice.value = ''
  codeError.value = ''
  try {
    sendError.value = await props.send()
    if (sendError.value) return
    now.value = Date.now()
    code.value = ''
    notice.value = 'Ein neuer Code ist unterwegs. Der alte gilt nicht mehr.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="grid gap-3 text-left" novalidate @submit.prevent="submit">
    <UiInput v-model="code" label="Code aus der E-Mail" :error="codeError" inputmode="numeric" autocomplete="one-time-code" maxlength="20" autofocus />
    <ShadcnButton type="submit" class="min-h-11" :disabled="busy">Anmelden</ShadcnButton>
    <p v-if="sendError" role="alert" class="text-sm text-destructive">{{ sendError }}</p>
    <p v-if="notice" role="status" class="text-sm">{{ notice }}</p>
    <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy || secondsLeft > 0" @click="resend">{{ secondsLeft ? `Neuen Code schicken (in ${secondsLeft} s)` : 'Neuen Code schicken' }}</ShadcnButton>
    <!-- Waehrend einer Anfrage gesperrt: Deren Antwort holte den Code-Schritt sonst zurueck. -->
    <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="emit('restart')">Andere Adresse verwenden</ShadcnButton>
  </form>
</template>
