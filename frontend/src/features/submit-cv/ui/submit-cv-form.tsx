import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Loader2 } from 'lucide-react'
import {
  CV_SECTIONS,
  useSubmitCvApplication,
  type CvSectionId,
} from '@/entities/cv-application'
import { ApiError } from '@/shared/api'
import { cn } from '@/shared/lib'
import { Button, Card } from '@/shared/ui'
import { clearCvDraft } from '../model/draft-storage'
import {
  cvFormSchema,
  emptyCvForm,
  toCvPayload,
  withAddedSections,
} from '../model/schema'
import type { CvFormValues } from '../model/schema'
import { useCvDraftAutosave, useLoadCvDraft } from '../model/use-cv-draft'
import { DraftBar } from './draft-bar'
import { SectionAbout } from './section-about'
import { SectionAdditional } from './section-additional'
import { SectionBehaviour } from './section-behaviour'
import { SectionData } from './section-data'
import { SectionExperience } from './section-experience'
import { SectionMotivation } from './section-motivation'
import { SectionDocuments } from './section-documents'
import { SectionFamily } from './section-family'
import { SectionSelf } from './section-self'

// Which top-level form fields belong to which section, so a chip can turn red
// when something inside it failed validation.
const SECTION_FIELDS: Record<CvSectionId, readonly string[]> = {
  data: [
    'photo',
    'lastName',
    'firstName',
    'middleName',
    'birthDate',
    'city',
    'district',
    'phone',
    'vacancy',
    'personal',
    'education',
    'languages',
  ],
  additional: ['serviceRecord'],
  experience: ['experience'],
  motivation: ['motivation'],
  behaviour: ['behavioural'],
  self: ['selfRatings'],
  family: ['family', 'relativesConvicted'],
  documents: ['documents'],
  about: ['aboutMe', 'consent'],
}

const SECTION_COMPONENTS: Record<
  CvSectionId,
  (props: { id: string; title: string }) => React.JSX.Element
> = {
  data: SectionData,
  additional: SectionAdditional,
  experience: SectionExperience,
  motivation: SectionMotivation,
  behaviour: SectionBehaviour,
  self: SectionSelf,
  family: SectionFamily,
  documents: SectionDocuments,
  about: SectionAbout,
}

// Maps a failed submission to copy the candidate can act on.
function submitErrorMessage(error: Error | null): string | null {
  if (!error) return null
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return 'Слишком много отправок с этого адреса. Попробуйте позже.'
    }
    if (error.status === 413) {
      return 'Фотография слишком большая. Выберите файл поменьше.'
    }
    if (error.status === 400) {
      return 'Проверьте, что все обязательные поля заполнены — есть незаполненные или заполненные с ошибкой поля.'
    }
  }
  return 'Не удалось отправить анкету. Проверьте соединение и попробуйте ещё раз.'
}

// Highlights the chip of the section currently on screen.
function useActiveSection(): CvSectionId {
  const [active, setActive] = useState<CvSectionId>(CV_SECTIONS[0].id)

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible) setActive(visible.target.id as CvSectionId)
      },
      { rootMargin: '-96px 0px -60% 0px' },
    )
    for (const section of CV_SECTIONS) {
      const element = document.getElementById(section.id)
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [])

  return active
}

function SubmittedScreen() {
  const { t } = useTranslation()
  return (
    <Card className="items-center gap-3 px-6 py-10 text-center">
      <CheckCircle2 className="size-10 text-primary" />
      <h1 className="text-xl font-semibold">{t('cvForm.anketaOtpravlena')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {t('cvForm.spasiboMyPoluchiliVashu')}
      </p>
    </Card>
  )
}

// Reads any saved draft first, then mounts the form with it. `useForm` takes
// its default values once, so the values have to exist before it is created —
// resetting afterwards would flash every field empty.
export function SubmitCvForm() {
  const { status, draft } = useLoadCvDraft()

  if (status === 'loading') {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <CvForm
      initialValues={draft ? withAddedSections(draft.values) : emptyCvForm()}
      restoredAt={draft?.savedAt ?? null}
      draftsEnabled={status === 'ready'}
    />
  )
}

// The public candidate questionnaire: nine sections on one page, with the
// chips acting as scroll anchors.
function CvForm({
  initialValues,
  restoredAt,
  draftsEnabled,
}: {
  initialValues: CvFormValues
  restoredAt: number | null
  draftsEnabled: boolean
}) {
  const { t } = useTranslation()
  const form = useForm<CvFormValues>({
    resolver: zodResolver(cvFormSchema),
    defaultValues: initialValues,
    // Validate on submit first, then keep fields live as they are corrected —
    // errors on an untouched form would be noise.
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })
  const draft = useCvDraftAutosave(form, {
    enabled: draftsEnabled,
    restoredAt,
  })
  const submit = useSubmitCvApplication()
  const active = useActiveSection()
  const [submitted, setSubmitted] = useState(false)

  const errors = form.formState.errors
  const showSummary = form.formState.isSubmitted && !form.formState.isValid

  if (submitted) return <SubmittedScreen />

  const onSubmit = form.handleSubmit(async (values) => {
    await submit.mutateAsync({
      payload: toCvPayload(values),
      photo: values.photo,
      documents: values.documents,
    })
    // The answers are on the server now; leaving a copy of someone's personal
    // data in this browser would serve nobody. A failed clear must not turn a
    // successful submission into an error.
    await clearCvDraft().catch(() => undefined)
    setSubmitted(true)
    window.scrollTo({ top: 0 })
  })

  const startOver = (): void => {
    form.reset(emptyCvForm())
    draft.clear()
  }

  const sectionHasError = (id: CvSectionId): boolean =>
    SECTION_FIELDS[id].some((field) => field in errors)

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <DraftBar
          savedAt={draft.savedAt}
          unavailable={draft.unavailable}
          onClear={startOver}
        />
        {/* Scrolls sideways on a phone instead of wrapping into three rows
            that would swallow the viewport; wraps normally from sm up. */}
        <nav className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-background/90 px-4 py-3 backdrop-blur sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {CV_SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className={cn(
                'shrink-0 rounded-full px-3 py-1.5 text-sm transition-colors',
                active === section.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-accent',
                sectionHasError(section.id) &&
                  active !== section.id &&
                  'bg-destructive/15 text-destructive',
              )}
            >
              {section.chip}
            </a>
          ))}
        </nav>

        {CV_SECTIONS.map((section) => {
          const Section = SECTION_COMPONENTS[section.id]
          return (
            <Section key={section.id} id={section.id} title={section.title} />
          )
        })}

        {showSummary ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {t('cvForm.proverteChtoVseObyazatelnye')}
          </p>
        ) : null}

        {submit.error ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {submitErrorMessage(submit.error)}
          </p>
        ) : null}

        <div>
          <Button type="submit" size="lg" disabled={submit.isPending}>
            {submit.isPending ? <Loader2 className="animate-spin" /> : null}
            {t('cvForm.submit')}
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}
