// Настройки учёта рабочего дня.
//
// Флаги ничего не запрещают: отметка принимается всегда, а подозрительные условия
// только помечаются. Разбор помеченных смен — работа администратора.
//
// Геопозиция из проекта убрана по решению пользователя: приложение её не запрашивает,
// поэтому флагов «без геопозиции», «слабый GPS» и «далеко от офиса» больше нет. Колонки
// checkinLat/Lon/Acc в таблице остались — они nullable и не мешают, а удалять их
// необратимо на случай, если геопозиция вернётся.

export const FLAG_FOREIGN_IP = 'foreign_ip';
export const FLAG_LATE = 'late';
export const FLAG_AUTO_CLOSED = 'auto_closed';
export const FLAG_EDITED = 'edited';

// Порядок фиксирован, чтобы список флагов был предсказуем в тестах и в панели.
export const FLAG_ORDER = [
  FLAG_FOREIGN_IP,
  FLAG_LATE,
  FLAG_AUTO_CLOSED,
  FLAG_EDITED,
] as const;

export type AttendanceFlag = (typeof FLAG_ORDER)[number];

export const FLAG_TITLES: Record<string, string> = {
  [FLAG_FOREIGN_IP]: 'чужой IP',
  [FLAG_LATE]: 'опоздание',
  [FLAG_AUTO_CLOSED]: 'закрыто автоматически',
  [FLAG_EDITED]: 'правил администратор',
};

// Начало рабочего дня по умолчанию: приход позже — флаг late.
export const DEFAULT_WORKDAY_START = '09:00';

// Конец рабочего дня по умолчанию: в это время уходит напоминание «смена ещё открыта».
export const DEFAULT_WORKDAY_END = '18:30';

// Напоминание отметить приход уходит через столько минут после начала дня.
export const CHECKIN_REMINDER_DELAY_MIN = 15;

// Смена, открытая дольше этого, закрывается ночным сценарием.
export const DEFAULT_AUTO_CLOSE_HOURS = 14;

// Минимальная длина отчёта при уходе. «Ок» вместо отчёта обесценивает всю затею.
export const MIN_REPORT_LENGTH = 30;

// Утренний вопрос задаётся только про смены, автозакрытые за последние сутки:
// без этого окна смена без отчёта порождала бы вопрос каждое утро.
export const FOLLOWUP_WINDOW_HOURS = 24;

// Сколько ещё принимается догоняющий ответ после автозакрытия.
export const FOLLOWUP_MAX_AGE_DAYS = 3;

// Кадр приходит из <canvas> как JPEG: проверяем подпись формата, а не доверяем
// content-type, который клиент выставляет сам.
export const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

// Потолок размера кадра. Снимок 1280px с качеством 0.8 весит 200-400 КБ, так что
// восемь мегабайт — это защита от подсунутого файла, а не рабочий предел.
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

// Подпись initData считается свежей столько секунд.
export const INIT_DATA_MAX_AGE_S = 3600;
