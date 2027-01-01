import { clearDeviceValues, loadDeviceValues, removeDeviceValue, setDeviceValue } from './nativeApp'

export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const CLEAR_PENDING = 'vf-device-clear-pending'
let appValues: Map<string, string> | null = null
let loadFailed = false
// Nacheinander, sonst koennte ein aelterer Wert den neueren ueberholen.
let writes: Promise<void> = Promise.resolve()

function write(action: () => Promise<void>): Promise<void> {
  const current = writes.then(action)
  writes = current.catch(() => {
    // Der Wert gilt dann bis zum Beenden der App.
    console.error('Ein Wert konnte nicht auf dem Gerät gespeichert werden')
  })
  return current
}

const appStorage: DeviceStorage = {
  get length() { return appValues!.size },
  key: (index) => [...appValues!.keys()][index] ?? null,
  getItem: (key) => appValues!.get(key) ?? null,
  setItem(key, value) {
    appValues!.set(key, value)
    void write(() => setDeviceValue(key, value)).catch(() => undefined)
  },
  removeItem(key) {
    if (appValues!.delete(key)) void write(() => removeDeviceValue(key)).catch(() => undefined)
  },
}

/** Was auf dem Geraet bleibt: im Browser localStorage, in der App deren Datei (specs/011). Nie fuer Token. */
export function deviceStorage(): DeviceStorage {
  return appValues ? appStorage : globalThis.localStorage
}

/** Beim Start der App, vor allem anderen. */
export async function openDeviceStorage(): Promise<void> {
  loadFailed = false
  if (globalThis.localStorage.getItem(CLEAR_PENDING)) {
    try {
      await clearDeviceValues()
      globalThis.localStorage.removeItem(CLEAR_PENDING)
    } catch {
      console.error('Die Bereinigung des Gerätespeichers steht noch aus')
      loadFailed = true
      appValues = new Map()
      return
    }
  }
  try {
    appValues = new Map(Object.entries(await loadDeviceValues()))
  } catch {
    console.error('Der Speicher auf dem Gerät ließ sich nicht öffnen')
    loadFailed = true
    appValues = new Map()
  }
}

export async function clearDeviceStorage(): Promise<void> {
  globalThis.localStorage.setItem(CLEAR_PENDING, '1')
  appValues?.clear()
  loadFailed = false
  await write(clearDeviceValues)
  globalThis.localStorage.removeItem(CLEAR_PENDING)
}

/** Ein Ladefehler bedeutet, dass ein ungesicherter Entwurf noch verborgen sein kann. */
export function deviceStorageLoadFailed(): boolean {
  return loadFailed
}
