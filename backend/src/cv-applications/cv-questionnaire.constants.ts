// Fixed option lists of the questionnaire. Unlike город/вакансия/смена — which
// are editable `config_option` picklists — these are part of the questions
// themselves, so they live in code and are mirrored by the frontend.
//
// Values are stored verbatim in `cv_application.answers`. Editing a label here
// does not rewrite already-submitted answers, so prefer adding over renaming.

// «Какое направление вам наиболее интересно? (1-2 варианта)»
export const CV_INTERESTS = [
  'Консультация клиентов банка',
  'Обзвон по софт-коллекшн банка (работа с задолженностью)',
  'Поддержка абонентов интернет-провайдера',
  'Консультация по тарифам и услугам сотового оператора',
  'Готов(а) рассмотреть любое направление',
] as const;

// The form asks for 1–2 answers, so the cap is part of the question.
export const CV_MAX_INTERESTS = 2;

// «3.2. Какие задачи вам нравится выполнять больше всего?»
export const CV_FAVOURITE_TASKS = [
  'Организация людей',
  'Анализ информации',
  'Переговоры, продажи',
  'Работа с клиентами',
  'Обучение',
  'Разработка решений',
  'Управление, построение процессов',
] as const;

// «6.1. Что вам не нравилось на предыдущей работе (или учёбе)?»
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

// «Раздел 5. Самооценка» — every trait must be scored.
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

// «Раздел 6. Приоритеты при выборе работы» — every item gets a distinct rank.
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
] as const;

// «Знание языков» — the 1–5 column of the languages table.
export const CV_LANGUAGE_LEVEL_MIN = 1;
export const CV_LANGUAGE_LEVEL_MAX = 5;
