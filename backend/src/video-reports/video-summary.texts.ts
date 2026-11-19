// Тексты, которые становятся ДАННЫМИ: сводка видео в записи КПД и надпись на
// кадре. Они на одном языке, как текст КПД, который пишет сам человек, и
// поэтому живут здесь, а не в каталогах сообщений по языку читателя
// (`kpd/kpd.texts.ts` + `common/i18n/kpd.ky.ts`).

export const summaryTitle = (count: number, target: number): string =>
  `Видеоотчёт о выездах: ${count} из ${target}`;

export const summaryLine = (
  time: string,
  caseNumber: string,
  address: string,
): string => `${time} — дело №${caseNumber}, ${address}`;

// Заголовок текстового КПД, написанного в тот же день до первого видео: он
// остаётся под сводкой и не теряется при пересчётах.
export const EARLIER_REPORT_HEADER = 'Ранее написанный КПД:';

export const overlayCase = (caseNumber: string): string =>
  `Дело №${caseNumber}`;
