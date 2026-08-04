import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { CvDocumentKind } from '../cv-questionnaire.constants';
import { CvApplication } from './cv-application.entity';

// A file a candidate attached: диплом, справка о несудимости, справка из
// наркодиспансера.
//
// A separate table rather than three more columns on `cv_application`: the bytes
// are large, each attachment is optional, and the list query must never touch
// them. One row per kind per application, so re-uploading replaces rather than
// accumulates.
@Entity('cv_document')
@Unique('UQ_cv_document_application_kind', ['applicationId', 'kind'])
export class CvDocument {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_cv_document_application')
  @Column()
  applicationId: number;

  @ManyToOne(() => CvApplication, (application) => application.documents, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'applicationId' })
  application: CvApplication;

  @Column({ type: 'varchar' })
  kind: CvDocumentKind;

  // select:false — the same reason as the photo: never dragged into a list.
  @Column({ type: 'bytea', select: false })
  content: Buffer;

  @Column({ type: 'varchar' })
  mime: string;

  // The candidate's own file name, shown to the admin so a wrong attachment is
  // recognisable before it is opened.
  @Column({ type: 'varchar' })
  fileName: string;

  @CreateDateColumn()
  createdAt: Date;
}
