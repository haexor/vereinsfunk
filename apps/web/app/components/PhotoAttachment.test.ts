import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const component = readFileSync(join(import.meta.dirname, 'PhotoAttachment.vue'), 'utf8')

describe('PhotoAttachment', () => {
  it('reloads consents whenever the consent picker opens', () => {
    expect(component).toContain('@update:open="(open: boolean) => { if (open) void loadConsents() }"')
  })

  it('names the person a consent belongs to', () => {
    expect(component).toContain("row.personName ?? row.signerName ?? 'Unbenannt'")
  })

  it('takes the upload result from the shared upload flow instead of re-reading media_assets', () => {
    expect(component).toContain('uploadMediaAsset(api')
    expect(component).not.toContain(".from('media_assets')")
  })

  // Sonst ersetzt ein vorhandenes Bild den Platz, waehrend dort gerade ein neues Foto zugeschnitten wird.
  it('counts as started while a new photo is open in the editor', () => {
    expect(component).toContain("watch([phase, pendingEditorFile], () => { emit('started', pendingEditorFile.value !== null || (phase.value !== 'idle' && phase.value !== 'failed')) })")
  })
})
