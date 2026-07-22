export const LOGIN_STEPS = [
  'credentials',
  'device',
  'encrypt',
  'authenticate',
  'two_factor',
  'harvest',
  'verify',
] as const;

export type LoginStep = (typeof LOGIN_STEPS)[number];

export type LoginReason =
  | 'no_credentials'
  | 'credentials_unreadable'
  | 'device_failed'
  | 'checkpoint'
  | 'bad_password'
  | 'unknown_user'
  | 'two_factor_unavailable'
  | 'two_factor_failed'
  | 'rate_limited'
  | 'harvest_failed'
  | 'network'
  | 'verify_failed'
  | 'unknown_response';

/**
 * Every reason gets its own message. Nothing falls through to a neighbour: an
 * unrecognised response reported as "wrong password" would send an admin off
 * changing credentials that were fine.
 */
export const LOGIN_REASON_MESSAGE: Record<LoginReason, string> = {
  no_credentials: 'Логин и пароль Instagram не заданы',
  credentials_unreadable:
    'Сохранённые учётные данные не читаются — ключ шифрования изменился. Введите логин и пароль заново',
  device_failed:
    'Instagram не отдал ключ шифрования — вход невозможен, попробуйте позже',
  checkpoint:
    'Instagram требует подтверждения входа. Подтвердите вход в приложении Instagram, затем обновите cookie вручную',
  bad_password: 'Неверный пароль',
  unknown_user: 'Пользователь с таким логином не найден',
  two_factor_unavailable:
    'Аккаунт требует код из SMS или почты — автоматический вход невозможен. Переключите 2FA на приложение-аутентификатор',
  two_factor_failed:
    'Instagram отклонил код 2FA — проверьте ключ 2FA и время на сервере',
  rate_limited:
    'Instagram временно ограничил попытки входа — попробуйте через несколько минут',
  harvest_failed: 'Instagram не вернул полный набор cookie сессии',
  network: 'Не удалось связаться с Instagram',
  verify_failed: 'Вход прошёл, но сессия не подтвердилась',
  unknown_response: 'Неожиданный ответ Instagram',
};

export class InstagramLoginError extends Error {
  constructor(
    readonly reason: LoginReason,
    detail?: string,
  ) {
    super(
      detail
        ? `${LOGIN_REASON_MESSAGE[reason]} (${detail})`
        : LOGIN_REASON_MESSAGE[reason],
    );
    this.name = 'InstagramLoginError';
  }
}

export interface LoginEvent {
  attemptId: string;
  step: LoginStep;
  state: 'running' | 'done' | 'failed';
  /** Present on the terminal event: the resolved username, or the failure. */
  message?: string;
  reason?: LoginReason;
  /** True on the last event of an attempt, so a client knows to close. */
  terminal?: boolean;
}

/**
 * The single attempt slot is taken. Deliberately not an `InstagramLoginError`:
 * that type's reasons describe what Instagram answered, and this is a local
 * concurrency refusal.
 */
export class LoginAlreadyRunningError extends Error {
  constructor() {
    super('Вход в Instagram уже выполняется');
    this.name = 'LoginAlreadyRunningError';
  }
}
