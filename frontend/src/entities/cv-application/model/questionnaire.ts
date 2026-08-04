// Fixed option lists of the questionnaire, mirroring
// backend/src/cv-applications/cv-questionnaire.constants.ts. The two are separate
// deploys with no shared code, so the backend re-validates every value — these
// copies drive the UI, not the security boundary.
//
// Values are stored verbatim, so prefer adding an option over renaming one.

export const CV_FAVOURITE_TASKS = [
  'Организация людей',
  'Анализ информации',
  'Переговоры, продажи',
  'Работа с клиентами',
  'Обучение',
  'Разработка решений',
  'Управление, построение процессов',
] as const

export const CV_DISLIKES = [
  'Низкая зарплата',
  'Неудовлетворительный психологический климат в коллективе',
  'Невысокий уровень организации дела',
  'Сложные отношения с руководством',
  'Нет перспективы должностного роста',
  'Чрезмерно высокие требования руководства',
  'Сверхурочная работа',
  'Нет чувства «хозяина положения» на рабочем месте',
] as const

export const CV_SELF_RATING_TRAITS = [
  'Ответственность',
  'Стрессоустойчивость',
  'Обучаемость',
  'Коммуникабельность',
  'Организованность',
  'Лидерство',
] as const

export const CV_SELF_RATING_MIN = 1
export const CV_SELF_RATING_MAX = 5

export const CV_LANGUAGE_LEVEL_MIN = 1
export const CV_LANGUAGE_LEVEL_MAX = 5

// «Есть ли судимость у ваших близких родственников?» — a closed question, so
// answers stay comparable. «Не знаю» is a real answer, not a missing one.
export const CV_RELATIVE_CONVICTION_ANSWERS = ['no', 'yes', 'unknown'] as const
export type CvRelativeConvictionAnswer =
  (typeof CV_RELATIVE_CONVICTION_ANSWERS)[number]

export const CV_RELATIVE_CONVICTION_LABELS: Record<
  CvRelativeConvictionAnswer,
  string
> = {
  no: 'Нет',
  yes: 'Да',
  unknown: 'Не знаю',
}

export const CV_DOCUMENT_KINDS = [
  'diploma',
  'criminalRecord',
  'narcology',
] as const
export type CvDocumentKind = (typeof CV_DOCUMENT_KINDS)[number]

// Label and hint per attachment slot. The Тундук note is on the two справки
// only — a diploma cannot be pulled from there.
export const CV_DOCUMENTS: readonly {
  kind: CvDocumentKind
  label: string
  hint: string | null
}[] = [
  { kind: 'diploma', label: 'Диплом', hint: null },
  {
    kind: 'criminalRecord',
    label: 'Справка о несудимости',
    hint: 'Можно получить через Тундук',
  },
  {
    kind: 'narcology',
    label: 'Справка из наркодиспансера',
    hint: 'Можно получить через Тундук',
  },
]

// PDF or a photographed document.
export const CV_DOCUMENT_ACCEPT = 'application/pdf,image/*'
export const MAX_CV_DOCUMENT_BYTES = 10 * 1024 * 1024

// The sections, in the order the chips and the page render them.
export const CV_SECTIONS = [
  { id: 'data', chip: '1. Данные', title: 'Раздел 1. Анкетные данные' },
  { id: 'experience', chip: '2. Опыт', title: 'Раздел 2. Опыт работы' },
  { id: 'motivation', chip: '3. Мотивация', title: 'Раздел 3. Мотивация' },
  {
    id: 'behaviour',
    chip: '4. Поведение',
    title: 'Раздел 4. Поведенческие вопросы',
  },
  { id: 'self', chip: '5. Самооценка', title: 'Раздел 5. Самооценка' },
  { id: 'family', chip: '6. Семья', title: 'Раздел 6. Состав семьи' },
  { id: 'documents', chip: '7. Документы', title: 'Раздел 7. Документы' },
  { id: 'about', chip: '8. О себе', title: 'Раздел 8. О себе' },
] as const

export type CvSectionId = (typeof CV_SECTIONS)[number]['id']
