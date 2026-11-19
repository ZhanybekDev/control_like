// Сообщения об ошибках видеоотчётов. Сайт показывает их как есть, кроме
// отказов с кодом: те интерфейс узнаёт по коду (`CASE_CLOSED`, `SESSION_USED`,
// `CASE_OPEN`, `POSITION_REQUIRED`, `MAP_TOO_MANY`) и пишет своим текстом на
// языке пользователя.

export const NOT_A_BAILIFF =
  'Видеоотчёты о выездах сдают судисполнители. По вашей должности КПД пишется текстом.';

export const EMPTY_CASE_NUMBER = 'Укажите номер дела.';

export const caseNumberTooLong = (max: number): string =>
  `Номер дела длиннее ${max} символов.`;

export const CASE_CLOSED = 'Дело закрыто — по нему видео не принимаются.';

export const SESSION_INVALID =
  'Запись не относится к вашей сессии. Начните запись заново.';

export const SESSION_EXPIRED =
  'С начала записи прошло слишком много времени. Снимите видео заново.';

export const SESSION_USED = 'Это видео уже отправлено.';

export const UNKNOWN_REGION = 'Выберите область из списка.';

export const POSITION_REQUIRED =
  'Без геопозиции видеоотчёт не принимается. Разрешите сайту доступ к геопозиции и запишите выезд заново.';

export const NO_FILE = 'Видео не приложено.';

export const NOT_A_VIDEO_FILE = 'Это не видео или файл повреждён.';

export const NO_VIDEO_TRACK = 'В файле нет видео.';

export const tooLong = (maxSeconds: number): string =>
  `Видео длиннее ${maxSeconds} секунд — запишите выезд заново.`;

// ffmpeg не справился с файлом. Подробности — в логе сервера: человеку они
// ничего не скажут, а наружу отдавать stderr и пути незачем.
export const TRANSCODE_FAILED =
  'Не удалось обработать видео — запишите выезд заново.';

export const DURATION_UNKNOWN =
  'Не удалось определить длительность видео — запишите выезд заново.';

export const REPORT_NOT_FOUND = 'Видеоотчёт не найден.';

export const MEDIA_DELETED = 'Видео удалено.';

export const CASE_NOT_FOUND = 'Дело не найдено.';

export const CASE_OPEN =
  'Видео можно удалить только у закрытого дела. Сначала закройте дело.';

export const mapTooMany = (max: number): string =>
  `За день больше ${max} выездов — карта их не покажет. Сузьте выборку по ПССИ или номеру дела.`;
