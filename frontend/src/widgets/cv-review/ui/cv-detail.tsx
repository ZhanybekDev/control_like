import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import {
  CvPhoto,
  useCvApplication,
  type CvApplication,
} from '@/entities/cv-application'
import { formatBirthDate } from '@/shared/lib'
import { CvStatusSelect } from './cv-status-select'

const dash = (value: string | number | null | undefined): string =>
  value === null || value === undefined || value === '' ? '—' : String(value)

const date = (value: string | null): string =>
  value ? formatBirthDate(value) : '—'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  )
}

function Pair({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value}</span>
    </div>
  )
}

// A free-text answer. Long answers keep their line breaks, and an unanswered
// one says so rather than rendering an empty gap.
function Answer({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {value ? (
        <p className="whitespace-pre-wrap text-sm">{value}</p>
      ) : (
        <p className="text-sm text-muted-foreground">Не заполнено</p>
      )}
    </div>
  )
}

function List({ values }: { values: string[] }) {
  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">Не выбрано</p>
  }
  return (
    <ul className="list-inside list-disc text-sm">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  )
}

function DataTable({
  headers,
  rows,
}: {
  headers: readonly string[]
  rows: readonly (readonly string[])[]
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            {headers.map((header) => (
              <th key={header} className="px-2 py-1.5 text-left font-normal">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-border/60">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-2 py-1.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CvBody({ cv }: { cv: CvApplication }) {
  const { answers } = cv
  const fullName = [cv.lastName, cv.firstName, cv.middleName]
    .filter(Boolean)
    .join(' ')

  // Highest rank first — «10 — самое важное».
  const priorities = [...answers.priorities].sort((a, b) => b.rank - a.rank)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start gap-4">
        <CvPhoto id={cv.id} name={fullName} className="size-24 rounded-lg" />
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Pair label="ФИО" value={fullName} />
          <Pair label="Дата рождения" value={date(cv.birthDate)} />
          <Pair label="Телефон" value={cv.phone} />
          <Pair label="E-mail" value={cv.email} />
          <Pair
            label="Город / район"
            value={`${cv.city}${cv.district ? `, ${cv.district}` : ''}`}
          />
          <Pair label="Вакансия" value={cv.vacancy} />
          <Pair label="Смена" value={cv.shift} />
          <Pair
            label="Зарплата (мин. / желаемая)"
            value={`${dash(cv.minSalary)} / ${dash(cv.desiredSalary)}`}
          />
          <Pair label="Готов(а) выйти с" value={date(cv.availableFrom)} />
        </div>
        <CvStatusSelect id={cv.id} status={cv.status} />
      </div>

      <Block title="Интересующее направление">
        <List values={answers.interests} />
        <Answer label="Почему именно это направление" value={answers.interestsReason} />
      </Block>

      <Block title="Образование и курсы">
        <DataTable
          headers={[
            'Учебное заведение / курсы',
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
      </Block>

      <Block title="Знание языков">
        <DataTable
          headers={['Язык', 'Уровень', 'Где применяли']}
          rows={answers.languages.map((row) => [
            row.language,
            `${row.level} из 5`,
            dash(row.usedWhere),
          ])}
        />
      </Block>

      <Block title="Опыт работы">
        <DataTable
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
      </Block>

      <Block title="Мотивация">
        <Answer
          label="3.1. Что привлекло в вакансии"
          value={answers.motivation.attraction}
        />
        <Pair
          label="3.2. Любимые задачи"
          value={
            <>
              <List values={answers.motivation.favouriteTasks} />
              {answers.motivation.favouriteTasksOther ? (
                <span className="text-sm">
                  Другое: {answers.motivation.favouriteTasksOther}
                </span>
              ) : null}
            </>
          }
        />
        <Answer label="3.3. Планы" value={answers.motivation.plans} />
      </Block>

      <Block title="Поведенческие вопросы">
        <Answer
          label="4.1. Самая сложная ситуация"
          value={answers.behavioural.hardestSituation}
        />
        <Answer
          label="4.2. Самая большая ошибка"
          value={answers.behavioural.biggestMistake}
        />
        <Answer label="4.3. Конфликт" value={answers.behavioural.conflict} />
        <Answer
          label="4.4. Ответственность сверх обязанностей"
          value={answers.behavioural.extraResponsibility}
        />
        <Answer
          label="4.5. Достижение"
          value={answers.behavioural.achievement}
        />
      </Block>

      <Block title="Самооценка">
        <DataTable
          headers={['Качество', 'Оценка', 'Пример']}
          rows={answers.selfRatings.map((row) => [
            row.trait,
            `${row.score} из 5`,
            dash(row.example),
          ])}
        />
      </Block>

      <Block title="Приоритеты при выборе работы">
        <DataTable
          headers={['Приоритет', 'Важность']}
          rows={priorities.map((row) => [row.item, String(row.rank)])}
        />
      </Block>

      <Block title="Что не нравилось на прошлой работе">
        <List values={answers.dislikes} />
        {answers.dislikesOther ? (
          <p className="text-sm">Другое: {answers.dislikesOther}</p>
        ) : null}
      </Block>

      <Block title="О себе">
        <Answer label="О себе" value={answers.aboutMe} />
      </Block>
    </div>
  )
}

// The full questionnaire, fetched on demand — the list endpoint deliberately
// omits the answers document.
export function CvDetail({ id }: { id: number }) {
  const { data, isLoading, isError } = useCvApplication(id)

  if (isLoading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (isError || !data) {
    return (
      <p className="py-10 text-center text-destructive">
        Не удалось загрузить анкету.
      </p>
    )
  }
  return <CvBody cv={data} />
}
