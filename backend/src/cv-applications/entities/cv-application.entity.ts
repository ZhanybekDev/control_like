import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  CvGender,
  CvRelativeConvictionAnswer,
} from '../cv-questionnaire.constants';
import { CvDocument } from './cv-document.entity';

// Review state of a candidate questionnaire. `new` until an admin touches it.
export const CV_STATUSES = ['new', 'reviewed', 'invited', 'rejected'] as const;
export type CvStatus = (typeof CV_STATUSES)[number];

// One row of «Образование». `endDate` is null exactly when the candidate ticked
// «Ещё учусь» — the two carry the same fact, so validation keeps them
// consistent rather than trusting either alone.
export interface CvEducationEntry {
  institution: string;
  speciality: string | null;
  form: string | null;
  startDate: string;
  endDate: string | null;
  stillStudying: boolean;
}

// One row of «Знание языков». `level` is the 1–5 scale from the form.
export interface CvLanguageEntry {
  language: string;
  level: number;
}

// One row of «Опыт работы». Only the organisation is required — the section
// invites internships and study projects, which often have no formal dates.
export interface CvExperienceEntry {
  organization: string;
  startDate: string | null;
  endDate: string | null;
  position: string | null;
  achievements: string | null;
  leaveReason: string | null;
}

// One row of «Состав семьи». Age is not stored: it is derived from `birthDate`
// on display, so the two can never disagree as the record ages.
export interface CvFamilyMember {
  relation: string;
  fullName: string;
  birthDate: string;
  workplace: string | null;
}

// One line of «Раздел 6. Самооценка»: a 1–5 score plus an optional example.
export interface CvSelfRating {
  trait: string;
  score: number;
  example: string | null;
}

export interface CvMotivation {
  attraction: string | null;
  favouriteTasks: string[];
  favouriteTasksOther: string | null;
  plans: string | null;
  dislikes: string[];
  dislikesOther: string | null;
}

export interface CvBehavioural {
  hardestSituation: string | null;
  biggestMistake: string | null;
  conflict: string | null;
  extraResponsibility: string | null;
  achievement: string | null;
}

// The identity half of «Раздел 1» beyond the columns: the personnel-record
// facts the admin reads but never filters by. The form requires `gender` and
// leaves the rest optional; it is nullable here all the same, because
// questionnaires submitted before this section existed never answered it and
// backfilling a guess would put invented data in a personnel record.
export interface CvPersonal {
  gender: CvGender | null;
  nationality: string | null;
  citizenship: string | null;
  passportNumber: string | null;
  passportIssuedBy: string | null;
  homeAddress: string | null;
}

// «Раздел 2. Дополнительные сведения» — the служебные questions of the classic
// личный листок по учёту кадров. All optional: most candidates belong to no
// party, hold no degree and have no awards, and forcing ten «не имею» answers
// would buy noise rather than data.
export interface CvServiceRecord {
  party: string | null;
  academicDegree: string | null;
  scientificWorks: string | null;
  professionalDevelopment: string | null;
  concurrentEmployment: string | null;
  staysAbroad: string | null;
  electedBodies: string | null;
  governmentAwards: string | null;
  specialTitles: string | null;
  militaryService: string | null;
  militaryOffice: string | null;
}

// Everything the admin reads but never queries by. Kept as one jsonb document so
// that adding or rewording a question is a form change, not a migration — the
// same trade-off already made for `monitored_post.likers/comments`.
export interface CvAnswers {
  personal: CvPersonal;
  serviceRecord: CvServiceRecord;
  education: CvEducationEntry[];
  languages: CvLanguageEntry[];
  experience: CvExperienceEntry[];
  motivation: CvMotivation;
  behavioural: CvBehavioural;
  selfRatings: CvSelfRating[];
  family: CvFamilyMember[];
  relativesConvicted: CvRelativeConvictionAnswer;
  aboutMe: string | null;
  consent: boolean;
}

// A candidate's questionnaire, submitted from the public «Анкета» page.
//
// Deliberately unrelated to `account` and to `account_submission`: this is an
// applicant who does not work here, and approving one hires nobody. Admins read
// and triage; nothing downstream consumes the row.
//
// Shape is hybrid on purpose. Columns are exactly the fields the admin list
// searches, filters and sorts on; everything else lives in `answers`.
@Entity('cv_application')
export class CvApplication {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_cv_application_status')
  @Column({ type: 'varchar', default: 'new' })
  status: CvStatus;

  // Photo bytes. select:false keeps them out of list queries — the admin table
  // renders dozens of rows and must not drag megabytes along.
  @Column({ type: 'bytea', select: false })
  photo: Buffer;

  @Column({ type: 'varchar' })
  photoMime: string;

  @Column()
  lastName: string;

  @Column()
  firstName: string;

  @Column({ type: 'varchar', nullable: true })
  middleName: string | null;

  // ISO date-only "YYYY-MM-DD".
  @Column({ type: 'varchar' })
  birthDate: string;

  // Picked from the editable `config_option` lists — `city` for the city and
  // `position` for the vacancy, the same list the employee forms use. Stored as
  // plain strings, not foreign keys: deleting an option later must not rewrite
  // submitted answers.
  @Column()
  city: string;

  @Column({ type: 'varchar', nullable: true })
  district: string | null;

  // Canonical Kyrgyzstan form +996XXXXXXXXX.
  @Column()
  phone: string;

  @Column()
  vacancy: string;

  @Column({ type: 'jsonb' })
  answers: CvAnswers;

  @OneToMany(() => CvDocument, (document) => document.application)
  documents: CvDocument[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
