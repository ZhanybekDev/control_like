import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type FindOptionsSelect } from 'typeorm';
import { CreateCvApplicationDto } from './dto/create-cv-application.dto';
import { UpdateCvStatusDto } from './dto/update-cv-status.dto';
import {
  CvApplication,
  type CvAnswers,
} from './entities/cv-application.entity';

// A row of the admin list: the columns the table shows, without the answers
// document and without the photo bytes. Sending either to a list of dozens of
// rows would move megabytes to render a table of names.
export type CvApplicationSummary = Omit<CvApplication, 'answers' | 'photo'>;

// The photo as stored, ready to be streamed back.
export interface CvPhoto {
  buffer: Buffer;
  mime: string;
}

// Object form, not the array form: the entity has a `shift` column, and an
// array literal carries `Array.prototype.shift`, which TypeORM's
// FindOptionsSelect then reads as a conflicting key.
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
  email: true,
  vacancy: true,
  shift: true,
  minSalary: true,
  desiredSalary: true,
  availableFrom: true,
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
  ) {}

  // Splits the validated payload into the queryable columns and the `answers`
  // document. The split is the only place that knows which is which.
  async create(
    dto: CreateCvApplicationDto,
    photo: CvPhoto,
  ): Promise<CvApplicationSummary> {
    const answers: CvAnswers = {
      interests: dto.interests,
      interestsReason: dto.interestsReason,
      education: dto.education,
      languages: dto.languages,
      experience: dto.experience,
      motivation: dto.motivation,
      behavioural: dto.behavioural,
      selfRatings: dto.selfRatings,
      priorities: dto.priorities,
      dislikes: dto.dislikes,
      dislikesOther: dto.dislikesOther,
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
        email: dto.email,
        vacancy: dto.vacancy,
        shift: dto.shift,
        minSalary: dto.minSalary,
        desiredSalary: dto.desiredSalary,
        availableFrom: dto.availableFrom,
        answers,
      }),
    );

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

  async findOne(id: number): Promise<Omit<CvApplication, 'photo'>> {
    const application = await this.applications.findOne({ where: { id } });
    if (!application) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    return application;
  }

  // Bytes live behind select:false, so they are fetched explicitly and only
  // when the image itself is being served.
  async getPhoto(id: number): Promise<CvPhoto> {
    const application = await this.applications.findOne({
      where: { id },
      select: PHOTO_SELECT,
    });
    if (!application) {
      throw new NotFoundException(`CV application ${id} not found`);
    }
    return { buffer: application.photo, mime: application.photoMime };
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
    return summary as CvApplicationSummary;
  }
}
