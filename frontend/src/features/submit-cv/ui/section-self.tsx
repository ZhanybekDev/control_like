import { Controller, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CV_SELF_RATING_MAX } from '@/entities/cv-application'
import { Input } from '@/shared/ui'
import type { CvFormValues } from '../model/schema'
import {
  FieldError,
  InfoBanner,
  ScaleButtons,
  SectionCard,
} from './form-controls'

export function SectionSelf({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation()
  const {
    control,
    register,
    getValues,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  // The rows are fixed by the question list, so they are read once rather than
  // managed as an editable field array.
  const ratings = getValues('selfRatings')

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        {t('cvForm.oceniteSebyaOtDo')}
      </InfoBanner>

      <div className="flex flex-col divide-y divide-border/60">
        {ratings.map((rating, index) => {
          const rowErrors = errors.selfRatings?.[index]
          return (
            <div
              key={rating.trait}
              className="grid items-center gap-3 py-3 sm:grid-cols-[9rem_auto_1fr]"
            >
              <span className="text-sm text-foreground">{rating.trait}</span>
              <div>
                <Controller
                  control={control}
                  name={`selfRatings.${index}.score`}
                  render={({ field }) => (
                    <ScaleButtons
                      max={CV_SELF_RATING_MAX}
                      value={field.value ?? null}
                      onChange={field.onChange}
                      ariaLabel={`Оценка: ${rating.trait}`}
                      invalid={!!rowErrors?.score}
                    />
                  )}
                />
                <FieldError message={rowErrors?.score?.message} />
              </div>
              <div className="flex flex-col gap-1">
                <Input
                  placeholder="Опишите конкретный пример"
                  aria-label={`Пример: ${rating.trait}`}
                  aria-invalid={!!rowErrors?.example}
                  {...register(`selfRatings.${index}.example`)}
                />
                <FieldError message={rowErrors?.example?.message} />
              </div>
            </div>
          )
        })}
      </div>
    </SectionCard>
  )
}
