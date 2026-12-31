import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Mount nur im Quelltext festzuhalten, dieselbe Bauart wie AccountDeletionCard.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('EmailCodeForm', () => {
  const form = read('./EmailCodeForm.vue')

  it('laesst das Geraet den Code vorschlagen', () => {
    expect(form).toContain('inputmode="numeric" autocomplete="one-time-code"')
  })

  it('laedt das Ziel neu, damit nichts von der vorherigen Person im Speicher bleibt', () => {
    expect(form).toContain("verifyOtp({ email: props.email, token, type: 'email' })")
    expect(form).toContain('window.location.replace(props.target)')
    expect(form).not.toContain('navigateTo(')
  })

  it('laesst waehrend einer Anfrage nicht zur Adresse zurueck', () => {
    expect(form).toContain(`:disabled="busy" @click="emit('restart')"`)
  })

  it('bietet einen neuen Code erst an, wenn der Anmeldedienst ihn auch verschickt', () => {
    expect(form).toContain(':disabled="busy || secondsLeft > 0"')
  })
})

describe('Anmeldung und Registrierung', () => {
  it.each(['../pages/anmelden.vue', '../pages/registrieren.vue'])('%s fuehrt ueber den Code zum selben sicheren Ziel wie der Link', (path) => {
    const page = read(path)
    expect(page).toContain('<EmailCodeForm :email="email" :target="target" :sent-at="sentAt" :send="send"')
    expect(page).toContain('const target = computed(() => resolveSafeRedirect(route.query.redirect))')
    expect(page).toContain("webUrl('/auth/callback')")
    expect(page).toContain("searchParams.set('redirect', target.value)")
  })

  it.each(['anmelden', 'registrieren'] as const)('%s zeigt den Code-Schritt nach dem Neuladen wieder', (name) => {
    const page = read(`../pages/${name}.vue`)
    expect(page).toContain(`readPendingCode('${name}')`)
    expect(page).toContain(`rememberPendingCode({ page: '${name}'`)
    expect(page).toContain('@restart="startOver"')
    // Erst wiederherstellen, dann warten: Sonst ueberschriebe es, was inzwischen eingetippt ist.
    expect(page.indexOf('sentAt.value = pending.sentAt')).toBeLessThan(page.indexOf('auth.getSession()'))
    expect(page).toContain('errorMessage.value = await continueSignedIn(target.value)\n  sentAt.value = null')
    expect(page).toContain('if (error && !wasJustSent(error)')
  })

  it('behaelt bei der Registrierung den Code-Schritt, solange ein anderes Konto angemeldet ist', () => {
    expect(read('../pages/registrieren.vue')).toContain('if (data.session?.user.email?.toLowerCase() !== pending.email.toLowerCase()) return')
  })

  it('zeigt den Code-Schritt auch ohne Konto', () => {
    expect(read('../pages/anmelden.vue')).toContain("if (error && !wasJustSent(error) && error.code !== 'otp_disabled') throw error")
  })
})

describe('Mail-Vorlagen', () => {
  it.each(['magic-link', 'confirmation'])('%s enthaelt Code und Link', (name) => {
    const template = read(`../../public/email-templates/${name}.html`)
    expect(template).toContain('{{ .Token }}')
    expect(template).toContain('href="{{ .ConfirmationURL }}"')
  })
})
