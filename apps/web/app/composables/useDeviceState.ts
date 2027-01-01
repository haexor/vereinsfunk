import type { CookieOptions } from '#app'
import type { Ref } from 'vue'
import { deviceStorage } from '../utils/deviceStorage'
import { isNativeApp } from '../utils/nativeApp'

function readStored(key: string): unknown {
  try {
    return JSON.parse(deviceStorage().getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/**
 * Ein kleiner Wert, den das Geraet behaelt: im Browser ein Cookie, damit der Server ihn kennt; in der App
 * ihre Datei, denn dort gehen Cookies verloren (specs/011). Der Inhalt ist ungeprueft, die Aufrufer
 * validieren ihn.
 */
export function useDeviceState<T>(key: string, cookie: Pick<CookieOptions, 'sameSite' | 'maxAge'> = {}): Ref<T | null> {
  if (!isNativeApp()) return useCookie<T | null>(key, { default: () => null, ...cookie })
  const state = useState<T | null>(`device:${key}`, () => readStored(key) as T | null)
  return computed({
    get: () => state.value,
    set(value) {
      state.value = value
      if (value === null) deviceStorage().removeItem(key)
      else deviceStorage().setItem(key, JSON.stringify(value))
    },
  })
}
