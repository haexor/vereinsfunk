// Adressen stehen fest im Paket: Sie landen in der Oberflaeche und in der CSP (specs/011, contracts/native.md).
const REQUIRED = ['NUXT_PUBLIC_API_BASE', 'NUXT_PUBLIC_SUPABASE_URL', 'NUXT_PUBLIC_SUPABASE_ANON_KEY', 'NUXT_PUBLIC_WEB_BASE_URL']

function origin(name, value) {
  const url = URL.parse(value)
  if (!url || !['https:', 'http:'].includes(url.protocol)) throw new Error(`${name} ist keine Web-Adresse`)
  return url.origin
}

/** Umgebung und Tauri-Konfiguration fuer einen Build. Wirft, wenn eine Adresse fehlt. */
export function buildSettings(environment) {
  const missing = REQUIRED.filter((name) => !environment[name])
  if (missing.length) throw new Error(`Es fehlt: ${missing.join(', ')}`)
  const api = origin('NUXT_PUBLIC_API_BASE', environment.NUXT_PUBLIC_API_BASE)
  const supabase = origin('NUXT_PUBLIC_SUPABASE_URL', environment.NUXT_PUBLIC_SUPABASE_URL)
  origin('NUXT_PUBLIC_WEB_BASE_URL', environment.NUXT_PUBLIC_WEB_BASE_URL)
  const matchspace = environment.MATCHSPACE_URL ? [origin('MATCHSPACE_URL', environment.MATCHSPACE_URL)] : []
  return {
    environment: { ...environment, VEREINSFUNK_APP_BUILD: 'true', SKIP_TYPECHECK: 'true' },
    config: {
      app: {
        security: {
          csp: {
            'default-src': "'self'",
            // WebAssembly und Worker braucht die Spielansicht.
            'script-src': "'self' 'wasm-unsafe-eval'",
            'worker-src': "'self' blob:",
            'style-src': "'self' 'unsafe-inline'",
            // Hochgeladene Vereinsschriften kommen signiert aus Supabase.
            'font-src': ["'self'", 'data:', supabase].join(' '),
            // blob: auch hier, weil Three.js Texturen per fetch aus einer Blob-Adresse laedt.
            'connect-src': ["'self'", 'ipc:', 'http://ipc.localhost', 'blob:', 'data:', api, supabase, ...matchspace].join(' '),
            'img-src': ["'self'", 'blob:', 'data:', supabase, ...matchspace].join(' '),
            'media-src': ["'self'", 'blob:', supabase].join(' '),
            'object-src': "'none'",
            'base-uri': "'self'",
            'form-action': "'none'",
            'frame-src': "'none'",
          },
          // Sonst setzt Tauri hier eine Nonce, und style-Attribute aus Vue waeren gesperrt.
          dangerousDisableAssetCspModification: ['style-src'],
        },
      },
    },
  }
}

/** Die Parameter eines Builds (auch `ios build`, `android build`) mit der Konfiguration, sonst null. */
export function withBuildConfig(parameters, file) {
  let commandStart = 0
  while (['--verbose', '-v'].includes(parameters[commandStart])) commandStart++
  const command = parameters.slice(commandStart)
  const length = command[0] === 'build' ? 1 : ['ios', 'android'].includes(command[0]) && command[1] === 'build' ? 2 : 0
  const insertAt = commandStart + length
  return length ? [...parameters.slice(0, insertAt), '--config', file, ...parameters.slice(insertAt)] : null
}
