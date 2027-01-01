import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareCardPhoto } from './cardPhoto'

describe('prepareCardPhoto', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('liefert kein Foto mehr, wenn die Person waehrenddessen gegangen ist', async () => {
    const leaving = new AbortController()
    vi.stubGlobal('Image', class { src = ''; naturalWidth = 4; naturalHeight = 4; async decode() { /* schon da */ } })
    // Durchsichtige Pixel: schon freigestellt, das Modell wird nicht gebraucht.
    const context = { drawImage: () => undefined, getImageData: () => ({ data: new Uint8ClampedArray(64) }) }
    const toBlob = (done: (blob: Blob) => void) => { leaving.abort(); done(new Blob(['x'])) }
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context, toBlob }) })
    await expect(prepareCardPhoto(new File(['x'], 'foto.png'), leaving.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
