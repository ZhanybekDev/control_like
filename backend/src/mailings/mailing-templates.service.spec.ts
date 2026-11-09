import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BOT_REMINDER_KPD } from '../kpd/kpd.texts';
import { MailingTemplate } from './entities/mailing-template.entity';
import { EDITABLE_TEXTS } from './mailing-templates.catalog';
import { MailingTemplatesService } from './mailing-templates.service';

describe('MailingTemplatesService', () => {
  let service: MailingTemplatesService;
  let repo: {
    find: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn((row: unknown) => Promise.resolve(row)),
      create: jest.fn((row: unknown) => row),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const module = await Test.createTestingModule({
      providers: [
        MailingTemplatesService,
        { provide: getRepositoryToken(MailingTemplate), useValue: repo },
      ],
    }).compile();
    service = module.get(MailingTemplatesService);
    await service.onModuleInit();
  });

  /**
   * Пока свой текст не задан, письма уходят прежними.
   *
   * Это главное свойство выката: таблица создаётся пустой, и ни одно сообщение
   * в тот день не меняется.
   */
  it('без своего шаблона отдаёт встроенный текст слово в слово', () => {
    expect(service.render('mail.kpd', {})).toBe(BOT_REMINDER_KPD);
  });

  it('подставляет значения в шаблон', () => {
    expect(
      service.render('mail.comments', {
        обращение: 'Здравствуйте, Иван!\n',
        имя: 'Иван',
        ссылка: 'https://example.com/p/1',
      }),
    ).toBe(
      'Здравствуйте, Иван!\n💬 Напоминание: под постом ещё нет вашего комментария — оставьте, пожалуйста.\nhttps://example.com/p/1',
    );
  });

  it('со своим шаблоном отдаёт его, а не встроенный', async () => {
    repo.find.mockResolvedValue([
      { code: 'mail.kpd', body: 'Напишите КПД, пожалуйста.' },
    ]);
    await service.onModuleInit();

    expect(service.render('mail.kpd', {})).toBe('Напишите КПД, пожалуйста.');
  });

  it('код не из каталога — ошибка, а не пустой текст', () => {
    expect(() => service.render('mail.выдуманная', {})).toThrow(
      NotFoundException,
    );
  });

  describe('сохранение', () => {
    it('записывает свой текст и показывает его как заданный', async () => {
      repo.find.mockResolvedValue([{ code: 'mail.kpd', body: 'Новый текст' }]);

      const saved = await service.save('mail.kpd', 'Новый текст');

      expect(saved.body).toBe('Новый текст');
      expect(saved.custom).toBe(true);
      expect(saved.defaultBody).toBe(BOT_REMINDER_KPD);
    });

    /**
     * Опечатка в имени подстановки иначе уехала бы в письмо как есть: сотрудник
     * получил бы «{ссыка}» вместо адреса поста.
     */
    it('неизвестную подстановку отклоняет', async () => {
      await expect(
        service.save('mail.comments', 'Загляните: {ссыка}'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    // Напоминание про пост без ссылки — не «покороче», а бесполезное.
    it('шаблон без обязательной подстановки отклоняет', async () => {
      await expect(
        service.save('mail.comments', 'Загляните под пост, пожалуйста'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('необязательную подстановку выбросить можно', async () => {
      repo.find.mockResolvedValue([
        { code: 'mail.comments', body: 'Пост: {ссылка}' },
      ]);

      await expect(
        service.save('mail.comments', 'Пост: {ссылка}'),
      ).resolves.toMatchObject({ custom: true });
    });

    // Пустое поле — это «вернуть исходный», а не «письмо без текста»: Telegram
    // пустое сообщение всё равно не примет.
    it('пустой текст возвращает встроенный', async () => {
      const reset = await service.save('mail.kpd', '   ');

      expect(repo.delete).toHaveBeenCalledWith('mail.kpd');
      expect(reset.body).toBe(BOT_REMINDER_KPD);
      expect(reset.custom).toBe(false);
    });

    it('текста не из каталога не существует', async () => {
      await expect(
        service.save('mail.выдуманная', 'что-то'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('каталог', () => {
    it('отдаёт все шесть текстов с подсказками', () => {
      const list = service.list();

      // Было девять: напоминания «отметь приход» и «заверши день» ушли вместе с
      // учётом присутствия, а напоминание о лайке — вместе с проверкой лайков.
      expect(list).toHaveLength(6);
      for (const item of list) {
        expect(item.name.length).toBeGreaterThan(0);
        expect(item.hint.length).toBeGreaterThan(10);
        expect(item.defaultBody.length).toBeGreaterThan(0);
      }
    });

    // У договоров два разных письма: сводка и адресное предупреждение. Складывать
    // их в один текст нельзя, они и пишутся по-разному.
    it('у договоров два текста', () => {
      const contracts = EDITABLE_TEXTS.filter(
        (text) => text.mailing === 'mail.contracts',
      );

      expect(contracts.map((text) => text.code)).toEqual([
        'mail.contracts.alert',
        'mail.contracts.digest',
      ]);
    });

    /**
     * Каждая подстановка из встроенного текста обязана быть объявлена.
     *
     * Иначе администратор, случайно стерев её и вернув обратно, получил бы отказ
     * «такой подстановки нет» на текст, который сам же и был исходным.
     */
    it('все подстановки встроенных текстов объявлены в каталоге', () => {
      for (const text of EDITABLE_TEXTS) {
        const declared = new Set(
          text.placeholders.map((placeholder) => placeholder.token),
        );
        const used = [...text.body.matchAll(/\{([а-яё_]+)\}/gi)].map(
          (match) => match[1],
        );
        expect(used.filter((token) => !declared.has(token))).toEqual([]);
      }
    });
  });
});
