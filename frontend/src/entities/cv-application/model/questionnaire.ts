// Fixed option lists of the questionnaire, mirroring
// backend/src/cv-applications/cv-questionnaire.constants.ts. The two are separate
// deploys with no shared code, so the backend re-validates every value — these
// copies drive the UI, not the security boundary.
//
// Values are stored verbatim, so prefer adding an option over renaming one.

export const CV_INTERESTS = [
  'Консультация клиентов банка',
  'Обзвон по софт-коллекшн банка (работа с задолженностью)',
  'Поддержка абонентов интернет-провайдера',
  'Консультация по тарифам и услугам сотового оператора',
  'Готов(а) рассмотреть любое направление',
] as const

export const CV_MAX_INTERESTS = 2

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

export const CV_PRIORITY_ITEMS = [
  'Карьера',
  'Деньги',
  'Новый опыт и знания',
  'Близость к дому / графику учёбы',
  'Престиж компании',
  'Стабильность и надёжность',
  'Самостоятельность',
  'Интенсивность работы',
  'Сложность задач',
  'Психологический климат',
] as const

export const CV_LANGUAGE_LEVEL_MIN = 1
export const CV_LANGUAGE_LEVEL_MAX = 5

// The seven sections, in the order the chips and the page render them.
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
  {
    id: 'priorities',
    chip: '6. Приоритеты',
    title: 'Раздел 6. Приоритеты при выборе работы',
  },
  { id: 'about', chip: '7. О себе', title: 'Раздел 7. О себе' },
] as const

export type CvSectionId = (typeof CV_SECTIONS)[number]['id']
