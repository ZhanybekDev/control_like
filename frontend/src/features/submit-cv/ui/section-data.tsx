import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  CV_INTERESTS,
  CV_LANGUAGE_LEVEL_MAX,
} from '@/entities/cv-application'
import { formatKgPhoneInput } from '@/shared/lib'
import { Button, Input } from '@/shared/ui'
import {
  emptyEducationRow,
  emptyLanguageRow,
  type CvFormValues,
} from '../model/schema'
import {
  CharacterCounter,
  CheckboxGroup,
  Field,
  FieldError,
  ScaleButtons,
  SectionCard,
  TableHeaderRow,
  TableScroll,
} from './form-controls'
import { PhotoPicker } from './photo-picker'

const EDUCATION_COLUMNS = [
  { label: 'Учебное заведение / курсы', required: true, width: 'w-52 shrink-0' },
  { label: 'Специальность', width: 'w-40 shrink-0' },
  { label: 'Форма', width: 'w-32 shrink-0' },
  { label: 'Начало', required: true, width: 'w-36 shrink-0' },
  { label: 'Окончание / курс', required: true, width: 'flex-1' },
] as const

const LANGUAGE_COLUMNS = [
  { label: 'Язык', width: 'w-52 shrink-0' },
  { label: 'Уровень 1-5', required: true, width: 'w-56 shrink-0' },
  { label: 'Где применяли', width: 'flex-1' },
] as const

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
          <Input id="middleName" placeholder="Бакытовна" {...register('middleName')} />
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
          <Input id="district" placeholder="Аламедин-1" {...register('district')} />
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
                category="vacancy"
                value={field.value}
                onChange={field.onChange}
                invalid={!!errors.vacancy}
              />
            </Field>
          )}
        />

        <Field id="email" label="E-mail" required error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            placeholder="name@mail.com"
            aria-invalid={!!errors.email}
            {...register('email')}
          />
        </Field>
        <Controller
          control={control}
          name="shift"
          render={({ field }) => (
            <Field
              id="shift"
              label="Желаемая смена"
              required
              error={errors.shift?.message}
            >
              <ConfigOptionSelect
                id="shift"
                category="shift"
                value={field.value}
                onChange={field.onChange}
                invalid={!!errors.shift}
              />
            </Field>
          )}
        />
      </div>

      <Controller
        control={control}
        name="interests"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              Какое направление вам наиболее интересно? (1-2 варианта)
              <span className="text-destructive">*</span>
            </span>
            <CheckboxGroup
              options={CV_INTERESTS}
              selected={field.value}
              onSelectedChange={field.onChange}
              error={errors.interests?.message}
            />
          </div>
        )}
      />

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="interestsReason"
          className="text-sm font-medium text-muted-foreground"
        >
          Почему именно это направление?
        </label>
        <textarea
          id="interestsReason"
          rows={3}
          className="min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          {...register('interestsReason')}
        />
        <CharacterCounter value={watch('interestsReason')} />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          Образование и курсы<span className="text-destructive">*</span>
        </span>
        <TableScroll>
          <TableHeaderRow columns={EDUCATION_COLUMNS} />
          {education.fields.map((row, index) => {
            const rowErrors = errors.education?.[index]
            const stillStudying = watch(`education.${index}.stillStudying`)
            return (
              <div key={row.id} className="flex gap-2 border-b border-border/60 py-2">
                <div className="w-52 shrink-0">
                  <Input
                    placeholder="КНУ им. Баласагына"
                    aria-label="Учебное заведение"
                    aria-invalid={!!rowErrors?.institution}
                    {...register(`education.${index}.institution`)}
                  />
                  <FieldError message={rowErrors?.institution?.message} />
                </div>
                <Input
                  className="w-40 shrink-0"
                  placeholder="Экономика"
                  aria-label="Специальность"
                  {...register(`education.${index}.speciality`)}
                />
                <Input
                  className="w-32 shrink-0"
                  placeholder="Очная"
                  aria-label="Форма обучения"
                  {...register(`education.${index}.form`)}
                />
                <div className="w-36 shrink-0">
                  <Input
                    type="date"
                    aria-label="Начало обучения"
                    aria-invalid={!!rowErrors?.startDate}
                    {...register(`education.${index}.startDate`)}
                  />
                  <FieldError message={rowErrors?.startDate?.message} />
                </div>
                <div className="flex flex-1 flex-col gap-1">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      {...register(`education.${index}.stillStudying`)}
                    />
                    Ещё учусь
                  </label>
                  <Input
                    type="date"
                    aria-label="Окончание обучения"
                    disabled={stillStudying}
                    aria-invalid={!!rowErrors?.endDate}
                    {...register(`education.${index}.endDate`)}
                  />
                  <FieldError message={rowErrors?.endDate?.message} />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Удалить запись об образовании"
                  disabled={education.fields.length === 1}
                  onClick={() => education.remove(index)}
                >
                  <Trash2 />
                </Button>
              </div>
            )
          })}
        </TableScroll>
        <FieldError message={errors.education?.message ?? errors.education?.root?.message} />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => education.append(emptyEducationRow())}
          >
            <Plus />
            Добавить запись
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          Знание языков<span className="text-destructive">*</span>
        </span>
        <TableScroll>
          <TableHeaderRow columns={LANGUAGE_COLUMNS} />
          {languages.fields.map((row, index) => {
            const rowErrors = errors.languages?.[index]
            return (
              <div key={row.id} className="flex gap-2 border-b border-border/60 py-2">
                <div className="w-52 shrink-0">
                  <Input
                    placeholder="Кыргызский"
                    aria-label="Язык"
                    aria-invalid={!!rowErrors?.language}
                    {...register(`languages.${index}.language`)}
                  />
                  <FieldError message={rowErrors?.language?.message} />
                </div>
                <div className="w-56 shrink-0">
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
                <Input
                  className="flex-1"
                  placeholder="Работа с клиентами"
                  aria-label="Где применяли язык"
                  {...register(`languages.${index}.usedWhere`)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Удалить запись о языке"
                  disabled={languages.fields.length === 1}
                  onClick={() => languages.remove(index)}
                >
                  <Trash2 />
                </Button>
              </div>
            )
          })}
        </TableScroll>
        <FieldError message={errors.languages?.message ?? errors.languages?.root?.message} />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => languages.append(emptyLanguageRow())}
          >
            <Plus />
            Добавить запись
          </Button>
        </div>
      </div>
    </SectionCard>
  )
}
