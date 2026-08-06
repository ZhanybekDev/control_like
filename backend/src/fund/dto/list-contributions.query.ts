import { Matches } from 'class-validator';

// Период обязателен и проверяется по форме 'YYYY-MM'. Умолчания здесь быть не
// может: без параметра запрос ушёл бы в TypeORM с undefined и упал пятисоткой,
// а подстановка текущего месяца показала бы администратору не тот список.
export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export class ListContributionsQuery {
  @Matches(PERIOD_PATTERN, { message: 'period должен быть в формате YYYY-MM' })
  period: string;
}
