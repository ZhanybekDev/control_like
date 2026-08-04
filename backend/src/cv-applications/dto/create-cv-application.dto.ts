import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayNotEmpty,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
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
  CV_INTERESTS,
  CV_LANGUAGE_LEVEL_MAX,
  CV_LANGUAGE_LEVEL_MIN,
  CV_MAX_INTERESTS,
  CV_PRIORITY_ITEMS,
  CV_SELF_RATING_MAX,
  CV_SELF_RATING_MIN,
  CV_SELF_RATING_TRAITS,
} from '../cv-questionnaire.constants';
import {
  ArrayNotEmptyUnless,
  EndDateAgreesWithStillStudying,
} from './cv-validators';

// Short one-line answers (names, organisations, picklist values).
const MAX_TEXT_LENGTH = 255;
// Free-form answers (essays, achievements, examples).
const MAX_LONG_TEXT_LENGTH = 5000;
// Salary figures are integers in som; the cap only rules out absurd input.
const MAX_SALARY = 100_000_000;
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

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_TEXT_LENGTH)
  usedWhere: string | null = null;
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

export class CvPriorityDto {
  @IsIn([...CV_PRIORITY_ITEMS])
  item: string;

  @IsInt()
  @Min(1)
  @Max(CV_PRIORITY_ITEMS.length)
  rank: number;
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

// The questionnaire as posted by the public form. The photo travels as a
// separate multipart part, not in this object.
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
  @IsEmail()
  @MaxLength(MAX_TEXT_LENGTH)
  email: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  vacancy: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TEXT_LENGTH)
  shift: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_SALARY)
  minSalary: number | null = null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_SALARY)
  desiredSalary: number | null = null;

  @IsOptional()
  @Transform(normalizeBirthDate)
  @IsString()
  @Matches(BIRTH_DATE_REGEX, { message: 'availableFrom must be YYYY-MM-DD' })
  availableFrom: string | null = null;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(CV_MAX_INTERESTS)
  @ArrayUnique()
  @IsIn([...CV_INTERESTS], { each: true })
  interests: string[];

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(MAX_LONG_TEXT_LENGTH)
  interestsReason: string | null = null;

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

  @ValidateNested()
  @Type(() => CvMotivationDto)
  motivation: CvMotivationDto;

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

  // Every item ranked, every rank used once. Uniqueness is asserted on both
  // axes: unique items + unique ranks + fixed size means the ranks are exactly
  // 1..10 in some order, with no third check needed.
  @IsArray()
  @ArrayMinSize(CV_PRIORITY_ITEMS.length)
  @ArrayMaxSize(CV_PRIORITY_ITEMS.length)
  @ArrayUnique((priority: CvPriorityDto) => priority.item)
  @ArrayUnique((priority: CvPriorityDto) => priority.rank)
  @ValidateNested({ each: true })
  @Type(() => CvPriorityDto)
  priorities: CvPriorityDto[];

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
