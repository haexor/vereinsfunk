import { computed, nextTick, reactive, ref, watch } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { shiftMonth } from '../utils/clubCalendar'
import { useCalendarView } from './useCalendarView'

describe('useCalendarView', () => {
  let route: { query: Record<string, string | undefined> }
  let replaced: Record<string, string | undefined>[]

  beforeEach(() => {
    route = reactive({ query: { monat: '2027-01', andere: 'x' } })
    replaced = []
    for (const [name, value] of Object.entries({ ref, computed, watch })) vi.stubGlobal(name, value)
    vi.stubGlobal('useRoute', () => route)
    // Wie der Router: Die Adresse folgt erst spaeter.
    vi.stubGlobal('useRouter', () => ({ replace: ({ query }: typeof route) => { replaced.push(query) } }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('counts every quick click although the address follows later', () => {
    const { view, show } = useCalendarView(ref('2026-12'))
    for (let click = 0; click < 3; click++) show({ month: shiftMonth(view.value.month, 1) })
    expect(view.value.month).toBe('2027-04')
    expect(replaced.at(-1)).toMatchObject({ monat: '2027-04', andere: 'x' })
  })

  it('follows the address and the current month', async () => {
    const current = ref('2026-12')
    const { view } = useCalendarView(current)
    route.query = {}
    await nextTick()
    expect(view.value.month).toBe('2026-12')
    current.value = '2027-01'
    await nextTick()
    expect(view.value.month).toBe('2027-01')
  })
})
