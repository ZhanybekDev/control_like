import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import { ApiError } from './client'
import { requestFailureText } from './failure-text'

const t = ((key: string, options?: { status?: number }) =>
  options?.status === undefined ? key : `${key}:${options.status}`) as TFunction

describe('requestFailureText', () => {
  it('shows the reason the server gave', () => {
    const error = new ApiError('Слишком коротко', 400, { message: 'Слишком коротко' })
    expect(requestFailureText(error, t)).toBe('Слишком коротко')
  })

  it('says the connection dropped when there was no response at all', () => {
    expect(requestFailureText(new TypeError('Failed to fetch'), t)).toBe('common.noAnswer')
  })

  it('says the server is down on a 5xx instead of its technical text', () => {
    const error = new ApiError('Request failed with status 502', 502, '<html>')
    expect(requestFailureText(error, t)).toBe('common.serverSilent')
  })

  it('names the status in the interface language when the server said nothing', () => {
    const error = new ApiError('Request failed with status 404', 404, null)
    expect(requestFailureText(error, t)).toBe('common.requestFailed:404')
  })
})
