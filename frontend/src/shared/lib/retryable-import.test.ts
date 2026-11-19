import { describe, expect, it, vi } from 'vitest'
import { retryableImport } from './retryable-import'

describe('retryableImport', () => {
  it('should_share_one_promise_and_load_once', async () => {
    const importer = vi.fn(async () => 'module')
    const module = retryableImport(importer)

    const first = module.load()
    expect(module.load()).toBe(first)
    await expect(first).resolves.toBe('module')
    module.reset()
    expect(module.load()).toBe(first)
    expect(importer).toHaveBeenCalledTimes(1)
  })

  // Провал не перезапускается сам — иначе повторные рендеры грузили бы
  // упавший чанк по кругу; заново — только после явного сброса.
  it('should_keep_a_failure_until_reset_and_load_again_after_it', async () => {
    const importer = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('chunk'))
      .mockResolvedValue('module')
    const module = retryableImport(importer)

    const failed = module.load()
    await expect(failed).rejects.toThrow('chunk')
    expect(module.load()).toBe(failed)
    expect(importer).toHaveBeenCalledTimes(1)

    module.reset()
    await expect(module.load()).resolves.toBe('module')
    expect(importer).toHaveBeenCalledTimes(2)
  })
})
