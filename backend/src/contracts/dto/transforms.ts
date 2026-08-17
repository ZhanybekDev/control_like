/**
 * Пустая строка из формы означает «поле не заполнено», а не значение.
 *
 * Без этого в базе появились бы два представления одного состояния — `''` и
 * `null`, — и каждая проверка «номер задан?» стала бы зависеть от того, через
 * какую форму строка приехала.
 */
export const emptyToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
