<script setup lang="ts">
import { emailCodeError, parseEmailCode } from '../utils/emailCode'

// specs/011: Zweiter Schritt von Anmeldung und Registrierung. Er sieht ohne Konto genauso aus, damit
// niemand Konten erfragen kann.
const props = defineProps<{
  email: string
  /** Sicheres Ziel nach der Anmeldung. */
  target: string
  /** Verschickt die Mail noch einmal und gibt eine Fehlermeldung zurueck, bei Erfolg ''. */
  send: () => Promise<string>
}>()

// Frueher lehnt der Anmeldedienst eine weitere Mail ab, aber nur bei Adressen mit Konto.
const RESEND_SECONDS = 60

const code = ref('')
const codeError = ref('')
const sendError = ref('')
const notice = ref('')
const busy = ref(false)
const secondsLeft = ref(RESEND_SECONDS)
let timer: ReturnType<typeof setInterval> | undefined

function startWaiting() {
  clearInterval(timer)
  const end = Date.now() + RESEND_SECONDS * 1000
  secondsLeft.value = RESEND_SECONDS
  timer = setInterval(() => {
    secondsLeft.value = Math.max(0, Math.ceil((end - Date.now()) / 1000))
    if (!secondsLeft.value) clearInterval(timer)
  }, 1000)
}
onMounted(startWaiting)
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
    if (error) {
      codeError.value = emailCodeError(error)
      return
    }
    // Der Code ist jetzt verbraucht. Laden die Rechte nicht, meldet das die Zielseite.
    await refreshSession().catch(() => undefined)
    await navigateTo(props.target, { replace: true })
  } catch {
    codeError.value = emailCodeError({})
  } finally {
    busy.value = false
  }
}

async function resend() {
  busy.value = true
  notice.value = ''
  codeError.value = ''
  try {
    sendError.value = await props.send()
    if (sendError.value) return
    code.value = ''
    notice.value = 'Ein neuer Code ist unterwegs. Der alte gilt nicht mehr.'
    startWaiting()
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
  </form>
</template>
