import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api'
import { directorTakenBy, isLoginTakenError, isPhoneTakenError } from './taken-errors'

const conflict = (code: string) => new ApiError(code, 409, { statusCode: 409, code })

describe('isPhoneTakenError / isLoginTakenError', () => {
  it('should_recognise_each_conflict_by_its_own_code', () => {
    expect(isPhoneTakenError(conflict('PHONE_TAKEN'))).toBe(true)
    expect(isLoginTakenError(conflict('LOGIN_TAKEN'))).toBe(true)
  })

  it('should_not_mistake_one_conflict_for_the_other', () => {
    expect(isPhoneTakenError(conflict('LOGIN_TAKEN'))).toBe(false)
    expect(isLoginTakenError(conflict('PHONE_TAKEN'))).toBe(false)
  })

  it('should_not_mistake_a_code_less_conflict_for_either', () => {
    const error = new ApiError('Account "x" already exists', 409, { statusCode: 409 })

    expect(isPhoneTakenError(error)).toBe(false)
    expect(isLoginTakenError(error)).toBe(false)
  })
})

describe('directorTakenBy', () => {
  it('should_name_the_current_director', () => {
    const error = new ApiError('Директор может быть только один', 409, {
      statusCode: 409,
      code: 'DIRECTOR_TAKEN',
      holder: 'Асанов Асан',
    })

    expect(directorTakenBy(error)).toBe('Асанов Асан')
  })

  it('should_ignore_other_conflicts', () => {
    expect(directorTakenBy(conflict('PHONE_TAKEN'))).toBeNull()
    expect(directorTakenBy(new Error('boom'))).toBeNull()
  })
})
