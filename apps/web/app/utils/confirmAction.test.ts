import { describe, expect, it } from 'vitest'
import { confirmAction, pendingConfirm } from './confirmAction'

describe('confirmAction', () => {
  it.each([true, false])('resolves with the choice and closes: %s', async (choice) => {
    const answer = confirmAction({ title: 'Löschen?', action: 'Löschen' })
    expect(pendingConfirm.value).toMatchObject({ title: 'Löschen?', action: 'Löschen' })
    pendingConfirm.value!.settle(choice)
    await expect(answer).resolves.toBe(choice)
    expect(pendingConfirm.value).toBeNull()
  })

  it('declines an open question when the next one is asked', async () => {
    const first = confirmAction({ title: 'Erste', action: 'Löschen' })
    const second = confirmAction({ title: 'Zweite', action: 'Löschen' })
    await expect(first).resolves.toBe(false)
    expect(pendingConfirm.value).toMatchObject({ title: 'Zweite' })
    pendingConfirm.value!.settle(true)
    await expect(second).resolves.toBe(true)
  })
})
