import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('Anlassvorschlaege', () => {
  it('protokolliert beim Verwerfen eines Vorschlags nur den Statuscode, nie den FetchError', () => {
    const list = readFileSync(join(import.meta.dirname, 'ContentSuggestionList.vue'), 'utf8')

    // Der FetchError von ofetch enthaelt options.headers.authorization mit dem Bearer-JWT.
    expect(list).not.toContain('console.error(error)')
    expect(list).toContain("'Anlassvorschlag konnte nicht verworfen werden',\n      error instanceof ApiRequestError ? error.statusCode : undefined,")
  })

  it('laedt beim Wechsel der Gruppe neu und verwirft veraltete Laeufe', () => {
    const list = readFileSync(join(import.meta.dirname, 'ContentSuggestionList.vue'), 'utf8')

    expect(list).toContain('useScopedLoad(() => `${props.organizationId}:${props.departmentId}:${props.teamId}`')
    expect(list).toContain('if (!isLatest()) return\n    suggestions.value = response.suggestions')
  })
})
