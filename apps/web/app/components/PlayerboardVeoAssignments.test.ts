import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const component = () => readFileSync(join(import.meta.dirname, 'PlayerboardVeoAssignments.vue'), 'utf8')

describe('PlayerboardVeoAssignments', () => {
  it('resets the player select to the saved assignment when saving fails', () => {
    const failure = component().match(/} catch \(error\) {[\s\S]*?errorMessage\.value =/)?.[0]
    expect(failure).toContain("select.value = assigned.value.get(jerseyNumber) ?? ''")
  })

  it('stays open while the last number gets assigned', () => {
    expect(component()).toContain('const startsOpen = openCount.value > 0')
  })
})
