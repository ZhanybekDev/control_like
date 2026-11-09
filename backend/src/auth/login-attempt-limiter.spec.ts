import { HttpException, HttpStatus } from '@nestjs/common';
import {
  LOGIN_FAILURE_WINDOW_MS,
  LOGIN_MAX_FAILURES,
  LOGIN_RATE_LIMITED,
  LoginAttemptLimiter,
  TOO_MANY_LOGIN_ATTEMPTS_MESSAGE,
} from './login-attempt-limiter';

const PHONE = '+996509311322';
const OTHER = '+996700111222';
const START = new Date('2026-11-08T08:00:00Z');
const later = (ms: number): Date => new Date(START.getTime() + ms);

describe('LoginAttemptLimiter', () => {
  let limiter: LoginAttemptLimiter;

  beforeEach(() => {
    limiter = new LoginAttemptLimiter();
  });

  const consumeTimes = (
    phone: string,
    times: number,
    at: Date = START,
  ): void => {
    for (let attempt = 0; attempt < times; attempt += 1) {
      limiter.consume(phone, at);
    }
  };

  const consumeError = (phone: string, at: Date): unknown => {
    try {
      limiter.consume(phone, at);
      return null;
    } catch (error) {
      return error;
    }
  };

  it('should_let_the_first_ten_attempts_through', () => {
    expect(() => consumeTimes(PHONE, LOGIN_MAX_FAILURES)).not.toThrow();
  });

  it('should_answer_429_with_a_code_and_the_message_on_the_eleventh_attempt', () => {
    consumeTimes(PHONE, LOGIN_MAX_FAILURES);

    const error = consumeError(PHONE, START);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    expect((error as HttpException).getResponse()).toEqual({
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code: LOGIN_RATE_LIMITED,
      message: TOO_MANY_LOGIN_ATTEMPTS_MESSAGE,
    });
  });

  // Отказ не засчитывается как ещё одна попытка: окно не продлевается.
  it('should_stay_blocked_until_the_end_of_the_window', () => {
    consumeTimes(PHONE, LOGIN_MAX_FAILURES);

    expect(
      consumeError(PHONE, later(LOGIN_FAILURE_WINDOW_MS - 1)),
    ).toBeInstanceOf(HttpException);
    expect(consumeError(PHONE, later(LOGIN_FAILURE_WINDOW_MS))).toBeNull();
  });

  it('should_count_each_phone_separately', () => {
    consumeTimes(PHONE, LOGIN_MAX_FAILURES);

    expect(consumeError(OTHER, START)).toBeNull();
  });

  it('should_reset_the_counter_on_success', () => {
    consumeTimes(PHONE, LOGIN_MAX_FAILURES);
    limiter.recordSuccess(PHONE);

    expect(() => consumeTimes(PHONE, LOGIN_MAX_FAILURES)).not.toThrow();
  });

  it('should_start_a_new_window_after_the_old_one_expired', () => {
    consumeTimes(PHONE, LOGIN_MAX_FAILURES);

    expect(() =>
      consumeTimes(PHONE, LOGIN_MAX_FAILURES, later(LOGIN_FAILURE_WINDOW_MS)),
    ).not.toThrow();
    expect(consumeError(PHONE, later(LOGIN_FAILURE_WINDOW_MS))).toBeInstanceOf(
      HttpException,
    );
  });

  // Перебор чужих номеров не должен растить карту без предела.
  it('should_evict_expired_windows_on_every_attempt', () => {
    for (let index = 0; index < 50; index += 1) {
      limiter.consume(`+996700${String(index).padStart(6, '0')}`, START);
    }
    expect(limiter.trackedCount).toBe(50);

    limiter.consume(PHONE, later(LOGIN_FAILURE_WINDOW_MS));

    expect(limiter.trackedCount).toBe(1);
  });
});
