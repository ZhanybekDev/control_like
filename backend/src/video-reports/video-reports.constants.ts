// Настройки видеоотчётов судисполнителей о выездах.

// Цель на день: пять выездов — пять видео. Сдан ли КПД, от неё не зависит —
// день сдан с первого видео, а цель видна числом «N из 5».
export const DAILY_VIDEO_TARGET = 5;

// Длины полей — по колонкам `video_case` и `video_report`.
export const CASE_NUMBER_MAX_LENGTH = 64;
export const REGION_MAX_LENGTH = 100;
export const LOCALITY_MAX_LENGTH = 150;
export const STREET_MAX_LENGTH = 200;

// Сколько живёт сессия записи: 30 секунд съёмки, предпросмотр и загрузка по
// мобильной связи. Дольше — значит, файл сняли не в этой сессии.
export const RECORDING_SESSION_TTL_MS = 10 * 60_000;

// Предел размера загрузки: 30 секунд с камеры при 1 Мбит/с — около 4 МБ,
// запас на телефоны, которые пишут с битрейтом выше заказанного.
export const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;

// Поля формы загрузки: область, район/город, улица, широта, долгота, точность.
export const UPLOAD_MAX_FIELDS = 6;
// Самое длинное поле — улица, 200 знаков кириллицы: 400 байт UTF-8.
export const UPLOAD_MAX_FIELD_BYTES = 1024;

// Постраничный список руководства: 375 судисполнителей × 5 — до двух тысяч
// видео за день, одним ответом с постерами страница их не потянет.
export const ADMIN_PAGE_DEFAULT = 20;
export const ADMIN_PAGE_MAX = 50;

// Карта выездов — все выезды дня одним ответом, без постраничности:
// 375 судисполнителей × 5 — около 1 900 в день, предел с пятикратным запасом.
// Больше — отказ, а не молча обрезанная карта.
export const MAP_POINTS_MAX = 10_000;

// Коды отказов в теле 409 и 422 — интерфейс сверяет с ними строкой.
export const CASE_CLOSED = 'CASE_CLOSED';
export const SESSION_USED = 'SESSION_USED';
export const CASE_OPEN = 'CASE_OPEN';
export const POSITION_REQUIRED = 'POSITION_REQUIRED';
export const MAP_TOO_MANY = 'MAP_TOO_MANY';

// Префикс объектов в MinIO: свой, чтобы уборщик загрузок чата (он смотрит
// только `chat/uploads/`) его не касался.
export const STORAGE_PREFIX = 'video-reports/';

export const VIDEO_CONTENT_TYPE = 'video/mp4';
export const POSTER_CONTENT_TYPE = 'image/jpeg';

// Файлы видео доступны только по сессии и праву — браузеру их не кэшировать:
// снятое право или удалённое видео не должны жить в кэше.
export const MEDIA_CACHE_CONTROL = 'private, no-store';

export const MEDIA_VARIANTS = ['video', 'poster'] as const;
export type MediaVariant = (typeof MEDIA_VARIANTS)[number];

// Управляющие символы в адресе и номере дела: поля однострочные, перевод
// строки в них ломал бы строки на кадре и сводку КПД.
export const NO_CONTROL_CHARS = /^[^\p{Cc}]*$/u;
