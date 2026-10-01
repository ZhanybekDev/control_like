import { afterEach, describe, expect, it, vi } from 'vitest'
import { uuidV4 } from './uuid'

// Бэкенд принимает clientId через `@IsUUID()` в колонку типа uuid.
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuidV4', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should return a lowercase RFC 9562 version 4 UUID', () => {
    for (let i = 0; i < 100; i += 1) {
      expect(uuidV4()).toMatch(UUID_V4_REGEX)
    }
  })

  it('should return a different id on every call', () => {
    const ids = new Set(Array.from({ length: 1000 }, uuidV4))
    expect(ids.size).toBe(1000)
  })

  it('should set version and variant bits even when random bytes are all ones', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(0xff),
    })
    expect(uuidV4()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })

  it('should work without crypto.randomUUID, as in an insecure context', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => bytes.fill(0),
    })
    expect(uuidV4()).toBe('00000000-0000-4000-8000-000000000000')
  })
})
