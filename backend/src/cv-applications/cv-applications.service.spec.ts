import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CvApplicationsService } from './cv-applications.service';
import { CvApplication } from './entities/cv-application.entity';
import { CvDocument } from './entities/cv-document.entity';
import type { CreateCvApplicationDto } from './dto/create-cv-application.dto';

// A fully-answered questionnaire; individual tests override single fields.
const validDto = (): CreateCvApplicationDto => ({
  lastName: 'Иванова',
  firstName: 'Айгерим',
  middleName: 'Бакытовна',
  birthDate: '2000-05-14',
  city: 'Бишкек',
  district: 'Аламедин-1',
  phone: '+996509311322',
  vacancy: 'Специалист контакт-центра',
  personal: {
    gender: 'female',
    nationality: 'Кыргыз',
    citizenship: 'Кыргызская Республика',
    passportNumber: 'ID 1234567',
    passportIssuedBy: 'МКК 50-08',
    homeAddress: 'г. Бишкек, ул. Киевская, д. 100, кв. 5',
  },
  serviceRecord: {
    party: 'Беспартийная',
    academicDegree: null,
    scientificWorks: null,
    professionalDevelopment: 'Курс «Клиентский сервис», 2024',
    concurrentEmployment: null,
    staysAbroad: null,
    electedBodies: null,
    governmentAwards: null,
    specialTitles: null,
    militaryService: 'Невоеннообязанная',
    militaryOffice: null,
  },
  education: [
    {
      institution: 'КНУ им. Баласагына',
      speciality: 'Экономика',
      form: 'Очная',
      startDate: '2018-09-01',
      endDate: '2022-06-30',
      stillStudying: false,
    },
  ],
  languages: [{ language: 'Кыргызский', level: 5 }],
  experience: [
    {
      organization: 'Колл-центр X',
      startDate: '2022-07-01',
      endDate: '2025-12-31',
      position: 'Оператор',
      achievements: 'Оценка клиентов 4,8/5',
      leaveReason: 'Переезд',
    },
  ],
  motivation: {
    attraction: 'Интересные задачи',
    favouriteTasks: ['Работа с клиентами'],
    favouriteTasksOther: null,
    plans: 'Расти до супервайзера',
    dislikes: ['Низкая зарплата'],
    dislikesOther: null,
  },
  behavioural: {
    hardestSituation: 'Конфликтный клиент',
    biggestMistake: null,
    conflict: null,
    extraResponsibility: null,
    achievement: null,
  },
  selfRatings: [
    { trait: 'Ответственность', score: 5, example: 'Пример' },
    { trait: 'Стрессоустойчивость', score: 4, example: null },
    { trait: 'Обучаемость', score: 5, example: null },
    { trait: 'Коммуникабельность', score: 5, example: null },
    { trait: 'Организованность', score: 4, example: null },
    { trait: 'Лидерство', score: 3, example: null },
  ],
  family: [
    {
      relation: 'Мать',
      fullName: 'Иванова Гулмира',
      birthDate: '1975-03-02',
      workplace: 'Школа №5',
    },
  ],
  relativesConvicted: 'no',
  aboutMe: 'Хобби — бег',
  consent: true,
});

const photo = { buffer: Buffer.from('jpeg-bytes'), mime: 'image/jpeg' };

describe('CvApplicationsService', () => {
  let service: CvApplicationsService;
  const repo = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<CvApplication>) => data),
    save: jest.fn((data: CvApplication) => Promise.resolve({ id: 1, ...data })),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const documentRepo = {
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    create: jest.fn((data: Partial<CvDocument>) => data),
    save: jest.fn((data: unknown) => Promise.resolve(data)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    documentRepo.find.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CvApplicationsService,
        { provide: getRepositoryToken(CvApplication), useValue: repo },
        { provide: getRepositoryToken(CvDocument), useValue: documentRepo },
      ],
    }).compile();
    service = module.get(CvApplicationsService);
  });

  describe('create', () => {
    it('should_store_queryable_fields_as_columns', async () => {
      await service.create(validDto(), photo, []);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'new',
          lastName: 'Иванова',
          firstName: 'Айгерим',
          city: 'Бишкек',
          phone: '+996509311322',
          vacancy: 'Специалист контакт-центра',
          photo: photo.buffer,
          photoMime: 'image/jpeg',
        }),
      );
    });

    it('should_move_every_non_queryable_answer_into_the_answers_document', async () => {
      await service.create(validDto(), photo, []);
      const [created] = repo.create.mock.calls[0];
      expect(created.answers).toEqual(
        expect.objectContaining({
          relativesConvicted: 'no',
          consent: true,
        }),
      );
      expect(created.answers?.selfRatings).toHaveLength(6);
      expect(created.answers?.education).toHaveLength(1);
      expect(created.answers?.family).toHaveLength(1);
      // The two personnel-record groups are answers, not columns: nothing
      // filters or sorts on them, so they belong in the document.
      expect(created.answers?.personal.gender).toBe('female');
      expect(created.answers?.serviceRecord.party).toBe('Беспартийная');
    });

    it('should_not_return_the_photo_bytes_or_the_answers_document', async () => {
      const result = await service.create(validDto(), photo, []);
      expect(result).not.toHaveProperty('photo');
      expect(result).not.toHaveProperty('answers');
      expect(result.photoMime).toBe('image/jpeg');
    });

    it('should_store_the_attachments_against_the_new_application', async () => {
      await service.create(validDto(), photo, [
        {
          kind: 'diploma',
          buffer: Buffer.from('pdf'),
          mime: 'application/pdf',
          fileName: 'diplom.pdf',
        },
      ]);
      expect(documentRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 1,
          kind: 'diploma',
          mime: 'application/pdf',
          fileName: 'diplom.pdf',
        }),
      );
    });

    it('should_not_touch_the_documents_table_when_nothing_was_attached', async () => {
      await service.create(validDto(), photo, []);
      expect(documentRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should_list_newest_first_without_photo_or_answers', async () => {
      repo.find.mockResolvedValue([]);
      await service.findAll();
      const [options] = repo.find.mock.calls[0] as [
        {
          select: Record<string, boolean>;
          order: Record<string, string>;
        },
      ];
      expect(options.order).toEqual({ createdAt: 'DESC' });
      expect(options.select).not.toHaveProperty('photo');
      expect(options.select).not.toHaveProperty('answers');
      expect(options.select.vacancy).toBe(true);
    });
  });

  describe('findOne', () => {
    it('should_list_which_attachments_exist_without_their_bytes', async () => {
      repo.findOne.mockResolvedValue({ id: 3, lastName: 'Иванова' });
      documentRepo.find.mockResolvedValue([
        { kind: 'diploma', fileName: 'diplom.pdf', mime: 'application/pdf' },
      ]);
      const result = await service.findOne(3);
      expect(result.documents).toEqual([
        { kind: 'diploma', fileName: 'diplom.pdf', mime: 'application/pdf' },
      ]);
      const [options] = documentRepo.find.mock.calls[0] as [
        { select: Record<string, boolean> },
      ];
      expect(options.select).not.toHaveProperty('content');
    });

    it('should_reject_an_unknown_id', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.findOne(42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getPhoto', () => {
    it('should_fetch_the_bytes_explicitly_since_they_are_select_false', async () => {
      repo.findOne.mockResolvedValue({
        id: 3,
        photo: photo.buffer,
        photoMime: 'image/png',
      });
      const result = await service.getPhoto(3);
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: 3 },
        select: { id: true, photo: true, photoMime: true },
      });
      expect(result).toEqual({ buffer: photo.buffer, mime: 'image/png' });
    });

    it('should_reject_an_unknown_id', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.getPhoto(42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getDocument', () => {
    it('should_return_the_stored_file_with_its_original_name', async () => {
      documentRepo.findOne.mockResolvedValue({
        content: Buffer.from('pdf'),
        mime: 'application/pdf',
        fileName: 'spravka.pdf',
      });
      const result = await service.getDocument(3, 'criminalRecord');
      expect(documentRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { applicationId: 3, kind: 'criminalRecord' },
        }),
      );
      expect(result.fileName).toBe('spravka.pdf');
    });

    it('should_reject_an_attachment_that_was_never_uploaded', async () => {
      documentRepo.findOne.mockResolvedValue(null);
      await expect(service.getDocument(3, 'narcology')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateStatus', () => {
    it('should_update_only_the_status_column', async () => {
      repo.update.mockResolvedValue({ affected: 1 });
      repo.findOne.mockResolvedValue({ id: 5, status: 'invited' });
      const result = await service.updateStatus(5, { status: 'invited' });
      expect(repo.update).toHaveBeenCalledWith(5, { status: 'invited' });
      expect(result.status).toBe('invited');
    });

    it('should_reject_an_unknown_id', async () => {
      repo.update.mockResolvedValue({ affected: 0 });
      await expect(
        service.updateStatus(42, { status: 'rejected' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('should_delete_the_row', async () => {
      repo.delete.mockResolvedValue({ affected: 1 });
      await service.remove(5);
      expect(repo.delete).toHaveBeenCalledWith(5);
    });

    it('should_reject_an_unknown_id', async () => {
      repo.delete.mockResolvedValue({ affected: 0 });
      await expect(service.remove(42)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
