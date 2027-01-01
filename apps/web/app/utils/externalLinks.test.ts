import { describe, expect, it } from 'vitest'
import { linkTarget } from './externalLinks'

describe.each([['Linux', 'tauri://localhost/mitglieder'], ['Windows', 'http://tauri.localhost/mitglieder']])('links in the app on %s', (_system, page) => {
  const target = (href: string) => linkTarget(href, page, 'https://verein.example')

  it.each(['https://www.instagram.com/verein', 'mailto:info@verein.example', 'tel:+4930123'])('opens %s in the browser of the device', (href) => {
    expect(target(href)).toEqual({ in: 'browser', url: href })
  })

  it.each(['/app', '/impressum', '/impressum/1', '/datenschutz', '/einwilligung/abc', '/mannschaft/sv/handball/u13'])('opens the public page %s in the browser of the device', (path) => {
    expect(target(path)).toEqual({ in: 'browser', url: `https://verein.example${path}` })
  })

  it.each(['/mitglieder?filter=einwilligung', '/datenschutz/anfragen', '/einwilligungen', '/anmelden', '/konto-loeschen'])('keeps %s in the app', (path) => {
    expect(target(path)).toEqual({ in: 'app', path })
    expect(target(`https://verein.example${path}`)).toEqual({ in: 'app', path })
  })

  it('resolves an anchor and a relative query against the page', () => {
    expect(target('#oben')).toEqual({ in: 'app', path: '/mitglieder#oben' })
    expect(target('?seite=2')).toEqual({ in: 'app', path: '/mitglieder?seite=2' })
  })

  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'http://fremd.example', 'data:text/html,x', 'https://'])('opens %s nowhere', (href) => {
    expect(target(href)).toEqual({ in: 'nowhere' })
  })
})
