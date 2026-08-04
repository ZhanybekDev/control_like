import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import {
  CV_RELATIVE_CONVICTION_ANSWERS,
  CV_RELATIVE_CONVICTION_LABELS,
} from '@/entities/cv-application'
import { ageFromBirthDate, cn } from '@/shared/lib'
import { Input } from '@/shared/ui'
import { emptyFamilyRow, type CvFormValues } from '../model/schema'
import {
  Field,
  InfoBanner,
  RepeatableBlock,
  RowCard,
  SectionCard,
} from './form-controls'

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30'

export function SectionFamily({ id, title }: { id: string; title: string }) {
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
        label="Состав семьи"
        required
        error={errors.family?.message ?? errors.family?.root?.message}
        addLabel="Добавить родственника"
        onAdd={() => family.append(emptyFamilyRow())}
      >
        {family.fields.map((row, index) => {
          const rowErrors = errors.family?.[index]
          const age = ageFromBirthDate(watch(`family.${index}.birthDate`))
          return (
            <RowCard
              key={row.id}
              title={`Родственник ${index + 1}`}
              removeLabel="Удалить родственника"
              canRemove={family.fields.length > 1}
              onRemove={() => family.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Кем приходится"
                  required
                  error={rowErrors?.relation?.message}
                >
                  <Input
                    placeholder="Мать"
                    aria-label="Кем приходится"
                    aria-invalid={!!rowErrors?.relation}
                    {...register(`family.${index}.relation`)}
                  />
                </Field>
                <Field
                  label="ФИО"
                  required
                  error={rowErrors?.fullName?.message}
                >
                  <Input
                    placeholder="Иванова Гулмира Бакытовна"
                    aria-label="ФИО родственника"
                    aria-invalid={!!rowErrors?.fullName}
                    {...register(`family.${index}.fullName`)}
                  />
                </Field>
                <Field
                  label="Дата рождения"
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
                  <Input
                    type="date"
                    aria-label="Дата рождения родственника"
                    aria-invalid={!!rowErrors?.birthDate}
                    {...register(`family.${index}.birthDate`)}
                  />
                </Field>
                <Field label="Место работы">
                  <Input
                    placeholder="Школа №5, учитель"
                    aria-label="Место работы родственника"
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
            label="Есть ли судимость у ваших близких родственников?"
            required
            error={errors.relativesConvicted?.message}
          >
            <select
              id="relativesConvicted"
              className={cn(selectClass, 'sm:max-w-xs')}
              aria-invalid={!!errors.relativesConvicted}
              value={field.value ?? ''}
              onChange={(event) => field.onChange(event.target.value)}
            >
              <option value="" disabled>
                Выберите…
              </option>
              {CV_RELATIVE_CONVICTION_ANSWERS.map((answer) => (
                <option key={answer} value={answer}>
                  {CV_RELATIVE_CONVICTION_LABELS[answer]}
                </option>
              ))}
            </select>
          </Field>
        )}
      />
    </SectionCard>
  )
}
