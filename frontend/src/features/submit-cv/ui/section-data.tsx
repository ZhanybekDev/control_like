import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  CV_GENDER_LABELS,
  CV_GENDERS,
  CV_LANGUAGE_LEVEL_MAX,
} from '@/entities/cv-application'
import { formatKgPhoneInput } from '@/shared/lib'
import { DatePicker, Input } from '@/shared/ui'
import {
  emptyEducationRow,
  emptyLanguageRow,
  type CvFormValues,
} from '../model/schema'
import {
  Field,
  FieldError,
  NativeSelect,
  RepeatableBlock,
  RowCard,
  ScaleButtons,
  SectionCard,
} from './form-controls'
import { PhotoPicker } from './photo-picker'

const GENDER_OPTIONS = CV_GENDERS.map((gender) => ({
  value: gender,
  label: CV_GENDER_LABELS[gender],
}))

const DRAFT_HINT_KEY = 'cvForm.draftHint'

export function SectionData({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation()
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
          label={t('cvForm.lastName')}
          required
          error={errors.lastName?.message}
        >
          <Input
            id="lastName"
            placeholder={t('cvForm.lastNamePlaceholder')}
            aria-invalid={!!errors.lastName}
            {...register('lastName')}
          />
        </Field>
        <Field
          id="firstName"
          label={t('cvForm.firstName')}
          required
          error={errors.firstName?.message}
        >
          <Input
            id="firstName"
            placeholder={t('cvForm.firstNamePlaceholder')}
            aria-invalid={!!errors.firstName}
            {...register('firstName')}
          />
        </Field>
        <Field
          id="middleName"
          label={t('cvForm.middleName')}
          error={errors.middleName?.message}
        >
          <Input
            id="middleName"
            placeholder={t('cvForm.middleNamePlaceholder')}
            aria-invalid={!!errors.middleName}
            {...register('middleName')}
          />
        </Field>
        <Field
          id="birthDate"
          label={t('fields.birthDate')}
          required
          error={errors.birthDate?.message}
        >
          <Controller
            control={control}
            name="birthDate"
            render={({ field }) => (
              <DatePicker
                id="birthDate"
                className="w-full"
                allowEmpty
                invalid={!!errors.birthDate}
                value={field.value ?? ''}
                onChange={field.onChange}
              />
            )}
          />
        </Field>

        <Controller
          control={control}
          name="personal.gender"
          render={({ field }) => (
            <Field
              id="gender"
              label={t('cv.gender')}
              required
              error={errors.personal?.gender?.message}
            >
              <NativeSelect
                id="gender"
                value={field.value}
                onChange={field.onChange}
                options={GENDER_OPTIONS}
                invalid={!!errors.personal?.gender}
              />
            </Field>
          )}
        />
        <Field
          id="nationality"
          label={t('cv.nationality')}
          error={errors.personal?.nationality?.message}
        >
          <Input
            id="nationality"
            placeholder={t('cvForm.nationalityPlaceholder')}
            aria-invalid={!!errors.personal?.nationality}
            {...register('personal.nationality')}
          />
        </Field>
        <Field
          id="citizenship"
          label={t('cv.citizenship')}
          error={errors.personal?.citizenship?.message}
        >
          <Input
            id="citizenship"
            placeholder={t('cvForm.citizenshipPlaceholder')}
            aria-invalid={!!errors.personal?.citizenship}
            {...register('personal.citizenship')}
          />
        </Field>

        <Controller
          control={control}
          name="city"
          render={({ field }) => (
            <Field
              id="city"
              label={t('cvForm.cityRegion')}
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
        <Field
          id="district"
          label={t('cvForm.district')}
          error={errors.district?.message}
        >
          <Input
            id="district"
            placeholder={t('cvForm.districtPlaceholder')}
            aria-invalid={!!errors.district}
            {...register('district')}
          />
        </Field>

        <Controller
          control={control}
          name="phone"
          render={({ field }) => (
            <Field
              id="phone"
              label={t('cvForm.mobilePhone')}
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
              label={t('cvForm.vacancy')}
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

        {/* The only two boxes kept out of the saved draft — the page is public
            and may be filled in on a shared computer. Said plainly here, so an
            empty box after a reload is expected rather than a lost answer. */}
        <Field
          id="passportNumber"
          label={t('cvForm.passportNumber')}
          error={errors.personal?.passportNumber?.message}
          hint={<p className="text-xs text-muted-foreground">{t(DRAFT_HINT_KEY)}</p>}
        >
          <Input
            id="passportNumber"
            placeholder="ID 1234567"
            aria-invalid={!!errors.personal?.passportNumber}
            {...register('personal.passportNumber')}
          />
        </Field>
        <Field
          id="passportIssuedBy"
          label={t('cv.passportIssuer')}
          error={errors.personal?.passportIssuedBy?.message}
          hint={<p className="text-xs text-muted-foreground">{t(DRAFT_HINT_KEY)}</p>}
        >
          <Input
            id="passportIssuedBy"
            placeholder={t('cvForm.passportIssuerPlaceholder')}
            aria-invalid={!!errors.personal?.passportIssuedBy}
            {...register('personal.passportIssuedBy')}
          />
        </Field>
        <Field
          id="homeAddress"
          label={t('cv.address')}
          className="sm:col-span-2"
          error={errors.personal?.homeAddress?.message}
        >
          <Input
            id="homeAddress"
            placeholder={t('cvForm.addressPlaceholder')}
            aria-invalid={!!errors.personal?.homeAddress}
            {...register('personal.homeAddress')}
          />
        </Field>
      </div>

      <RepeatableBlock
        label={t('cv.sections.education')}
        required
        error={errors.education?.message ?? errors.education?.root?.message}
        addLabel={t('cvForm.addEducation')}
        onAdd={() => education.append(emptyEducationRow())}
      >
        {education.fields.map((row, index) => {
          const rowErrors = errors.education?.[index]
          const stillStudying = watch(`education.${index}.stillStudying`)
          return (
            <RowCard
              key={row.id}
              title={`Образование ${index + 1}`}
              removeLabel={t('cvForm.removeEducation')}
              canRemove={education.fields.length > 1}
              onRemove={() => education.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t('cv.education.institution')}
                  required
                  error={rowErrors?.institution?.message}
                  className="sm:col-span-2"
                >
                  <Input
                    placeholder={t('cvForm.institutionPlaceholder')}
                    aria-label={t('cv.education.institution')}
                    aria-invalid={!!rowErrors?.institution}
                    {...register(`education.${index}.institution`)}
                  />
                </Field>
                <Field
                  label={t('cv.education.speciality')}
                  error={rowErrors?.speciality?.message}
                >
                  <Input
                    placeholder={t('cvForm.specialityPlaceholder')}
                    aria-label={t('cv.education.speciality')}
                    aria-invalid={!!rowErrors?.speciality}
                    {...register(`education.${index}.speciality`)}
                  />
                </Field>
                <Field
                  label={t('cvForm.studyForm')}
                  error={rowErrors?.form?.message}
                >
                  <Input
                    placeholder={t('cvForm.studyFormPlaceholder')}
                    aria-label={t('cvForm.studyForm')}
                    aria-invalid={!!rowErrors?.form}
                    {...register(`education.${index}.form`)}
                  />
                </Field>
                <Field
                  label={t('cv.education.start')}
                  required
                  error={rowErrors?.startDate?.message}
                >
                  <Controller
                    control={control}
                    name={`education.${index}.startDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel={t('cvForm.studyStart')}
                        invalid={!!rowErrors?.startDate}
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field
                  label={t('cv.education.end')}
                  required={!stillStudying}
                  error={rowErrors?.endDate?.message}
                  hint={
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-3.5 accent-primary"
                        {...register(`education.${index}.stillStudying`)}
                      />
                      {t('cvForm.escheUchus')}
                    </label>
                  }
                >
                  <Controller
                    control={control}
                    name={`education.${index}.endDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel={t('cvForm.studyEnd')}
                        disabled={stillStudying}
                        invalid={!!rowErrors?.endDate}
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>

      <RepeatableBlock
        label={t('cv.sections.languages')}
        required
        error={errors.languages?.message ?? errors.languages?.root?.message}
        addLabel={t('cvForm.addLanguage')}
        onAdd={() => languages.append(emptyLanguageRow())}
      >
        {languages.fields.map((row, index) => {
          const rowErrors = errors.languages?.[index]
          return (
            <RowCard
              key={row.id}
              title={`Язык ${index + 1}`}
              removeLabel={t('cvForm.removeLanguage')}
              canRemove={languages.fields.length > 1}
              onRemove={() => languages.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t('cv.languages.language')}
                  required
                  error={rowErrors?.language?.message}
                >
                  <Input
                    placeholder={t('cvForm.languagePlaceholder')}
                    aria-label={t('cv.languages.language')}
                    aria-invalid={!!rowErrors?.language}
                    {...register(`languages.${index}.language`)}
                  />
                </Field>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium text-muted-foreground">
                    {t('cvForm.uroven')}<span className="text-destructive">*</span>
                  </span>
                  <Controller
                    control={control}
                    name={`languages.${index}.level`}
                    render={({ field }) => (
                      <ScaleButtons
                        max={CV_LANGUAGE_LEVEL_MAX}
                        value={field.value ?? null}
                        onChange={field.onChange}
                        ariaLabel={t('cvForm.languageLevel')}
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
