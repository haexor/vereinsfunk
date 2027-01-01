import { getVersion } from '@tauri-apps/api/app'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import { z } from 'zod'
import { AppVersionSchema } from '@vereinsfunk/contracts'

// specs/011, contracts/native.md: die einzige Stelle, an der die Oberflaeche mit der App-Huelle spricht.
// Im Browser ist isNativeApp() false, und niemand ruft die uebrigen Funktionen auf.

/** Laeuft die Oberflaeche in der installierten App? */
export function isNativeApp(): boolean {
  return isTauri()
}

export const loadDeviceValues = async () => z.record(z.string(), z.string()).parse(await invoke('device_values_load'))
export const setDeviceValue = (key: string, value: string) => invoke<void>('device_value_set', { key, value })
export const removeDeviceValue = (key: string) => invoke<void>('device_value_remove', { key })
export const clearDeviceValues = () => invoke<void>('device_values_clear')

/** Wirft ohne Schluesselspeicher; null, wenn niemand angemeldet war. */
export const readSessionToken = async () => z.string().nullable().parse(await invoke('session_token_read'))
export const writeSessionToken = (token: string) => invoke<void>('session_token_write', { token })
export const clearSessionToken = () => invoke<void>('session_token_clear')

export const nativeAppVersion = async () => AppVersionSchema.shape.minimumVersion.parse(await getVersion())
/** Oeffnet eine Adresse im Browser des Geraets; die Huelle erlaubt nur https, mailto und tel. */
export const openInBrowser = (url: string) => openUrl(url)
