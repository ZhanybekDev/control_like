// Fixed option lists of the questionnaire. Unlike город/должность — which are
// editable `config_option` picklists — these are part of the questions
// themselves, so they live in code and are mirrored by the frontend.
//
// Values are stored verbatim in `cv_application.answers`. Editing a label here
// does not rewrite already-submitted answers, so prefer adding over renaming.

// «Пол» — the one closed question among the personnel-record fields. The rest
// are free text on purpose: a личный листок must be answerable with «не имею».
export const CV_GENDERS = ['male', 'female'] as const;
export type CvGender = (typeof CV_GENDERS)[number];

// «4.2. Какие задачи вам нравится выполнять больше всего?»
export const CV_FAVOURITE_TASKS = [
  'Организация людей',
  'Анализ информации',
  'Переговоры, продажи',
  'Работа с клиентами',
  'Обучение',
  'Разработка решений',
  'Управление, построение процессов',
] as const;

// «4.4. Что вам не нравилось на предыдущей работе (или учёбе)?»
export const CV_DISLIKES = [
  'Низкая зарплата',
  'Неудовлетворительный психологический климат в коллективе',
  'Невысокий уровень организации дела',
  'Сложные отношения с руководством',
  'Нет перспективы должностного роста',
  'Чрезмерно высокие требования руководства',
  'Сверхурочная работа',
  'Нет чувства «хозяина положения» на рабочем месте',
] as const;

// «Раздел 6. Самооценка» — every trait must be scored.
export const CV_SELF_RATING_TRAITS = [
  'Ответственность',
  'Стрессоустойчивость',
  'Обучаемость',
  'Коммуникабельность',
  'Организованность',
  'Лидерство',
] as const;

export const CV_SELF_RATING_MIN = 1;
export const CV_SELF_RATING_MAX = 5;

// «Знание языков» — the 1–5 column of the languages table.
export const CV_LANGUAGE_LEVEL_MIN = 1;
export const CV_LANGUAGE_LEVEL_MAX = 5;

// «Есть ли судимость у ваших близких родственников?» — asked as a closed
// question so the answer is comparable across candidates. 'unknown' is a real
// answer, not a missing one: a candidate may genuinely not know.
export const CV_RELATIVE_CONVICTION_ANSWERS = ['no', 'yes', 'unknown'] as const;
export type CvRelativeConvictionAnswer =
  (typeof CV_RELATIVE_CONVICTION_ANSWERS)[number];

// Documents a candidate may attach. Fixed set: each maps to one upload slot in
// the form and one row per application in `cv_document`.
export const CV_DOCUMENT_KINDS = [
  'diploma',
  'criminalRecord',
  'narcology',
] as const;
export type CvDocumentKind = (typeof CV_DOCUMENT_KINDS)[number];

// Accepted attachment formats and size. PDFs dominate for справки, images for
// photographed diplomas.
export const CV_DOCUMENT_MIME = /^(image\/(jpeg|png|webp)|application\/pdf)$/;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
