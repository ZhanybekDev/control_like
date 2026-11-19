import { describe, expect, it } from 'vitest'
import { ApiError } from './client'
import { conflictCode, hasConflictCode, rejectionCode } from './conflict-code'

describe('hasConflictCode', () => {
  it('should_recognise_the_conflict_by_its_code', () => {
    const error = new ApiError('Логин "v_tg" уже занят', 409, {
      statusCode: 409,
      code: 'LOGIN_TAKEN',
    })

    expect(hasConflictCode(error, 'LOGIN_TAKEN')).toBe(true)
  })

  it.each([
    ['a conflict without a code', new ApiError('Account "x" already exists', 409, { statusCode: 409 })],
    ['a conflict with another code', new ApiError('phone', 409, { statusCode: 409, code: 'PHONE_TAKEN' })],
    ['a conflict with a text body', new ApiError('boom', 409, '<html>')],
    ['another status', new ApiError('boom', 400, { code: 'LOGIN_TAKEN' })],
    ['a plain error', new Error('network')],
    ['nothing', null],
  ])('should_not_mistake_%s_for_it', (_name, error) => {
    expect(hasConflictCode(error, 'LOGIN_TAKEN')).toBe(false)
  })
})

describe('conflictCode', () => {
  it('should_return_the_code_of_a_409', () => {
    const error = new ApiError('taken', 409, { statusCode: 409, code: 'INSTAGRAM_TAKEN' })

    expect(conflictCode(error)).toBe('INSTAGRAM_TAKEN')
  })

  it.each([
    ['a conflict without a code', new ApiError('x', 409, { statusCode: 409 })],
    ['a non-string code', new ApiError('x', 409, { code: 42 })],
    ['another status', new ApiError('x', 400, { code: 'INSTAGRAM_TAKEN' })],
    ['a plain error', new Error('network')],
  ])('should_return_null_for_%s', (_name, error) => {
    expect(conflictCode(error)).toBeNull()
  })
})

describe('rejectionCode', () => {
  it('should_return_the_code_of_a_refusal_with_the_given_status', () => {
    const error = new ApiError('too many', 422, { statusCode: 422, code: 'MAP_TOO_MANY' })

    expect(rejectionCode(error, 422)).toBe('MAP_TOO_MANY')
  })

  it.each([
    ['a refusal with another status', new ApiError('x', 409, { code: 'MAP_TOO_MANY' }), 422],
    ['a refusal without a code', new ApiError('x', 422, { statusCode: 422 }), 422],
    ['a non-string code', new ApiError('x', 422, { code: 7 }), 422],
    ['a plain error', new Error('network'), 422],
  ])('should_return_null_for_%s', (_name, error, status) => {
    expect(rejectionCode(error, status)).toBeNull()
  })
})
