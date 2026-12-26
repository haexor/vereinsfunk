import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const page = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')

// Beide Funde haengen daran, welcher Teil der Seite wann sichtbar ist -- ohne Seiten-Mount nur im
// Quelltext festzuhalten, dieselbe Bauart wie targetPlatformDefaults.test.ts.
describe('Sichtbarkeit je Zustand', () => {
  it('blendet die Einzelfotos aus, solange ein zusammengefuegtes Foto angehaengt ist', () => {
    // Die Liste schreibt mediaAssetIds bei jeder Aenderung aus ihren eigenen Slots neu und verwarf
    // damit das zusammengefuegte Foto, waehrend dessen Vorschau stehen blieb.
    expect(page('../components/PostComposer.vue')).toContain('<PhotoAttachmentList v-if="!composedPhotoPreview && additionalMediaAssetIds.length < 10"')
  })

  it('zeigt den Hinweis auf das bereinigte Logo im Schritt nach dem Speichern', () => {
    // saveBranding() wechselt sofort in Schritt 4; der Hinweis stand nur in Schritt 3.
    const lastStep = page('onboarding/index.vue').split('<!-- Schritt 4')[1]
    expect(lastStep).toContain('v-if="logoSanitizedNotice"')
  })
})
