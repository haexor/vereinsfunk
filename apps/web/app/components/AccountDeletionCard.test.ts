import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Ohne Mount nur im Quelltext festzuhalten, dieselbe Bauart wie PersonGroupsCard.test.ts.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('AccountDeletionCard', () => {
  const card = read('./AccountDeletionCard.vue')

  it('fragt, bevor das Konto geloescht wird', () => {
    expect(card).toContain('if (!isIncomplete.value && !(await confirmAction({')
    expect(card.indexOf('confirmAction({')).toBeLessThan(card.indexOf("method: 'DELETE'"))
  })

  it('sagt, was verschwindet, was beim Verein bleibt und was fuer geteilte Konten gilt', () => {
    expect(card).toContain('Gelöscht werden dein Zugang, dein Anzeigename, deine Gespräche mit dem Assistenten und Texte, aus denen noch kein Beitrag wurde.')
    expect(card).toContain('Beim Verein bleiben')
    expect(card).toContain('Nutzt ihr das Konto zu mehreren')
  })

  it('zeigt Hindernisse statt des Knopfs', () => {
    expect(card).toContain('v-if="steps.length"')
    expect(card).toContain('v-else-if="blockers && !blockers.length"')
    expect(card).toContain("if (code === 'account_deletion_blocked') return await loadBlockers()")
  })

  it('holt nach einem halben Erfolg nur den Rest nach', () => {
    expect(card).toContain("if (code === 'account_deletion_incomplete') {\n      isIncomplete.value = true")
    expect(card).toContain('forgetDeviceTraces({ keepSession: true })')
    expect(card).toContain("isIncomplete ? 'Erneut versuchen' : 'Konto löschen'")
  })

  it('steht im Profil und auf der oeffentlichen Seite, dort nur mit Anmeldung', () => {
    expect(read('../pages/profil.vue')).toContain('<AccountDeletionCard')
    expect(read('../pages/konto-loeschen.vue')).toContain('<AccountDeletionCard v-if="isSignedIn"')
    expect(read('../pages/konto-loeschen.vue')).toContain('/anmelden?redirect=/konto-loeschen')
  })

  it('laedt die Rechte neu, wenn die App die Person noch fuer abgemeldet haelt', () => {
    expect(card).toContain('session.value ?? (await refreshSession()).value')
    expect(card.indexOf('refreshSession()')).toBeLessThan(card.indexOf("'/v1/me/account-deletion'"))
  })

  it('ist auch ohne Verein und ohne Anmeldung zu finden', () => {
    expect(read('../pages/onboarding/index.vue')).toContain('to="/konto-loeschen"')
    expect(read('../layouts/auth.vue')).toContain('to="/konto-loeschen"')
  })

  it('bestaetigt das Loeschen auch dann, wenn es auf der oeffentlichen Seite selbst geschah', () => {
    expect(read('../pages/konto-loeschen.vue')).toContain('watch(() => route.query.geloescht, checkSession)')
  })
})
