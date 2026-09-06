import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { DatePicker, Input, Textarea } from '@/shared/ui'
import { emptyExperienceRow, type CvFormValues } from '../model/schema'
import {
  Field,
  InfoBanner,
  RepeatableBlock,
  RowCard,
  SectionCard,
} from './form-controls'

export function SectionExperience({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation()
  const {
    control,
    register,
    formState: { errors },
  } = useFormContext<CvFormValues>()
  const experience = useFieldArray({ control, name: 'experience' })

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Начните с последнего места работы. Нет опыта? Опишите стажировки,
        подработки, учебные проекты, волонтёрство.
      </InfoBanner>

      <RepeatableBlock
        label={t('cv.sections.experience')}
        required
        error={errors.experience?.message ?? errors.experience?.root?.message}
        addLabel={t('cvForm.addExperience')}
        onAdd={() => experience.append(emptyExperienceRow())}
      >
        {experience.fields.map((row, index) => {
          const rowErrors = errors.experience?.[index]
          return (
            <RowCard
              key={row.id}
              title={`Место работы ${index + 1}`}
              removeLabel={t('cvForm.removeExperience')}
              canRemove={experience.fields.length > 1}
              onRemove={() => experience.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t('cv.experience.organization')}
                  required
                  error={rowErrors?.organization?.message}
                >
                  <Input
                    placeholder={t('cvForm.organizationPlaceholder')}
                    aria-label={t('cv.experience.organization')}
                    aria-invalid={!!rowErrors?.organization}
                    {...register(`experience.${index}.organization`)}
                  />
                </Field>
                <Field label={t('fields.position')} error={rowErrors?.position?.message}>
                  <Input
                    placeholder={t('cvForm.positionPlaceholder')}
                    aria-label={t('fields.position')}
                    aria-invalid={!!rowErrors?.position}
                    {...register(`experience.${index}.position`)}
                  />
                </Field>
                <Field label={t('cv.education.start')}>
                  <Controller
                    control={control}
                    name={`experience.${index}.startDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel={t('cvForm.workStart')}
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field label={t('cv.education.end')}>
                  <Controller
                    control={control}
                    name={`experience.${index}.endDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel={t('cvForm.workEnd')}
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field
                  label={t('cvForm.achievements')}
                  className="sm:col-span-2"
                  error={rowErrors?.achievements?.message}
                >
                  <Textarea
                    rows={2}
                    placeholder={t('cvForm.achievementsPlaceholder')}
                    aria-label={t('cv.experience.achievements')}
                    aria-invalid={!!rowErrors?.achievements}
                    {...register(`experience.${index}.achievements`)}
                  />
                </Field>
                <Field
                  label={t('cv.experience.leaveReason')}
                  className="sm:col-span-2"
                  error={rowErrors?.leaveReason?.message}
                >
                  <Input
                    placeholder={t('cvForm.leaveReasonPlaceholder')}
                    aria-label={t('cv.experience.leaveReason')}
                    aria-invalid={!!rowErrors?.leaveReason}
                    {...register(`experience.${index}.leaveReason`)}
                  />
                </Field>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>
    </SectionCard>
  )
}
