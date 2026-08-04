import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CvApplicationsService } from './cv-applications.service';
import { CvApplication } from './entities/cv-application.entity';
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
  email: 'name@mail.com',
  vacancy: 'Специалист контакт-центра',
  shift: 'Дневная',
  minSalary: 30000,
  desiredSalary: 45000,
  availableFrom: '2026-09-01',
  interests: ['Консультация клиентов банка'],
  interestsReason: 'Люблю помогать людям',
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
  languages: [
    { language: 'Кыргызский', level: 5, usedWhere: 'Работа с клиентами' },
  ],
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
  priorities: [
    { item: 'Карьера', rank: 10 },
    { item: 'Деньги', rank: 9 },
    { item: 'Новый опыт и знания', rank: 8 },
    { item: 'Близость к дому / графику учёбы', rank: 7 },
    { item: 'Престиж компании', rank: 6 },
    { item: 'Стабильность и надёжность', rank: 5 },
    { item: 'Самостоятельность', rank: 4 },
    { item: 'Интенсивность работы', rank: 3 },
    { item: 'Сложность задач', rank: 2 },
    { item: 'Психологический климат', rank: 1 },
  ],
  dislikes: ['Низкая зарплата'],
  dislikesOther: null,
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

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CvApplicationsService,
        { provide: getRepositoryToken(CvApplication), useValue: repo },
      ],
    }).compile();
    service = module.get(CvApplicationsService);
  });

  describe('create', () => {
    it('should_store_queryable_fields_as_columns', async () => {
      await service.create(validDto(), photo);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'new',
          lastName: 'Иванова',
          firstName: 'Айгерим',
          city: 'Бишкек',
          phone: '+996509311322',
          email: 'name@mail.com',
          vacancy: 'Специалист контакт-центра',
          shift: 'Дневная',
          photo: photo.buffer,
          photoMime: 'image/jpeg',
        }),
      );
    });

    it('should_move_every_non_queryable_answer_into_the_answers_document', async () => {
      await service.create(validDto(), photo);
      const [created] = repo.create.mock.calls[0];
      expect(created.answers).toEqual(
        expect.objectContaining({
          interests: ['Консультация клиентов банка'],
          dislikes: ['Низкая зарплата'],
          consent: true,
        }),
      );
      expect(created.answers?.selfRatings).toHaveLength(6);
      expect(created.answers?.priorities).toHaveLength(10);
      expect(created.answers?.education).toHaveLength(1);
    });

    it('should_not_return_the_photo_bytes_or_the_answers_document', async () => {
      const result = await service.create(validDto(), photo);
      expect(result).not.toHaveProperty('photo');
      expect(result).not.toHaveProperty('answers');
      expect(result.photoMime).toBe('image/jpeg');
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
