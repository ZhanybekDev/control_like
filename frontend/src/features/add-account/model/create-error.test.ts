import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api'
import { createAccountErrorText } from './create-error'

describe('createAccountErrorText', () => {
  it('should_say_the_phone_is_taken_on_PHONE_TAKEN', () => {
    const error = new ApiError('phone', 409, { statusCode: 409, code: 'PHONE_TAKEN' })

    expect(createAccountErrorText(error)).toEqual({ kind: 'key', key: 'fields.phoneTaken' })
  })

  // Ключ входа занят чужим Telegram-хэндлом: карточки с этим Instagram-логином
  // нет, и «уже есть в списке» ввело бы администратора в заблуждение.
  it('should_say_the_login_is_taken_on_LOGIN_TAKEN_not_already_listed', () => {
    const error = new ApiError('Логин "v_tg" уже занят', 409, {
      statusCode: 409,
      code: 'LOGIN_TAKEN',
    })

    expect(createAccountErrorText(error)).toEqual({ kind: 'key', key: 'fields.loginTaken' })
  })

  it('should_say_already_listed_on_a_conflict_without_a_code', () => {
    const error = new ApiError('Account "x" already exists', 409, { statusCode: 409 })

    expect(createAccountErrorText(error)).toEqual({ kind: 'key', key: 'accounts.add.duplicate' })
  })

  it('should_show_any_other_error_as_is', () => {
    expect(createAccountErrorText(new ApiError('boom', 500, null))).toEqual({
      kind: 'raw',
      message: 'boom',
    })
  })
})
