import { describe, expect, it } from 'vitest'
import { createGuardedFetch } from '@vereinsfunk/outbound-fetch'
import { OpenAiCompatibleStructuredContentGenerator, createGroundedContentBrief } from './index.js'
import { joinUrlPath } from './providerRequest.js'

describe('joinUrlPath', () => {
  it('appends the path to a base url without a trailing slash', () => {
    expect(joinUrlPath('https://api.openai.com/v1', 'models')).toBe('https://api.openai.com/v1/models')
  })

  it('appends the path to a base url with a trailing slash', () => {
    expect(joinUrlPath('https://api.openai.com/v1/', 'models')).toBe('https://api.openai.com/v1/models')
  })

  it('keeps the query string on the base url instead of swallowing the last path segment', () => {
    // String-Konkatenation ("…/v1?key=abc" + "/") wuerde den "/" hinter das "?" haengen und damit
    // sowohl "v1" als auch den Query-String beim Aufloesen verschlucken.
    expect(joinUrlPath('https://openrouter.ai/api/v1?key=abc', 'models')).toBe('https://openrouter.ai/api/v1/models?key=abc')
  })
})

describe('address check failures', () => {
  const input = {
    brief: createGroundedContentBrief({
      organizationId: '11111111-1111-4111-8111-111111111111', departmentId: '22222222-2222-4222-8222-222222222222',
      presetSlug: 'training', communicationGoal: 'inform', requestedFormats: ['feed_image'],
      sourceMaterial: { facts: { topic: 'Passen' }, observations: [], quotes: [] }, sourceRevision: 1, priority: 40,
    }, []),
    styleProfile: { name: 'Klar', description: 'Kurz', styleRules: { toneTags: ['klar'], catchphrases: [], examples: [], additionalInstructions: '' }, avoidRules: [], doRules: [] },
    model: 'synthetic', baseUrl: 'https://provider.example/v1', apiKey: 'secret', temperature: 0.2, maxOutputTokens: 400,
  }

  it('retries when the provider name cannot be resolved right now', async () => {
    const generator = new OpenAiCompatibleStructuredContentGenerator(createGuardedFetch({ lookupImpl: async () => { throw new Error('getaddrinfo EAI_AGAIN') } }))
    await expect(generator.generateText(input)).rejects.toMatchObject({ errorClass: 'provider_network', retryable: true })
  })

  it('keeps a provider that resolves to an internal address a configuration error', async () => {
    const generator = new OpenAiCompatibleStructuredContentGenerator(createGuardedFetch({ lookupImpl: async () => ['10.0.0.1'] }))
    await expect(generator.generateText(input)).rejects.toMatchObject({ errorClass: 'provider_configuration', retryable: false })
  })
})
