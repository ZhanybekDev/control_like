import {
  FLAG_FOREIGN_IP,
  FLAG_LATE,
  FLAG_ORDER,
  FLAG_TITLES,
} from './attendance.constants';

export interface CheckinFacts {
  ip: string | null;
  /** Местное время отметки как 'ЧЧ:ММ' — сравнение строк работает при нулевом padding. */
  localTime: string;
}

export interface OfficeRules {
  ip: string | null;
  workdayStart: string;
}

/**
 * Флаги для отметки прихода.
 *
 * Ни один флаг ничего не запрещает: отметка принимается всегда. Геопозиция не
 * собирается вовсе, поэтому проверок по расстоянию и точности GPS здесь нет.
 */
export function computeCheckinFlags(
  facts: CheckinFacts,
  office: OfficeRules,
): string[] {
  const found = new Set<string>();

  if (office.ip !== null && facts.ip !== office.ip) {
    // Неопределимый адрес (null) — это не «офисный»: подтверждения нет, значит флаг
    // ставится. Иначе отметка выглядела бы проверенной без проверки.
    found.add(FLAG_FOREIGN_IP);
  }

  if (facts.localTime > office.workdayStart) {
    found.add(FLAG_LATE);
  }

  return FLAG_ORDER.filter((flag) => found.has(flag));
}

export function describeFlags(flags: string[]): string {
  return flags.map((flag) => FLAG_TITLES[flag] ?? flag).join(', ');
}
