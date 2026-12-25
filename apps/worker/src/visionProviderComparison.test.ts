import type { WorkerEnvironment } from '@vereinsfunk/config'
import { OutboundFetchError } from '@vereinsfunk/outbound-fetch'
import { describe, expect, it, vi } from 'vitest'
import { VisionProviderComparisonExecutor, type VisionProviderComparisonRepository } from './visionProviderComparison.js'

describe('VisionProviderComparisonExecutor', () => {
  it.each([
    ['blocked_url', 'blocked_url'],
    ['request_failed', 'website_unreachable'],
  ] as const)('records a %s renderer failure as %s', async (reason, expected) => {
    const repository: VisionProviderComparisonRepository = {
      claimPendingRun: vi.fn().mockResolvedValue({ id: 'run-1', websiteUrl: 'https://verein.example.org/' }),
      listActiveVisionProviders: vi.fn().mockResolvedValue([{ id: 'provider-1', label: 'Test', protocol: 'openai', base_url: 'https://provider.example/v1', model: 'synthetic', api_key_ciphertext: '', key_version: 'v1' }]),
      uploadStagedLogo: vi.fn(),
      markSucceeded: vi.fn(),
      markFailed: vi.fn().mockResolvedValue(undefined),
    }
    const renderer = { render: vi.fn().mockRejectedValue(new OutboundFetchError(reason, 'failed')) }
    await new VisionProviderComparisonExecutor({} as WorkerEnvironment, repository, renderer).runOnce()
    expect(repository.markFailed).toHaveBeenCalledWith('run-1', expected)
  })
})
