import { clearDeviceValues, loadDeviceValues, removeDeviceValue, setDeviceValue } from './nativeApp'

export type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

let appValues: Map<string, string> | null = null
// Nacheinander, sonst koennte ein aelterer Wert den neueren ueberholen.
let writes: Promise<void> = Promise.resolve()

function write(action: () => Promise<void>): Promise<void> {
  writes = writes.then(action).catch(() => {
    // Der Wert gilt dann bis zum Beenden der App.
    console.error('Ein Wert konnte nicht auf dem Gerät gespeichert werden')
  })
  return writes
}

const appStorage: DeviceStorage = {
  get length() { return appValues!.size },
  key: (index) => [...appValues!.keys()][index] ?? null,
  getItem: (key) => appValues!.get(key) ?? null,
  setItem(key, value) {
    appValues!.set(key, value)
    void write(() => setDeviceValue(key, value))
  },
  removeItem(key) {
    if (appValues!.delete(key)) void write(() => removeDeviceValue(key))
  },
}

/** Was auf dem Geraet bleibt: im Browser localStorage, in der App deren Datei (specs/011). Nie fuer Token. */
export function deviceStorage(): DeviceStorage {
  return appValues ? appStorage : globalThis.localStorage
}

/** Beim Start der App, vor allem anderen. */
export async function openDeviceStorage(): Promise<void> {
  appValues = new Map(Object.entries(await loadDeviceValues().catch(() => {
    console.error('Der Speicher auf dem Gerät ließ sich nicht öffnen')
    return {}
  })))
}

export async function clearDeviceStorage(): Promise<void> {
  appValues?.clear()
  await write(clearDeviceValues)
}
