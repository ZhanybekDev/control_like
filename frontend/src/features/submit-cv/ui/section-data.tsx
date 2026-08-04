import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { ConfigOptionSelect } from '@/entities/config-option'
import { CV_LANGUAGE_LEVEL_MAX } from '@/entities/cv-application'
import { formatKgPhoneInput } from '@/shared/lib'
import { Input } from '@/shared/ui'
import {
  emptyEducationRow,
  emptyLanguageRow,
  type CvFormValues,
} from '../model/schema'
import {
  Field,
  FieldError,
  RepeatableBlock,
  RowCard,
  ScaleButtons,
  SectionCard,
} from './form-controls'
import { PhotoPicker } from './photo-picker'

export function SectionData({ id, title }: { id: string; title: string }) {
  const {
    control,
    register,
    watch,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  const education = useFieldArray({ control, name: 'education' })
  const languages = useFieldArray({ control, name: 'languages' })

  return (
    <SectionCard id={id} title={title}>
      <Controller
        control={control}
        name="photo"
        render={({ field }) => (
          <PhotoPicker
            value={field.value}
            onChange={field.onChange}
            error={errors.photo?.message}
          />
        )}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="lastName"
          label="Фамилия"
          required
          error={errors.lastName?.message}
        >
          <Input
            id="lastName"
            placeholder="Иванова"
            aria-invalid={!!errors.lastName}
            {...register('lastName')}
          />
        </Field>
        <Field
          id="firstName"
          label="Имя"
          required
          error={errors.firstName?.message}
        >
          <Input
            id="firstName"
            placeholder="Айгерим"
            aria-invalid={!!errors.firstName}
            {...register('firstName')}
          />
        </Field>
        <Field id="middleName" label="Отчество">
          <Input
            id="middleName"
            placeholder="Бакытовна"
            {...register('middleName')}
          />
        </Field>
        <Field
          id="birthDate"
          label="Дата рождения"
          required
          error={errors.birthDate?.message}
        >
          <Input
            id="birthDate"
            type="date"
            aria-invalid={!!errors.birthDate}
            {...register('birthDate')}
          />
        </Field>

        <Controller
          control={control}
          name="city"
          render={({ field }) => (
            <Field
              id="city"
              label="Город / регион проживания"
              required
              error={errors.city?.message}
            >
              <ConfigOptionSelect
                id="city"
                category="city"
                value={field.value}
                onChange={field.onChange}
                invalid={!!errors.city}
              />
            </Field>
          )}
        />
        <Field id="district" label="Район города">
          <Input
            id="district"
            placeholder="Аламедин-1"
            {...register('district')}
          />
        </Field>

        <Controller
          control={control}
          name="phone"
          render={({ field }) => (
            <Field
              id="phone"
              label="Мобильный телефон"
              required
              error={errors.phone?.message}
            >
              <Input
                id="phone"
                inputMode="tel"
                placeholder="+996 XXX XXX XXX"
                aria-invalid={!!errors.phone}
                value={field.value}
                onChange={(event) =>
                  field.onChange(formatKgPhoneInput(event.target.value))
                }
              />
            </Field>
          )}
        />
        {/* Same editable list as «Должность» on the Configuration page. */}
        <Controller
          control={control}
          name="vacancy"
          render={({ field }) => (
            <Field
              id="vacancy"
              label="Вакантная должность"
              required
              error={errors.vacancy?.message}
            >
              <ConfigOptionSelect
                id="vacancy"
                category="position"
                value={field.value}
                onChange={field.onChange}
                invalid={!!errors.vacancy}
              />
            </Field>
          )}
        />
      </div>

      <RepeatableBlock
        label="Образование"
        required
        error={errors.education?.message ?? errors.education?.root?.message}
        addLabel="Добавить образование"
        onAdd={() => education.append(emptyEducationRow())}
      >
        {education.fields.map((row, index) => {
          const rowErrors = errors.education?.[index]
          const stillStudying = watch(`education.${index}.stillStudying`)
          return (
            <RowCard
              key={row.id}
              title={`Образование ${index + 1}`}
              removeLabel="Удалить запись об образовании"
              canRemove={education.fields.length > 1}
              onRemove={() => education.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Учебное заведение"
                  required
                  error={rowErrors?.institution?.message}
                  className="sm:col-span-2"
                >
                  <Input
                    placeholder="КНУ им. Баласагына"
                    aria-label="Учебное заведение"
                    aria-invalid={!!rowErrors?.institution}
                    {...register(`education.${index}.institution`)}
                  />
                </Field>
                <Field label="Специальность">
                  <Input
                    placeholder="Экономика"
                    aria-label="Специальность"
                    {...register(`education.${index}.speciality`)}
                  />
                </Field>
                <Field label="Форма обучения">
                  <Input
                    placeholder="Очная"
                    aria-label="Форма обучения"
                    {...register(`education.${index}.form`)}
                  />
                </Field>
                <Field
                  label="Начало"
                  required
                  error={rowErrors?.startDate?.message}
                >
                  <Input
                    type="date"
                    aria-label="Начало обучения"
                    aria-invalid={!!rowErrors?.startDate}
                    {...register(`education.${index}.startDate`)}
                  />
                </Field>
                <Field
                  label="Окончание"
                  required={!stillStudying}
                  error={rowErrors?.endDate?.message}
                  hint={
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-3.5 accent-primary"
                        {...register(`education.${index}.stillStudying`)}
                      />
                      Ещё учусь
                    </label>
                  }
                >
                  <Input
                    type="date"
                    aria-label="Окончание обучения"
                    disabled={stillStudying}
                    aria-invalid={!!rowErrors?.endDate}
                    {...register(`education.${index}.endDate`)}
                  />
                </Field>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>

      <RepeatableBlock
        label="Знание языков"
        required
        error={errors.languages?.message ?? errors.languages?.root?.message}
        addLabel="Добавить язык"
        onAdd={() => languages.append(emptyLanguageRow())}
      >
        {languages.fields.map((row, index) => {
          const rowErrors = errors.languages?.[index]
          return (
            <RowCard
              key={row.id}
              title={`Язык ${index + 1}`}
              removeLabel="Удалить запись о языке"
              canRemove={languages.fields.length > 1}
              onRemove={() => languages.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Язык"
                  required
                  error={rowErrors?.language?.message}
                >
                  <Input
                    placeholder="Кыргызский"
                    aria-label="Язык"
                    aria-invalid={!!rowErrors?.language}
                    {...register(`languages.${index}.language`)}
                  />
                </Field>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-muted-foreground">
                    Уровень 1-5<span className="text-destructive">*</span>
                  </span>
                  <Controller
                    control={control}
                    name={`languages.${index}.level`}
                    render={({ field }) => (
                      <ScaleButtons
                        max={CV_LANGUAGE_LEVEL_MAX}
                        value={field.value ?? null}
                        onChange={field.onChange}
                        ariaLabel="Уровень языка"
                        invalid={!!rowErrors?.level}
                      />
                    )}
                  />
                  <FieldError message={rowErrors?.level?.message} />
                </div>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>
    </SectionCard>
  )
}
