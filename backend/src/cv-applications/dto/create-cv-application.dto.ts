import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BIRTH_DATE_FORMAT_MESSAGE,
  BIRTH_DATE_REGEX,
  normalizeBirthDate,
} from '../../common/birth-date.constants';
import {
  KYRGYZSTAN_PHONE_REGEX,
  PHONE_FORMAT_MESSAGE,
  normalizePhone,
} from '../../common/phone.constants';
import {
  CV_DISLIKES,
  CV_FAVOURITE_TASKS,
  CV_GENDERS,
  CV_LANGUAGE_LEVEL_MAX,
  CV_LANGUAGE_LEVEL_MIN,
  CV_RELATIVE_CONVICTION_ANSWERS,
  CV_SELF_RATING_MAX,
  CV_SELF_RATING_MIN,
  CV_SELF_RATING_TRAITS,
  type CvGender,
  type CvRelativeConvictionAnswer,
} from '../cv-questionnaire.constants';
import {
  ArrayNotEmptyUnless,
  EndDateAgreesWithStillStudying,
} from './cv-validators';

// Short one-line answers (names, organisations, picklist values).
const MAX_TEXT_LENGTH = 255;
// Free-form answers (essays, achievements, examples).
const MAX_LONG_TEXT_LENGTH = 5000;
// A questionnaire with more rows than this is not a CV, it is an attack.
const MAX_ROWS = 30;

// Trims a string, and turns a blank one into null. Optional text fields arrive
// as "" from an untouched input; storing "" and null for the same fact would
// force every reader to check both.
const trimToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CvEducationEntryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  institution: string;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  speciality: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  form: string | null = null;

  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'startDate must be YYYY-MM-DD' })
  startDate: string;

  // Null exactly when `stillStudying` is true; the pair is checked on
  // `stillStudying`, which is never skipped as optional.
  @ValidateIf((entry: CvEducationEntryDto) => entry.stillStudying !== true)
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'endDate must be YYYY-MM-DD' })
  endDate: string | null = null;

  @EndDateAgreesWithStillStudying()
  @IsBoolean()
  stillStudying: boolean;
}

export class CvLanguageEntryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  language: string;

  @IsInt()
  @Min(CV_LANGUAGE_LEVEL_MIN)
  @Max(CV_LANGUAGE_LEVEL_MAX)
  level: number;
}

export class CvExperienceEntryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  organization: string;

  @IsOptional()
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'startDate must be YYYY-MM-DD' })
  startDate: string | null = null;

  @IsOptional()
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'endDate must be YYYY-MM-DD' })
  endDate: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  position: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  achievements: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  leaveReason: string | null = null;
}

// One person in «Состав семьи». Age is not accepted from the client: it is
// derived from the date of birth when displayed, so the two cannot disagree.
export class CvFamilyMemberDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  relation: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  fullName: string;

  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'birthDate must be YYYY-MM-DD' })
  birthDate: string;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  workplace: string | null = null;
}

export class CvSelfRatingDto {
  @IsIn([...CV_SELF_RATING_TRAITS])
  trait: string;

  @IsInt()
  @Min(CV_SELF_RATING_MIN)
  @Max(CV_SELF_RATING_MAX)
  score: number;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  example: string | null = null;
}

// The identity questions of «Раздел 1» that are not columns. `gender` is the
// only required one — the others are free text a candidate may legitimately
// leave blank, and a rejected submission over a missing национальность would
// cost more than the blank does.
export class CvPersonalDto {
  @IsIn([...CV_GENDERS])
  gender: CvGender;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  nationality: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  citizenship: string | null = null;

  // «Паспорт: серия и номер» and «кем выдан» — kept as two answers because they
  // are two facts; joining them would make either unsearchable by eye.
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  passportNumber: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  passportIssuedBy: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  homeAddress: string | null = null;
}

// «Раздел 2. Дополнительные сведения». Every answer is optional and every one
// that can run to a list of entries (труды, повышение квалификации, поездки,
// выборные органы, награды) gets the long limit.
export class CvServiceRecordDto {
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  party: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  academicDegree: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  scientificWorks: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  professionalDevelopment: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  concurrentEmployment: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  staysAbroad: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  electedBodies: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  governmentAwards: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  specialTitles: string | null = null;

  // «Отношение к воинской обязанности и воинское звание / ВУС» — one answer,
  // because the form asks it as one question.
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  militaryService: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  militaryOffice: string | null = null;
}

export class CvMotivationDto {
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  attraction: string | null = null;

  @IsArray()
  @ArrayNotEmptyUnless('favouriteTasksOther')
  @ArrayUnique()
  @IsIn([...CV_FAVOURITE_TASKS], { each: true })
  favouriteTasks: string[];

  // «Другое:» — free text that stands alongside the fixed options.
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  favouriteTasksOther: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  plans: string | null = null;

  @IsArray()
  @ArrayNotEmptyUnless('dislikesOther')
  @ArrayUnique()
  @IsIn([...CV_DISLIKES], { each: true })
  dislikes: string[];

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  dislikesOther: string | null = null;
}

export class CvBehaviouralDto {
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  hardestSituation: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  biggestMistake: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  conflict: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  extraResponsibility: string | null = null;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  achievement: string | null = null;
}

// The questionnaire as posted by the public form. The photo and the attached
// documents travel as separate multipart parts, not in this object.
//
// Client-side zod validation mirrors these rules for UX; this DTO is the
// security boundary — the endpoint is public and its input is untrusted.
export class CreateCvApplicationDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  lastName: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  firstName: string;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  middleName: string | null = null;

  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: BIRTH_DATE_FORMAT_MESSAGE })
  birthDate: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  city: string;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  district: string | null = null;

  @Transform(normalizePhone)
  @IsString()
  @Matches(KYRGYZSTAN_PHONE_REGEX, { message: PHONE_FORMAT_MESSAGE })
  phone: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  vacancy: string;

  // @IsObject guards the group itself: @ValidateNested has nothing to descend
  // into when the whole object is missing, and says nothing — which would store
  // an `answers` document with the key absent rather than reject the request.
  @IsObject()
  @ValidateNested()
  @Type(() => CvPersonalDto)
  personal: CvPersonalDto;

  @IsObject()
  @ValidateNested()
  @Type(() => CvServiceRecordDto)
  serviceRecord: CvServiceRecordDto;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => CvEducationEntryDto)
  education: CvEducationEntryDto[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => CvLanguageEntryDto)
  languages: CvLanguageEntryDto[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => CvExperienceEntryDto)
  experience: CvExperienceEntryDto[];

  @IsObject()
  @ValidateNested()
  @Type(() => CvMotivationDto)
  motivation: CvMotivationDto;

  @IsObject()
  @ValidateNested()
  @Type(() => CvBehaviouralDto)
  behavioural: CvBehaviouralDto;

  // Exactly one entry per trait — checked by size plus @ArrayUnique on `trait`,
  // which together admit only a complete, duplicate-free set.
  @IsArray()
  @ArrayMinSize(CV_SELF_RATING_TRAITS.length)
  @ArrayMaxSize(CV_SELF_RATING_TRAITS.length)
  @ArrayUnique((rating: CvSelfRatingDto) => rating.trait)
  @ValidateNested({ each: true })
  @Type(() => CvSelfRatingDto)
  selfRatings: CvSelfRatingDto[];

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => CvFamilyMemberDto)
  family: CvFamilyMemberDto[];

  @IsIn([...CV_RELATIVE_CONVICTION_ANSWERS])
  relativesConvicted: CvRelativeConvictionAnswer;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  aboutMe: string | null = null;

  // «Подтверждаю согласие на проверку предоставленных данных.» — the form
  // cannot be submitted without it, so anything but `true` is a rejected
  // request rather than a stored `false`.
  @IsBoolean()
  @Equals(true, { message: 'consent is required' })
  consent: boolean;
}
