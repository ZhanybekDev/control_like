import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, FileText, Loader2 } from 'lucide-react'
import {
  CV_DOCUMENTS,
  CV_RELATIVE_CONVICTION_LABELS,
  CV_SERVICE_RECORD_QUESTIONS,
  CvPhoto,
  formatCvGender,
  useCvApplication,
  type CvApplication,
} from '@/entities/cv-application'
import { Link } from 'react-router-dom'
import { ENV } from '@/shared/config'
import { ageFromBirthDate, formatBirthDate } from '@/shared/lib'
import { Button } from '@/shared/ui'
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
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {value ? (
        <p className="whitespace-pre-wrap text-sm">{value}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{t('cvList.neZapolneno')}</p>
      )}
    </div>
  )
}

function List({ values }: { values: string[] }) {
  const { t } = useTranslation()
  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('cvList.neVybrano')}</p>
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
      <table className="w-full min-w-[420px] text-sm">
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

// Attachments open in a new tab. A plain link is enough: the API is same-origin
// (served under /api by the dev proxy and by nginx), so the session cookie
// travels with the navigation — no blob fetch needed, and a PDF opens natively.
function Documents({ cv }: { cv: CvApplication }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      {CV_DOCUMENTS.map((slot) => {
        const attached = cv.documents.find(
          (document) => document.kind === slot.kind,
        )
        return (
          <div
            key={slot.kind}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span className="text-sm">{slot.label}</span>
            {attached ? (
              <a
                href={`${ENV.apiBaseUrl}/cv-applications/${cv.id}/documents/${slot.kind}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
              >
                <FileText className="size-4 shrink-0" />
                <span className="min-w-0 truncate">{attached.fileName}</span>
              </a>
            ) : (
              <span className="text-sm text-muted-foreground">{t('cvList.nePrilozhen')}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function CvBody({ cv }: { cv: CvApplication }) {
  const { t } = useTranslation()
  const { answers } = cv
  const fullName = [cv.lastName, cv.firstName, cv.middleName]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start gap-4">
        <CvPhoto
          id={cv.id}
          name={fullName}
          className="size-24 rounded-lg"
          zoomable
        />
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Pair label={t('fields.fio')} value={fullName} />
          <Pair label={t('fields.birthDate')} value={date(cv.birthDate)} />
          <Pair label={t('fields.phone')} value={cv.phone} />
          <Pair
            label={t('cv.city')}
            value={`${cv.city}${cv.district ? `, ${cv.district}` : ''}`}
          />
          <Pair label={t('cv.vacancy')} value={cv.vacancy} />
        </div>
        <div className="flex flex-col items-end gap-2">
          <CvStatusSelect id={cv.id} status={cv.status} />
          {/* A new tab: the printable CV lives outside the app shell, and the
              admin keeps this dialog open behind it. */}
          <Button variant="outline" size="sm" asChild>
            <Link to={`/cv/${cv.id}/print`} target="_blank" rel="noreferrer">
              <FileDown />
              PDF
            </Link>
          </Button>
        </div>
      </div>

      {/* Kept out of the header: it is a summary of who this is, and eleven
          fields there make the dialog scroll before the first answer. */}
      <Block title={t('cv.sections.personal')}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Pair label={t('cv.gender')} value={formatCvGender(answers.personal.gender)} />
          <Pair
            label={t('cv.nationality')}
            value={dash(answers.personal.nationality)}
          />
          <Pair label={t('cv.citizenship')} value={dash(answers.personal.citizenship)} />
          <Pair label={t('cv.passport')} value={dash(answers.personal.passportNumber)} />
          <Pair
            label={t('cv.passportIssuer')}
            value={dash(answers.personal.passportIssuedBy)}
          />
          <Pair
            label={t('cv.address')}
            value={dash(answers.personal.homeAddress)}
          />
        </div>
      </Block>

      <Block title={t('cv.sections.education')}>
        <DataTable
          headers={[
            t('cv.education.institution'),
            t('cv.education.speciality'),
            t('cv.education.form'),
            t('cv.education.start'),
            t('cv.education.end'),
          ]}
          rows={answers.education.map((row) => [
            row.institution,
            dash(row.speciality),
            dash(row.form),
            date(row.startDate),
            row.stillStudying ? t('cv.education.stillStudying') : date(row.endDate),
          ])}
        />
      </Block>

      <Block title={t('cv.sections.languages')}>
        <DataTable
          headers={[t('cv.languages.language'), t('cv.languages.level')]}
          rows={answers.languages.map((row) => [
            row.language,
            `${row.level} из 5`,
          ])}
        />
      </Block>

      <Block title={t('cv.sections.additional')}>
        {CV_SERVICE_RECORD_QUESTIONS.map((question) => (
          <Answer
            key={question.key}
            label={question.label}
            value={answers.serviceRecord[question.key]}
          />
        ))}
      </Block>

      <Block title={t('cv.sections.experience')}>
        <DataTable
          headers={[
            t('cv.experience.organization'),
            t('cv.experience.period'),
            t('fields.position'),
            t('cv.experience.achievements'),
            t('cv.experience.leaveReason'),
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

      <Block title={t('cv.sections.motivation')}>
        <Answer
          label={t('cv.questions.q41')}
          value={answers.motivation.attraction}
        />
        <Pair
          label={t('cv.questions.q42')}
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
        <Answer label={t('cv.questions.q43')} value={answers.motivation.plans} />
        <Pair
          label={t('cv.questions.q44')}
          value={
            <>
              <List values={answers.motivation.dislikes} />
              {answers.motivation.dislikesOther ? (
                <span className="text-sm">
                  Другое: {answers.motivation.dislikesOther}
                </span>
              ) : null}
            </>
          }
        />
      </Block>

      <Block title={t('cv.sections.behaviour')}>
        <Answer
          label={t('cv.questions.q51')}
          value={answers.behavioural.hardestSituation}
        />
        <Answer
          label={t('cv.questions.q52')}
          value={answers.behavioural.biggestMistake}
        />
        <Answer label={t('cv.questions.q53')} value={answers.behavioural.conflict} />
        <Answer
          label={t('cv.questions.q54')}
          value={answers.behavioural.extraResponsibility}
        />
        <Answer
          label={t('cv.questions.q55')}
          value={answers.behavioural.achievement}
        />
      </Block>

      <Block title={t('cv.sections.selfAssessment')}>
        <DataTable
          headers={[t('cv.self.quality'), t('cv.self.score'), t('cv.self.example')]}
          rows={answers.selfRatings.map((row) => [
            row.trait,
            `${row.score} из 5`,
            dash(row.example),
          ])}
        />
      </Block>

      <Block title={t('cv.sections.family')}>
        <DataTable
          headers={[
            t('cv.family.relation'),
            t('fields.fio'),
            t('fields.birthDate'),
            t('cv.family.age'),
            t('cv.family.workplace'),
          ]}
          rows={answers.family.map((row) => [
            row.relation,
            row.fullName,
            date(row.birthDate),
            dash(ageFromBirthDate(row.birthDate)),
            dash(row.workplace),
          ])}
        />
        <Pair
          label={t('cv.family.conviction')}
          value={CV_RELATIVE_CONVICTION_LABELS[answers.relativesConvicted]}
        />
      </Block>

      <Block title={t('cv.sections.documents')}>
        <Documents cv={cv} />
      </Block>

      <Block title={t('cv.sections.aboutMe')}>
        <Answer label={t('cv.sections.aboutMe')} value={answers.aboutMe} />
      </Block>
    </div>
  )
}

// The full questionnaire, fetched on demand — the list endpoint deliberately
// omits the answers document.
export function CvDetail({ id }: { id: number }) {
  const { t } = useTranslation()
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
        {t('cvList.neUdalosZagruzitAnketu')}
      </p>
    )
  }
  return <CvBody cv={data} />
}
