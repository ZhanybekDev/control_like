import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type FindOptionsSelect } from 'typeorm';
import type { CvDocumentKind } from './cv-questionnaire.constants';
import { CreateCvApplicationDto } from './dto/create-cv-application.dto';
import { UpdateCvStatusDto } from './dto/update-cv-status.dto';
import {
  CvApplication,
  type CvAnswers,
} from './entities/cv-application.entity';
import { CvDocument } from './entities/cv-document.entity';

// A row of the admin list: the columns the table shows, without the answers
// document and without the photo bytes. Sending either to a list of dozens of
// rows would move megabytes to render a table of names.
export type CvApplicationSummary = Omit<
  CvApplication,
  'answers' | 'photo' | 'documents'
>;

// What the admin detail view needs: the questionnaire plus which attachments
// exist, without their bytes — those are fetched one at a time when opened.
export interface CvDocumentInfo {
  kind: CvDocumentKind;
  fileName: string;
  mime: string;
}

export type CvApplicationDetail = Omit<CvApplication, 'photo' | 'documents'> & {
  documents: CvDocumentInfo[];
};

// A stored binary, ready to be streamed back.
export interface CvFile {
  buffer: Buffer;
  mime: string;
  fileName?: string;
}

// An attachment as it arrives from the upload.
export interface IncomingDocument {
  kind: CvDocumentKind;
  buffer: Buffer;
  mime: string;
  fileName: string;
}

// Object form, not the array form: the entity has a `shift`-like collision risk
// with array prototype members, and TypeORM reads those as conflicting keys.
const SUMMARY_SELECT: FindOptionsSelect<CvApplication> = {
  id: true,
  status: true,
  lastName: true,
  firstName: true,
  middleName: true,
  birthDate: true,
  city: true,
  district: true,
  phone: true,
  vacancy: true,
  photoMime: true,
  createdAt: true,
  updatedAt: true,
};

const PHOTO_SELECT: FindOptionsSelect<CvApplication> = {
  id: true,
  photo: true,
  photoMime: true,
};

@Injectable()
export class CvApplicationsService {
  constructor(
    @InjectRepository(CvApplication)
    private readonly applications: Repository<CvApplication>,
    @InjectRepository(CvDocument)
    private readonly documents: Repository<CvDocument>,
  ) {}

  // Splits the validated payload into the queryable columns and the `answers`
  // document, then stores whichever attachments came with it. The split is the
  // only place that knows which is which.
  async create(
    dto: CreateCvApplicationDto,
    photo: CvFile,
    documents: IncomingDocument[],
  ): Promise<CvApplicationSummary> {
    const answers: CvAnswers = {
      personal: dto.personal,
      serviceRecord: dto.serviceRecord,
      education: dto.education,
      languages: dto.languages,
      experience: dto.experience,
      motivation: dto.motivation,
      behavioural: dto.behavioural,
      selfRatings: dto.selfRatings,
      family: dto.family,
      relativesConvicted: dto.relativesConvicted,
      aboutMe: dto.aboutMe,
      consent: dto.consent,
    };

    const saved = await this.applications.save(
      this.applications.create({
        status: 'new',
        photo: photo.buffer,
        photoMime: photo.mime,
        lastName: dto.lastName,
        firstName: dto.firstName,
        middleName: dto.middleName,
        birthDate: dto.birthDate,
        city: dto.city,
        district: dto.district,
        phone: dto.phone,
        vacancy: dto.vacancy,
        answers,
      }),
    );

    if (documents.length > 0) {
      await this.documents.save(
        documents.map((document) =>
          this.documents.create({
            applicationId: saved.id,
            kind: document.kind,
            content: document.buffer,
            mime: document.mime,
            fileName: document.fileName,
          }),
        ),
      );
    }

    // `save` echoes back what it was given, photo bytes included. Strip them so
    // no caller accidentally serialises the image into a JSON response.
    return this.toSummary(saved);
  }

  findAll(): Promise<CvApplicationSummary[]> {
    return this.applications.find({
      select: SUMMARY_SELECT,
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: number): Promise<CvApplicationDetail> {
    const application = await this.applications.findOne({ where: { id } });
    if (!application) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    // Listed separately so the bytes stay behind select:false — the detail view
    // needs to know an attachment exists, not to carry it.
    const documents = await this.documents.find({
      where: { applicationId: id },
      select: { kind: true, fileName: true, mime: true },
      order: { kind: 'ASC' },
    });
    return { ...application, documents };
  }

  // Bytes live behind select:false, so they are fetched explicitly and only
  // when the image itself is being served.
  async getPhoto(id: number): Promise<CvFile> {
    const application = await this.applications.findOne({
      where: { id },
      select: PHOTO_SELECT,
    });
    if (!application) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    return { buffer: application.photo, mime: application.photoMime };
  }

  async getDocument(id: number, kind: CvDocumentKind): Promise<CvFile> {
    const document = await this.documents.findOne({
      where: { applicationId: id, kind },
      select: { id: true, content: true, mime: true, fileName: true },
    });
    if (!document) {
      throw new NotFoundException(
        `Document ${kind} of application ${id} not found`,
      );
    }
    return {
      buffer: document.content,
      mime: document.mime,
      fileName: document.fileName,
    };
  }

  // Targeted UPDATE rather than load-mutate-save: the loaded entity has no
  // photo (select:false), and round-tripping it through `save` would risk
  // writing that absence back to the row.
  async updateStatus(
    id: number,
    dto: UpdateCvStatusDto,
  ): Promise<CvApplicationSummary> {
    const result = await this.applications.update(id, { status: dto.status });
    if (result.affected === 0) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    const updated = await this.applications.findOne({
      where: { id },
      select: SUMMARY_SELECT,
    });
    if (!updated) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    return updated;
  }

  // Attachments go with the row — the FK cascades on delete.
  async remove(id: number): Promise<void> {
    const result = await this.applications.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
  }

  private toSummary(application: CvApplication): CvApplicationSummary {
    const summary = { ...application } as Partial<CvApplication>;
    delete summary.photo;
    delete summary.answers;
    delete summary.documents;
    return summary as CvApplicationSummary;
  }
}
