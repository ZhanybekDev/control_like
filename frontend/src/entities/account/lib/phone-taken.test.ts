import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api'
import { isPhoneTakenError } from './phone-taken'

describe('isPhoneTakenError', () => {
  it('should_recognise_the_phone_conflict_by_its_code', () => {
    const error = new ApiError('Этот номер уже у другого действующего сотрудника', 409, {
      statusCode: 409,
      code: 'PHONE_TAKEN',
    })

    expect(isPhoneTakenError(error)).toBe(true)
  })

  it.each([
    ['another conflict', new ApiError('Account "x" already exists', 409, { statusCode: 409 })],
    ['another status', new ApiError('boom', 400, { code: 'PHONE_TAKEN' })],
    ['a plain error', new Error('network')],
    ['nothing', null],
  ])('should_not_mistake_%s_for_it', (_name, error) => {
    expect(isPhoneTakenError(error)).toBe(false)
  })
})
