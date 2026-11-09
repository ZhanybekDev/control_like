import { ConflictException, HttpStatus } from '@nestjs/common';

// Машиночитаемая причина в теле 409: интерфейс показывает по ней свой текст на
// языке пользователя, а не серверную русскую строку.
export const CONFLICT_PHONE_TAKEN = 'PHONE_TAKEN';

/**
 * Номер телефона уже записан у другого действующего сотрудника.
 *
 * Номер — ключ входа, а вход пускает только по единственному совпадению среди
 * действующих карточек. Второй такой же номер не сломал бы запись, но запер бы
 * обоих людей на входе, поэтому запись отказывает раньше.
 *
 * Отдельный класс, а не голый `ConflictException`: бот на `/add` отвечает на
 * него про номер, а на прочие конфликты — «уже в списке».
 */
export class PhoneTakenException extends ConflictException {
  constructor() {
    super({
      statusCode: HttpStatus.CONFLICT,
      code: CONFLICT_PHONE_TAKEN,
      message: 'Этот номер уже у другого действующего сотрудника',
    });
  }
}
