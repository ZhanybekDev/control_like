import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import {
  CV_RELATIVE_CONVICTION_ANSWERS,
  CV_RELATIVE_CONVICTION_LABELS,
} from '@/entities/cv-application'
import { ageFromBirthDate } from '@/shared/lib'
import { DatePicker, Input } from '@/shared/ui'
import { emptyFamilyRow, type CvFormValues } from '../model/schema'
import {
  Field,
  InfoBanner,
  NativeSelect,
  RepeatableBlock,
  RowCard,
  SectionCard,
} from './form-controls'

const CONVICTION_OPTIONS = CV_RELATIVE_CONVICTION_ANSWERS.map((answer) => ({
  value: answer,
  label: CV_RELATIVE_CONVICTION_LABELS[answer],
}))

export function SectionFamily({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation()
  const {
    control,
    register,
    watch,
    formState: { errors },
  } = useFormContext<CvFormValues>()
  const family = useFieldArray({ control, name: 'family' })

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Укажите близких родственников — родителей, супруга(у), детей, братьев и
        сестёр. Возраст считается автоматически по дате рождения.
      </InfoBanner>

      <RepeatableBlock
        label={t('cv.sections.family')}
        required
        error={errors.family?.message ?? errors.family?.root?.message}
        addLabel={t('cvForm.addRelative')}
        onAdd={() => family.append(emptyFamilyRow())}
      >
        {family.fields.map((row, index) => {
          const rowErrors = errors.family?.[index]
          const age = ageFromBirthDate(watch(`family.${index}.birthDate`))
          return (
            <RowCard
              key={row.id}
              title={`Родственник ${index + 1}`}
              removeLabel={t('cvForm.removeRelative')}
              canRemove={family.fields.length > 1}
              onRemove={() => family.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t('cv.family.relation')}
                  required
                  error={rowErrors?.relation?.message}
                >
                  <Input
                    placeholder={t('cvForm.relationPlaceholder')}
                    aria-label={t('cv.family.relation')}
                    aria-invalid={!!rowErrors?.relation}
                    {...register(`family.${index}.relation`)}
                  />
                </Field>
                <Field
                  label={t('fields.fio')}
                  required
                  error={rowErrors?.fullName?.message}
                >
                  <Input
                    placeholder={t('cvForm.relativeNamePlaceholder')}
                    aria-label={t('cvForm.relativeName')}
                    aria-invalid={!!rowErrors?.fullName}
                    {...register(`family.${index}.fullName`)}
                  />
                </Field>
                <Field
                  label={t('fields.birthDate')}
                  required
                  error={rowErrors?.birthDate?.message}
                  // Age is shown, never entered: one source of truth, and it
                  // stays correct as the record ages.
                  hint={
                    age !== null ? (
                      <p className="text-xs text-muted-foreground">
                        Возраст: {age}
                      </p>
                    ) : null
                  }
                >
                  <Controller
                    control={control}
                    name={`family.${index}.birthDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel={t('cvForm.relativeBirthDate')}
                        invalid={!!rowErrors?.birthDate}
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field
                  label={t('cv.family.workplace')}
                  error={rowErrors?.workplace?.message}
                >
                  <Input
                    placeholder={t('cvForm.relativeWorkplacePlaceholder')}
                    aria-label={t('cvForm.relativeWorkplace')}
                    aria-invalid={!!rowErrors?.workplace}
                    {...register(`family.${index}.workplace`)}
                  />
                </Field>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>

      <Controller
        control={control}
        name="relativesConvicted"
        render={({ field }) => (
          <Field
            id="relativesConvicted"
            label={t('cvForm.convictionQuestion')}
            required
            error={errors.relativesConvicted?.message}
          >
            <NativeSelect
              id="relativesConvicted"
              className="sm:max-w-xs"
              invalid={!!errors.relativesConvicted}
              value={field.value}
              onChange={field.onChange}
              options={CONVICTION_OPTIONS}
            />
          </Field>
        )}
      />
    </SectionCard>
  )
}
