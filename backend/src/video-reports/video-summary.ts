import { APP_TIME_ZONE, timeInZone } from '../common/time.constants';
import * as texts from './video-summary.texts';

/** Что о выезде попадает в сводку КПД и на кадр. */
export interface TripFacts {
  startedAt: Date;
  caseNumber: string;
  region: string;
  locality: string;
  street: string;
}

const EARLIER_REPORT_SEPARATOR = `\n\n${texts.EARLIER_REPORT_HEADER}\n`;

export function addressOf(
  trip: Pick<TripFacts, 'region' | 'locality' | 'street'>,
): string {
  return [trip.region, trip.locality, trip.street].join(', ');
}

/**
 * Текст КПД судисполнителя за день: «N из цели» и строка на каждый выезд по
 * времени старта. Это проекция видео в `daily_report` — по ней лента КПД,
 * «не сдали» и напоминания работают как с текстовым отчётом.
 */
export function summaryText(trips: TripFacts[], target: number): string {
  const ordered = [...trips].sort(
    (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
  );
  return [
    texts.summaryTitle(ordered.length, target),
    ...ordered.map((trip) =>
      texts.summaryLine(
        timeInZone(trip.startedAt, APP_TIME_ZONE),
        trip.caseNumber,
        addressOf(trip),
      ),
    ),
  ].join('\n');
}

/**
 * Сводка с текстовым КПД, написанным в тот же день до первого видео.
 *
 * Переходный день: человек успел написать отчёт текстом, а потом снял выезд.
 * Затереть его текст сводкой значило бы потерять написанное.
 */
export function withEarlierReport(
  summary: string,
  earlier: string | null,
): string {
  return earlier === null
    ? summary
    : `${summary}${EARLIER_REPORT_SEPARATOR}${earlier}`;
}

/**
 * Ранее написанный КПД из сводки, собранной `withEarlierReport`, или `null`.
 *
 * Разделитель находится однозначно: строки сводки собраны из полей без
 * переводов строк (их отбивает DTO), так что пустая строка с заголовком в них
 * появиться не может.
 */
export function earlierReportOf(summaryWithEarlier: string): string | null {
  const at = summaryWithEarlier.indexOf(EARLIER_REPORT_SEPARATOR);
  return at === -1
    ? null
    : summaryWithEarlier.slice(at + EARLIER_REPORT_SEPARATOR.length);
}

/** Строки надписи на кадре: адрес, дело и время старта в зоне приложения. */
export function overlayLines(trip: TripFacts): string[] {
  return [
    addressOf(trip),
    texts.overlayCase(trip.caseNumber),
    dateTimeInAppZone(trip.startedAt),
  ];
}

/** «18.11.2026 14:05:33» в зоне приложения. */
export function dateTimeInAppZone(moment: Date): string {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')} ${part('hour')}:${part('minute')}:${part('second')}`;
}
