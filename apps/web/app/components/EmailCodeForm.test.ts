import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Mount nur im Quelltext festzuhalten, dieselbe Bauart wie AccountDeletionCard.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('EmailCodeForm', () => {
  const form = read('./EmailCodeForm.vue')

  it('laesst das Geraet den Code vorschlagen', () => {
    expect(form).toContain('inputmode="numeric" autocomplete="one-time-code"')
  })

  it('laedt nach der Anmeldung die Rechte, bevor es zum Ziel geht', () => {
    expect(form).toContain("verifyOtp({ email: props.email, token, type: 'email' })")
    expect(form.indexOf('verifyOtp(')).toBeLessThan(form.indexOf('refreshSession()'))
    expect(form.indexOf('refreshSession()')).toBeLessThan(form.indexOf('navigateTo(props.target'))
  })

  it('bietet einen neuen Code erst an, wenn der Anmeldedienst ihn auch verschickt', () => {
    expect(form).toContain(':disabled="busy || secondsLeft > 0"')
    expect(form).toContain('onMounted(startWaiting)')
  })
})

describe('Anmeldung und Registrierung', () => {
  it.each(['../pages/anmelden.vue', '../pages/registrieren.vue'])('%s fuehrt ueber den Code zum selben sicheren Ziel wie der Link', (path) => {
    const page = read(path)
    expect(page).toContain('<EmailCodeForm :email="email" :target="target" :send="send"')
    expect(page).toContain('const target = computed(() => resolveSafeRedirect(route.query.redirect))')
    expect(page).toContain("webUrl('/auth/callback')")
    expect(page).toContain("searchParams.set('redirect', target.value)")
  })

  it('zeigt den Code-Schritt auch ohne Konto', () => {
    expect(read('../pages/anmelden.vue')).toContain("if (error && error.code !== 'otp_disabled') throw error")
  })
})

describe('Mail-Vorlagen', () => {
  it.each(['magic-link', 'confirmation'])('%s enthaelt Code und Link', (name) => {
    const template = read(`../../public/email-templates/${name}.html`)
    expect(template).toContain('{{ .Token }}')
    expect(template).toContain('href="{{ .ConfirmationURL }}"')
  })
})
