// specs/011: Die App hat ein Fenster und keine Adressleiste. Fremde Adressen oeffnet deshalb der Browser
// des Geraets, eigene Seiten bleiben hier, auch wenn sie im Web einen neuen Tab bekaemen.
export default defineNuxtPlugin(() => {
  if (!isNativeApp()) return
  const router = useRouter()
  const webBase = webUrl('/').toString()

  function open(href: string) {
    const target = linkTarget(href, window.location.href, webBase)
    if (target.in === 'app') void router.push(target.path)
    else if (target.in === 'browser') void openInBrowser(target.url).catch(() => console.error('Der Browser ließ sich nicht öffnen'))
  }

  const onClick = (event: MouseEvent) => {
    // Auf SVG-Links ist .href kein Text.
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!link || event.button > 1) return
    // Fotos oeffnet die Grossansicht (PhotoSwipe), nicht der Browser.
    if (link.hasAttribute('data-pswp')) return event.preventDefault()
    const href = link.getAttribute('href')!
    // Gewoehnliche eigene Links bleiben beim Router.
    const isPlain = event.button === 0 && link.getAttribute('target') !== '_blank' && !/^https?:/i.test(href)
    if (isPlain && linkTarget(href, window.location.href, webBase).in === 'app') return
    event.preventDefault()
    open(href)
  }
  document.addEventListener('click', onClick, true)
  // Mittlere Maustaste.
  document.addEventListener('auxclick', onClick, true)
  window.open = (url) => {
    if (url) open(String(url))
    return null
  }
})
