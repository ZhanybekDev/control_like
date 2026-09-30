import type { ConfigService } from '@nestjs/config';

/**
 * Целое положительное число из окружения. Отсутствие переменной и мусор в
 * ней — ошибка запуска, а не молча подставленное значение: такие числа —
 * решения эксплуатации (лимиты, задержки), и код не должен их угадывать.
 */
export function positiveIntEnv(config: ConfigService, key: string): number {
  const raw = config.getOrThrow<string>(key);
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key}="${raw}" — нужно целое число больше нуля`);
  }
  return value;
}
