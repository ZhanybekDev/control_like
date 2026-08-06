import type { ReactNode } from 'react'
import {
  CV_RELATIVE_CONVICTION_LABELS,
  CV_SERVICE_RECORD_QUESTIONS,
  formatCvGender,
  type CvApplication,
} from '@/entities/cv-application'
import { ageFromBirthDate, formatBirthDate } from '@/shared/lib'

// The printable CV. Deliberately not the admin UI: this is a document, so it
// sets its own colours (dark text on white) instead of the app's dark theme —
// printing the app's background would flood a page with toner.
//
// The attachments (диплом, справка о несудимости, справка из наркодиспансера)
// are left out on purpose; they stay downloadable from the admin page.

const dash = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === '' ? '—' : String(value)

const date = (value: string | null): string =>
  value ? formatBirthDate(value) : '—'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 break-inside-avoid">
      <h2 className="mb-1.5 border-b border-neutral-300 pb-1 text-[11pt] font-semibold text-neutral-900">
        {title}
      </h2>
      {children}
    </section>
  )
}

function Pair({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="break-inside-avoid">
      <div className="text-[8pt] uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="text-[10pt] text-neutral-900">{value}</div>
    </div>
  )
}

function Answer({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="mt-2 break-inside-avoid">
      <div className="text-[8pt] uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <p className="whitespace-pre-wrap text-[10pt] text-neutral-900">
        {value ?? '—'}
      </p>
    </div>
  )
}

function Table({
  headers,
  rows,
}: {
  headers: readonly string[]
  rows: readonly (readonly string[])[]
}) {
  if (rows.length === 0) {
    return <p className="text-[10pt] text-neutral-500">Не заполнено</p>
  }
  return (
    <table className="w-full border-collapse text-[9.5pt]">
      <thead>
        <tr>
          {headers.map((header) => (
            <th
              key={header}
              className="border-b border-neutral-300 py-1 pr-2 text-left text-[8pt] font-normal uppercase tracking-wide text-neutral-500"
            >
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className="break-inside-avoid">
            {row.map((cell, cellIndex) => (
              <td
                key={cellIndex}
                className="border-b border-neutral-200 py-1 pr-2 align-top text-neutral-900"
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function joinOther(values: string[], other: string | null): string {
  return [...values, ...(other ? [`Другое: ${other}`] : [])].join('; ') || '—'
}

export function CvPrintView({
  cv,
  photoDataUrl,
}: {
  cv: CvApplication
  photoDataUrl: string | null
}) {
  const { answers } = cv
  const fullName = [cv.lastName, cv.firstName, cv.middleName]
    .filter(Boolean)
    .join(' ')

  return (
    <article className="mx-auto w-full max-w-[210mm] bg-white px-[14mm] py-[12mm] text-neutral-900">
      <header className="flex items-start gap-4 border-b-2 border-neutral-800 pb-3">
        {photoDataUrl ? (
          <img
            src={photoDataUrl}
            alt=""
            className="h-[35mm] w-[28mm] shrink-0 border border-neutral-300 object-cover"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <h1 className="text-[16pt] font-bold leading-tight">{fullName}</h1>
          <p className="mt-0.5 text-[11pt] text-neutral-700">{cv.vacancy}</p>
          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
            <Pair label="Дата рождения" value={date(cv.birthDate)} />
            <Pair
              label="Возраст"
              value={dash(ageFromBirthDate(cv.birthDate))}
            />
            <Pair label="Телефон" value={cv.phone} />
            <Pair
              label="Город / район"
              value={`${cv.city}${cv.district ? `, ${cv.district}` : ''}`}
            />
            <Pair label="Пол" value={formatCvGender(answers.personal.gender)} />
          </div>
        </div>
      </header>

      {/* The rest of the personnel-record identity below the header: six more
          fields beside the photo would push the first section onto page two. */}
      <Section title="Личные данные">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <Pair
            label="Национальность"
            value={dash(answers.personal.nationality)}
          />
          <Pair
            label="Гражданство"
            value={dash(answers.personal.citizenship)}
          />
          <Pair label="Паспорт" value={dash(answers.personal.passportNumber)} />
          <Pair
            label="Кем выдан"
            value={dash(answers.personal.passportIssuedBy)}
          />
          <Pair
            label="Домашний адрес"
            value={dash(answers.personal.homeAddress)}
          />
        </div>
      </Section>

      <Section title="Образование">
        <Table
          headers={[
            'Учебное заведение',
            'Специальность',
            'Форма',
            'Начало',
            'Окончание',
          ]}
          rows={answers.education.map((row) => [
            row.institution,
            dash(row.speciality),
            dash(row.form),
            date(row.startDate),
            row.stillStudying ? 'Ещё учится' : date(row.endDate),
          ])}
        />
      </Section>

      <Section title="Знание языков">
        <Table
          headers={['Язык', 'Уровень']}
          rows={answers.languages.map((row) => [
            row.language,
            `${row.level} из 5`,
          ])}
        />
      </Section>

      {/* Every question is printed, including the unanswered ones: a личный
          листок is read as a checklist, and a missing row cannot be told apart
          from a question that was never asked. */}
      <Section title="Дополнительные сведения">
        <Table
          headers={['Вопрос', 'Ответ']}
          rows={CV_SERVICE_RECORD_QUESTIONS.map((question) => [
            question.label,
            dash(answers.serviceRecord[question.key]),
          ])}
        />
      </Section>

      <Section title="Опыт работы">
        <Table
          headers={[
            'Организация',
            'Период',
            'Должность',
            'Достижения',
            'Причина ухода',
          ]}
          rows={answers.experience.map((row) => [
            row.organization,
            `${date(row.startDate)} — ${date(row.endDate)}`,
            dash(row.position),
            dash(row.achievements),
            dash(row.leaveReason),
          ])}
        />
      </Section>

      <Section title="Мотивация">
        <Answer
          label="4.1. Что привлекло в вакансии"
          value={answers.motivation.attraction}
        />
        <Pair
          label="4.2. Любимые задачи"
          value={joinOther(
            answers.motivation.favouriteTasks,
            answers.motivation.favouriteTasksOther,
          )}
        />
        <Answer label="4.3. Планы" value={answers.motivation.plans} />
        <Pair
          label="4.4. Что не нравилось на прошлой работе"
          value={joinOther(
            answers.motivation.dislikes,
            answers.motivation.dislikesOther,
          )}
        />
      </Section>

      <Section title="Поведенческие вопросы">
        <Answer
          label="5.1. Самая сложная ситуация"
          value={answers.behavioural.hardestSituation}
        />
        <Answer
          label="5.2. Самая большая ошибка"
          value={answers.behavioural.biggestMistake}
        />
        <Answer label="5.3. Конфликт" value={answers.behavioural.conflict} />
        <Answer
          label="5.4. Ответственность сверх обязанностей"
          value={answers.behavioural.extraResponsibility}
        />
        <Answer
          label="5.5. Достижение"
          value={answers.behavioural.achievement}
        />
      </Section>

      <Section title="Самооценка">
        <Table
          headers={['Качество', 'Оценка', 'Пример']}
          rows={answers.selfRatings.map((row) => [
            row.trait,
            `${row.score} из 5`,
            dash(row.example),
          ])}
        />
      </Section>

      <Section title="Состав семьи">
        <Table
          headers={['Кем приходится', 'ФИО', 'Дата рождения', 'Возраст', 'Место работы']}
          rows={answers.family.map((row) => [
            row.relation,
            row.fullName,
            date(row.birthDate),
            dash(ageFromBirthDate(row.birthDate)),
            dash(row.workplace),
          ])}
        />
        <div className="mt-2">
          <Pair
            label="Судимость у близких родственников"
            value={CV_RELATIVE_CONVICTION_LABELS[answers.relativesConvicted]}
          />
        </div>
      </Section>

      <Section title="О себе">
        <p className="whitespace-pre-wrap text-[10pt]">
          {answers.aboutMe ?? '—'}
        </p>
      </Section>

      <footer className="mt-6 border-t border-neutral-300 pt-2 text-[8pt] text-neutral-500">
        Анкета отправлена {formatBirthDate(cv.createdAt.slice(0, 10))}.
        Приложенные документы в этот файл не включены.
      </footer>
    </article>
  )
}
