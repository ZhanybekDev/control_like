# Telegram Group `/comments` Command Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить Telegram-команду `/comments <ссылка>`, которая по сохранённому снимку комментариев поста тегает в группе сотрудников, не оставивших комментарий.

**Architecture:** Новое поле `Account.telegramUsername` связывает Instagram-аккаунт с Telegram-@username. `MonitoringService.getNonCommenters(url)` считает не прокомментировавших из уже сохранённого `monitored_post.comments` (без запроса в Instagram). Команда бота форматирует список тегов. Авторизация бота переносится с глобального middleware на guard'ы уровня команд, чтобы команда работала в whitelisted-группе и бот не спамил.

**Tech Stack:** NestJS 11 + TypeORM (backend), grammY (Telegram), React 19 + FSD (frontend), Jest / Vitest.

## Global Constraints

- **NO FALLBACKS:** аккаунты без `telegramUsername` не выкидываются молча — показываются отдельной строкой; пустой снимок не выдаётся за «все прокомментировали».
- **TypeScript strict, ноль `any`, ноль `@ts-ignore`.**
- **Данные только из снимка** `monitored_post.comments` — никаких живых запросов в Instagram в этой фиче.
- **Telegram-@username** хранится нормализованно: без ведущего `@`, trim, lowercase. Валидный формат: `^[a-zA-Z0-9_]{5,32}$`.
- **Команда:** `/comments <ссылка>`. `/add <ig_username> <phone> [@tg_username]` — TG-аргумент опционален, распознаётся по ведущему `@`.
- **Все ответы/копирайт — на русском.**
- **Каждая задача завершается зелёными gate'ами** соответствующей стороны (`npm run lint && npm run build && npm run test`).

---

### Task 1: Telegram username constants (backend)

**Files:**
- Create: `backend/src/common/telegram.constants.ts`
- Test: `backend/src/common/telegram.constants.spec.ts`

**Interfaces:**
- Produces:
  - `TELEGRAM_USERNAME_REGEX: RegExp`
  - `TELEGRAM_FORMAT_MESSAGE: string`
  - `normalizeTelegramUsername(raw: string): string` — стрипает ведущие `@`, trim, lowercase.

- [ ] **Step 1: Write the failing test**

```ts
// backend/src/common/telegram.constants.spec.ts
import {
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from './telegram.constants';

describe('telegram.constants', () => {
  describe('normalizeTelegramUsername', () => {
    it('should_strip_leading_at_and_lowercase', () => {
      expect(normalizeTelegramUsername('  @Ivan_Petrov ')).toBe('ivan_petrov');
    });

    it('should_strip_multiple_leading_ats', () => {
      expect(normalizeTelegramUsername('@@john')).toBe('john');
    });

    it('should_return_empty_for_blank', () => {
      expect(normalizeTelegramUsername('   ')).toBe('');
    });
  });

  describe('TELEGRAM_USERNAME_REGEX', () => {
    it('should_accept_valid_usernames', () => {
      expect(TELEGRAM_USERNAME_REGEX.test('ivan_petrov')).toBe(true);
      expect(TELEGRAM_USERNAME_REGEX.test('abcde')).toBe(true);
    });

    it('should_reject_too_short_or_bad_chars', () => {
      expect(TELEGRAM_USERNAME_REGEX.test('abcd')).toBe(false); // < 5
      expect(TELEGRAM_USERNAME_REGEX.test('bad-name')).toBe(false);
      expect(TELEGRAM_USERNAME_REGEX.test('привет')).toBe(false);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx jest src/common/telegram.constants.spec.ts`
Expected: FAIL — модуль `./telegram.constants` не найден.

- [ ] **Step 3: Write minimal implementation**

```ts
// backend/src/common/telegram.constants.ts

// Telegram usernames: 5–32 chars, latin letters, digits and underscores.
export const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/;

export const TELEGRAM_FORMAT_MESSAGE =
  'Некорректный Telegram-логин. Разрешены латинские буквы, цифры и подчёркивания (5–32 символа).';

// Strips leading '@'(s), trims and lowercases. Telegram logins are
// case-insensitive; we store them normalized so tags always match.
export function normalizeTelegramUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && npx jest src/common/telegram.constants.spec.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/src/common/telegram.constants.ts backend/src/common/telegram.constants.spec.ts
git commit -m "feat(common): telegram username regex + normalizer"
```

---

### Task 2: Account.telegramUsername — entity, migration, DTOs, service (backend)

**Files:**
- Modify: `backend/src/accounts/entities/account.entity.ts`
- Create: `backend/src/migrations/1782100000000-AddAccountTelegramUsername.ts`
- Modify: `backend/src/accounts/dto/create-account.dto.ts`
- Modify: `backend/src/accounts/dto/update-account.dto.ts`
- Modify: `backend/src/accounts/accounts.service.ts`
- Test: `backend/src/accounts/accounts.service.spec.ts`

**Interfaces:**
- Consumes: `normalizeTelegramUsername`, `TELEGRAM_USERNAME_REGEX`, `TELEGRAM_FORMAT_MESSAGE` (Task 1).
- Produces:
  - `Account.telegramUsername: string | null`
  - `CreateAccountDto.telegramUsername?: string` (нормализован; пустой → `null`)
  - `UpdateAccountDto.telegramUsername?: string`
  - `AccountsService.create`/`update` сохраняют `telegramUsername`.

- [ ] **Step 1: Write the failing test** (правки в `accounts.service.spec.ts`)

Репозиторий-мок называется `repository`, а `create()` в сервисе строит объект через
`repository.create({...})` — поэтому проверяем аргументы `repository.create`.

(a) Дополнить фабрику `buildAccount` полем (после `isActive`):

```ts
  telegramUsername: null,
```

(b) Обновить существующую строгую проверку в тесте
`should_normalize_username_and_persist_when_username_is_free` — добавить в объект
`expect(repository.create).toHaveBeenCalledWith({...})` ключ:

```ts
        telegramUsername: null,
```
(иначе тест упадёт: сервис теперь всегда передаёт `telegramUsername` в `create`).

(c) Добавить новый блок в `describe('create', ...)`:

```ts
    it('should_persist_normalized_telegram_username', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );
      await service.create({
        username: 'jane',
        phone: '+996509311322',
        telegramUsername: 'jane_tg',
      } as CreateAccountDto);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ telegramUsername: 'jane_tg' }),
      );
    });

    it('should_default_telegram_username_to_null', async () => {
      repository.findOne.mockResolvedValue(null);
      repository.create.mockImplementation((data: Partial<Account>) => data);
      repository.save.mockImplementation((data: Account) =>
        Promise.resolve(buildAccount(data)),
      );
      await service.create({
        username: 'jane',
        phone: '+996509311322',
      } as CreateAccountDto);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ telegramUsername: null }),
      );
    });
```

Импорт `CreateAccountDto` (если ещё нет):
```ts
import { CreateAccountDto } from './dto/create-account.dto';
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx jest src/accounts/accounts.service.spec.ts`
Expected: FAIL — `telegramUsername` отсутствует в типе/значении.

- [ ] **Step 3: Implement — entity**

В `account.entity.ts` после блока `fullName` добавить:

```ts
  // Telegram @username for group mentions. Stored without '@', lowercased.
  // null = not set (can't be tagged in the group).
  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;
```

- [ ] **Step 4: Implement — migration**

```ts
// backend/src/migrations/1782100000000-AddAccountTelegramUsername.ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAccountTelegramUsername1782100000000
  implements MigrationInterface
{
  name = 'AddAccountTelegramUsername1782100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" ADD "telegramUsername" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account" DROP COLUMN "telegramUsername"`,
    );
  }
}
```

- [ ] **Step 5: Implement — DTOs**

В `create-account.dto.ts` добавить импорт и поле:

```ts
import {
  TELEGRAM_USERNAME_REGEX,
  TELEGRAM_FORMAT_MESSAGE,
  normalizeTelegramUsername,
} from '../../common/telegram.constants';

// Пустая строка после нормализации → null (позволяет «очистить» логин).
const normalizeTg = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const v = normalizeTelegramUsername(value);
  return v.length ? v : null;
};
```

Поле (после `fullName`):

```ts
  @IsOptional()
  @Transform(normalizeTg)
  @IsString()
  @Matches(TELEGRAM_USERNAME_REGEX, { message: TELEGRAM_FORMAT_MESSAGE })
  telegramUsername?: string;
```

Повторить импорт, `normalizeTg` и поле в `update-account.dto.ts`.

> `@IsOptional()` пропускает валидацию при `null`/`undefined` — очистка логина (пустая строка → `null`) проходит без ошибки regex.

- [ ] **Step 6: Implement — service**

В `accounts.service.ts` `create()` — в объект `create({...})` добавить:

```ts
      telegramUsername: dto.telegramUsername ?? null,
```

В `update()` после блока `fullName`:

```ts
    if (dto.telegramUsername !== undefined) {
      account.telegramUsername = dto.telegramUsername;
    }
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd backend && npx jest src/accounts/accounts.service.spec.ts`
Expected: PASS.

- [ ] **Step 8: Apply migration + full backend gates**

```bash
cd backend
npm run migration:run   # применить AddAccountTelegramUsername (см. package.json scripts; иначе: npm run typeorm migration:run)
npm run lint && npm run build && npm run test
```
Expected: миграция применена, gate'ы зелёные.

- [ ] **Step 9: Commit**

```bash
git add backend/src/accounts backend/src/migrations/1782100000000-AddAccountTelegramUsername.ts
git commit -m "feat(accounts): telegramUsername field + migration + dto/service"
```

---

### Task 3: MonitoringService.getNonCommenters (backend)

**Files:**
- Modify: `backend/src/monitoring/monitoring.service.ts`
- Modify: `backend/src/monitoring/monitoring.module.ts` (export `MonitoringService`)
- Test: `backend/src/monitoring/monitoring.service.spec.ts`

**Interfaces:**
- Consumes: `extractShortcode` (уже импортирован), `this.repo` (Repository<MonitoredPost>), `this.accounts.findAll()`.
- Produces:
  - `interface NonCommenterAccount { username: string; fullName: string | null; telegramUsername: string | null }`
  - `interface NonCommentersResult { postUrl: string; found: boolean; snapshotEmpty: boolean; everyoneCommented: boolean; nonCommenters: NonCommenterAccount[] }`
  - `MonitoringService.getNonCommenters(postUrl: string): Promise<NonCommentersResult>`

- [ ] **Step 1: Write the failing test** (правки в `monitoring.service.spec.ts`)

Моки в этом файле: репозиторий постов — `repo`, аккаунты — `accounts`. Сначала
дополнить фабрику `account` полем (после `isActive`):

```ts
  telegramUsername: null,
```

Затем добавить блок тестов:

```ts
describe('getNonCommenters', () => {
  it('should_report_not_found_for_unmonitored_post', async () => {
    repo.findOne.mockResolvedValue(null);
    const res = await service.getNonCommenters(
      'https://www.instagram.com/p/ABC/',
    );
    expect(res.found).toBe(false);
    expect(res.nonCommenters).toEqual([]);
  });

  it('should_flag_empty_snapshot', async () => {
    repo.findOne.mockResolvedValue({ shortcode: 'ABC', comments: [] });
    accounts.findAll.mockResolvedValue([
      { username: 'john', fullName: 'John', telegramUsername: 'john_tg', isActive: true },
    ]);
    const res = await service.getNonCommenters(
      'https://www.instagram.com/p/ABC/',
    );
    expect(res.found).toBe(true);
    expect(res.snapshotEmpty).toBe(true);
  });

  it('should_list_active_accounts_missing_from_comments', async () => {
    repo.findOne.mockResolvedValue({
      shortcode: 'ABC',
      comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
    });
    accounts.findAll.mockResolvedValue([
      { username: 'john', fullName: 'John', telegramUsername: 'john_tg', isActive: true },
      { username: 'jane', fullName: 'Jane', telegramUsername: 'jane_tg', isActive: true },
      { username: 'bob', fullName: 'Bob', telegramUsername: null, isActive: false },
    ]);
    const res = await service.getNonCommenters(
      'https://www.instagram.com/p/ABC/',
    );
    expect(res.everyoneCommented).toBe(false);
    expect(res.nonCommenters.map((a) => a.username)).toEqual(['jane']); // bob неактивен
  });

  it('should_report_everyone_commented', async () => {
    repo.findOne.mockResolvedValue({
      shortcode: 'ABC',
      comments: [{ username: 'john', text: 'hi', commentedAt: 1 }],
    });
    accounts.findAll.mockResolvedValue([
      { username: 'john', fullName: 'John', telegramUsername: 'john_tg', isActive: true },
    ]);
    const res = await service.getNonCommenters(
      'https://www.instagram.com/p/ABC/',
    );
    expect(res.everyoneCommented).toBe(true);
    expect(res.nonCommenters).toEqual([]);
  });
});
```

> Используй фактические имена моков (`repo`/`accounts`) из существующего `monitoring.service.spec.ts`. Объекты аккаунтов — частичные (`as unknown as Account`), важны только используемые поля.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx jest src/monitoring/monitoring.service.spec.ts -t getNonCommenters`
Expected: FAIL — `getNonCommenters` не определён.

- [ ] **Step 3: Implement — типы + метод**

Рядом с другими интерфейсами (после `RemindResult`) добавить:

```ts
export interface NonCommenterAccount {
  username: string;
  fullName: string | null;
  telegramUsername: string | null;
}

export interface NonCommentersResult {
  postUrl: string;
  // Пост найден в мониторинге.
  found: boolean;
  // Снимок комментариев пуст (пост ни разу не обновляли в вебе).
  snapshotEmpty: boolean;
  // Все активные аккаунты прокомментировали.
  everyoneCommented: boolean;
  nonCommenters: NonCommenterAccount[];
}
```

Метод в классе `MonitoringService`:

```ts
  // Из уже сохранённого снимка комментариев вычисляет активные аккаунты, не
  // оставившие комментарий. НЕ ходит в Instagram (данные — только из БД).
  async getNonCommenters(postUrl: string): Promise<NonCommentersResult> {
    const shortcode = extractShortcode(postUrl);
    const post = await this.repo.findOne({ where: { shortcode } });
    if (!post) {
      return {
        postUrl,
        found: false,
        snapshotEmpty: false,
        everyoneCommented: false,
        nonCommenters: [],
      };
    }

    const snapshot = post.comments ?? [];
    const commenters = new Set(
      snapshot.map((c) => c.username.trim().toLowerCase()),
    );
    const active = (await this.accounts.findAll()).filter((a) => a.isActive);
    const nonCommenters = active
      .filter((a) => !commenters.has(a.username))
      .map((a) => ({
        username: a.username,
        fullName: a.fullName,
        telegramUsername: a.telegramUsername,
      }));

    return {
      postUrl,
      found: true,
      snapshotEmpty: snapshot.length === 0,
      everyoneCommented: nonCommenters.length === 0,
      nonCommenters,
    };
  }
```

- [ ] **Step 4: Export the service from the module**

В `monitoring.module.ts` в декоратор `@Module` добавить:

```ts
  exports: [MonitoringService],
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend && npx jest src/monitoring/monitoring.service.spec.ts -t getNonCommenters`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/src/monitoring/monitoring.service.ts backend/src/monitoring/monitoring.module.ts backend/src/monitoring/monitoring.service.spec.ts
git commit -m "feat(monitoring): getNonCommenters from stored comment snapshot"
```

---

### Task 4: Telegram commands — /comments + /add TG arg + /list (backend)

**Files:**
- Modify: `backend/src/telegram/telegram.formatter.ts`
- Modify: `backend/src/telegram/telegram-commands.service.ts`
- Modify: `backend/src/telegram/telegram.module.ts` (import `MonitoringModule`)
- Test: `backend/src/telegram/telegram-commands.service.spec.ts`

**Interfaces:**
- Consumes: `MonitoringService.getNonCommenters` + `NonCommentersResult` (Task 3), `normalizeTelegramUsername`/`TELEGRAM_USERNAME_REGEX` (Task 1), `INSTAGRAM_POST_URL_REGEX`.
- Produces:
  - `formatNonCommenters(result: NonCommentersResult): string`
  - `TelegramCommandsService.handleComments(arg: string): Promise<string>`
  - `handleAdd` принимает опциональный `@tg` третьим токеном.

- [ ] **Step 1: Write the failing tests** (добавить в `telegram-commands.service.spec.ts`)

Обновить фабрику `account` — добавить недостающие поля, чтобы тип совпадал:

```ts
const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  phone: '+996509311322',
  isActive: true,
  telegramUsername: null,
  isSubscribed: null,
  subscriptionCheckedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});
```

Добавить мок MonitoringService в `beforeEach`:

```ts
const monitoringService = { getNonCommenters: jest.fn() };
// ...в providers:
{ provide: MonitoringService, useValue: monitoringService },
```
(импорт: `import { MonitoringService } from '../monitoring/monitoring.service';`)

Новые тесты:

```ts
describe('handleComments', () => {
  it('should_reject_non_instagram_url', async () => {
    const reply = await service.handleComments('https://example.com/x');
    expect(reply).toMatch(/instagram/i);
    expect(monitoringService.getNonCommenters).not.toHaveBeenCalled();
  });

  it('should_report_when_post_not_monitored', async () => {
    monitoringService.getNonCommenters.mockResolvedValue({
      postUrl: 'https://www.instagram.com/p/AAA/',
      found: false,
      snapshotEmpty: false,
      everyoneCommented: false,
      nonCommenters: [],
    });
    const reply = await service.handleComments(
      'https://www.instagram.com/p/AAA/',
    );
    expect(reply).toMatch(/не отслеживается/i);
  });

  it('should_report_empty_snapshot', async () => {
    monitoringService.getNonCommenters.mockResolvedValue({
      postUrl: 'https://www.instagram.com/p/AAA/',
      found: true,
      snapshotEmpty: true,
      everyoneCommented: false,
      nonCommenters: [],
    });
    const reply = await service.handleComments(
      'https://www.instagram.com/p/AAA/',
    );
    expect(reply).toMatch(/нет данных о комментариях/i);
  });

  it('should_tag_non_commenters_and_list_those_without_tg', async () => {
    monitoringService.getNonCommenters.mockResolvedValue({
      postUrl: 'https://www.instagram.com/p/AAA/',
      found: true,
      snapshotEmpty: false,
      everyoneCommented: false,
      nonCommenters: [
        { username: 'jane', fullName: 'Jane', telegramUsername: 'jane_tg' },
        { username: 'bob', fullName: 'Bob', telegramUsername: null },
      ],
    });
    const reply = await service.handleComments(
      'https://www.instagram.com/p/AAA/',
    );
    expect(reply).toContain('@jane_tg');
    expect(reply).toContain('Без Telegram');
    expect(reply).toContain('Bob');
    expect(reply).toMatch(/оставить комментарий/i);
  });

  it('should_say_everyone_commented', async () => {
    monitoringService.getNonCommenters.mockResolvedValue({
      postUrl: 'https://www.instagram.com/p/AAA/',
      found: true,
      snapshotEmpty: false,
      everyoneCommented: true,
      nonCommenters: [],
    });
    const reply = await service.handleComments(
      'https://www.instagram.com/p/AAA/',
    );
    expect(reply).toMatch(/все.*оставили комментарий/i);
  });
});

describe('handleAdd with telegram', () => {
  it('should_pass_telegram_username_when_present', async () => {
    accountsService.create.mockResolvedValue(account({ username: 'jane' }));
    await service.handleAdd('jane +996509311322 @Jane_TG');
    expect(accountsService.create).toHaveBeenCalledWith({
      username: 'jane',
      phone: '+996509311322',
      telegramUsername: 'jane_tg',
    });
  });

  it('should_add_without_telegram_when_absent', async () => {
    accountsService.create.mockResolvedValue(account({ username: 'jane' }));
    await service.handleAdd('jane +996509311322');
    expect(accountsService.create).toHaveBeenCalledWith({
      username: 'jane',
      phone: '+996509311322',
    });
  });

  it('should_reject_invalid_telegram_username', async () => {
    const reply = await service.handleAdd('jane +996509311322 @bad');
    expect(reply).toMatch(/telegram/i);
    expect(accountsService.create).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx jest src/telegram/telegram-commands.service.spec.ts`
Expected: FAIL — `handleComments` не определён, DI `MonitoringService` не найден.

- [ ] **Step 3: Implement — formatter**

В `telegram.formatter.ts` добавить импорт типа и функцию:

```ts
import type { NonCommentersResult } from '../monitoring/monitoring.service';

export function formatNonCommenters(result: NonCommentersResult): string {
  if (!result.found) {
    return '⚠️ Пост не отслеживается. Добавьте его в мониторинге и нажмите «Обновить», затем повторите команду.';
  }
  if (result.snapshotEmpty) {
    return '⚠️ По этому посту ещё нет данных о комментариях. Обновите пост в мониторинге и повторите команду.';
  }
  if (result.everyoneCommented) {
    return '✅ Все активные аккаунты оставили комментарий под постом.';
  }

  const withTag = result.nonCommenters.filter((a) => a.telegramUsername);
  const withoutTag = result.nonCommenters.filter((a) => !a.telegramUsername);

  const parts = [
    '🔔 Не оставили комментарий под постом:',
    result.postUrl,
  ];
  if (withTag.length > 0) {
    parts.push('', withTag.map((a) => `@${a.telegramUsername}`).join(' '));
  }
  if (withoutTag.length > 0) {
    const names = withoutTag
      .map((a) => (a.fullName ? `${a.fullName} (@${a.username})` : `@${a.username}`))
      .join(', ');
    parts.push('', `⚠️ Без Telegram-логина: ${names}`);
  }
  parts.push('', 'Просьба оставить комментарий 🙏');
  return parts.join('\n');
}
```

- [ ] **Step 4: Implement — commands service**

Импорты в `telegram-commands.service.ts`:

```ts
import { MonitoringService } from '../monitoring/monitoring.service';
import {
  TELEGRAM_USERNAME_REGEX,
  normalizeTelegramUsername,
} from '../common/telegram.constants';
import {
  formatAccountList,
  formatCheckResult,
  formatNonCommenters,
} from './telegram.formatter';
```

Внедрить сервис в конструктор:

```ts
  constructor(
    private readonly accounts: AccountsService,
    private readonly likes: LikesService,
    private readonly monitoring: MonitoringService,
  ) {}
```

Обновить `HELP` — добавить строку:

```ts
  '/comments <ссылка> — отметить тех, кто не оставил комментарий (для группы)',
```
и заменить строку `/add` на:
```ts
  '/add <username> <phone> [@tg] — добавить логин (телефон +996XXXXXXXXX, TG-логин опционально)',
```

Обновить `ADD_USAGE`:

```ts
const ADD_USAGE =
  'Использование: /add <username> <phone> [@tg_username]\nНапример: /add john.doe +996509311322 @john_tg';
```

Переписать `handleAdd` (парсинг токенов + опциональный TG по ведущему `@`):

```ts
  async handleAdd(arg: string): Promise<string> {
    const tokens = (arg ?? '').trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 2) {
      return ADD_USAGE;
    }
    const username = tokens[0].toLowerCase();
    let rest = tokens.slice(1);

    // Опциональный TG-логин — только если последний токен начинается с '@'.
    let telegramUsername: string | undefined;
    const last = rest[rest.length - 1];
    if (last.startsWith('@')) {
      const normalized = normalizeTelegramUsername(last);
      if (!TELEGRAM_USERNAME_REGEX.test(normalized)) {
        return 'Некорректный Telegram-логин. Разрешены латинские буквы, цифры и подчёркивания (5–32 символа).';
      }
      telegramUsername = normalized;
      rest = rest.slice(0, -1);
    }

    const phone = rest.join('').replace(/[()-]/g, '');
    if (!phone) {
      return ADD_USAGE;
    }
    if (!INSTAGRAM_USERNAME_REGEX.test(username)) {
      return 'Некорректный username. Разрешены буквы, цифры, точки и подчёркивания (до 30 символов).';
    }
    if (!KYRGYZSTAN_PHONE_REGEX.test(phone)) {
      return 'Некорректный телефон. Нужен формат +996XXXXXXXXX (+996 и 9 цифр).';
    }
    try {
      const created = await this.accounts.create({
        username,
        phone,
        ...(telegramUsername ? { telegramUsername } : {}),
      });
      return `✅ Добавлен @${created.username}`;
    } catch (error) {
      if (error instanceof ConflictException) {
        return `@${username} уже в списке`;
      }
      throw error;
    }
  }
```

Добавить метод `handleComments`:

```ts
  async handleComments(arg: string): Promise<string> {
    const url = (arg ?? '').trim();
    if (!url) {
      return 'Использование: /comments <ссылка на пост>';
    }
    if (!INSTAGRAM_POST_URL_REGEX.test(url)) {
      return 'Это не похоже на ссылку на пост Instagram (нужна форма https://www.instagram.com/p/XXXX/).';
    }
    const result = await this.monitoring.getNonCommenters(url);
    return formatNonCommenters(result);
  }
```

- [ ] **Step 5: Implement — /list shows TG**

В `telegram.formatter.ts` `formatAccountList` — в строку добавить TG-логин, если задан:

```ts
  const lines = accounts.map(
    (a) =>
      `${a.isActive ? '🟢' : '⚪️'} @${a.username}${a.fullName ? ` — ${a.fullName}` : ''}` +
      `${a.telegramUsername ? ` · TG @${a.telegramUsername}` : ''} · ${a.phone}`,
  );
```

- [ ] **Step 6: Wire MonitoringModule into TelegramModule**

В `telegram.module.ts`:

```ts
import { MonitoringModule } from '../monitoring/monitoring.module';
// ...
  imports: [AccountsModule, LikesModule, MonitoringModule],
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `cd backend && npx jest src/telegram/telegram-commands.service.spec.ts`
Expected: PASS (все старые + новые).

- [ ] **Step 8: Full backend gates**

Run: `cd backend && npm run lint && npm run build && npm run test`
Expected: зелёные.

- [ ] **Step 9: Commit**

```bash
git add backend/src/telegram
git commit -m "feat(telegram): /comments command + optional TG in /add + /list display"
```

---

### Task 5: Telegram bot — per-command auth + group whitelist (backend)

**Files:**
- Modify: `backend/src/telegram/telegram-bot.service.ts`
- Modify: `backend/.env.example`

**Interfaces:**
- Consumes: `TelegramCommandsService.handleComments` (Task 4), `ConfigService`.
- Produces: команда `/comments` зарегистрирована и доступна в whitelisted-группе; управляющие команды — только личка + user-whitelist; бот не реагирует на не-командные сообщения.

> У `TelegramBotService` нет юнит-теста (осознанное решение проекта — grammY-обвязка). Верификация задачи — `lint` + `build` + ручной разбор логики.

- [ ] **Step 1: Rewrite the bot service**

Полностью заменить содержимое `telegram-bot.service.ts`:

```ts
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot, type Context } from 'grammy';
import { TelegramCommandsService } from './telegram-commands.service';

@Injectable()
export class TelegramBotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramBotService.name);
  private bot?: Bot;
  private allowedUsers = new Set<number>();
  private allowedGroups = new Set<number>();

  constructor(
    private readonly config: ConfigService,
    private readonly commands: TelegramCommandsService,
  ) {}

  onModuleInit(): void {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    if (!token) {
      this.logger.warn(
        'TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.',
      );
      return;
    }

    this.allowedUsers = this.parseIds(
      this.config.get<string>('TELEGRAM_ALLOWED_IDS'),
    );
    this.allowedGroups = this.parseIds(
      this.config.get<string>('TELEGRAM_ALLOWED_GROUP_IDS'),
    );
    if (this.allowedUsers.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_IDS is empty — management commands will reject every user.',
      );
    }
    if (this.allowedGroups.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_GROUP_IDS is empty — /comments will be rejected in every group.',
      );
    }

    const bot = new Bot(token);
    this.registerCommands(bot);
    bot.catch((err) => this.logger.error('grammY error', err));

    // start() resolves only when the bot stops — must NOT be awaited here.
    void bot.start();
    this.bot = bot;
    this.logger.log('Telegram bot started (long polling).');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.bot) {
      await this.bot.stop();
    }
  }

  private parseIds(raw: string | undefined): Set<number> {
    const ids = (raw ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => Number(part))
      .filter((id) => Number.isInteger(id));
    return new Set(ids);
  }

  private isPrivateWhitelisted(ctx: Context): boolean {
    return (
      ctx.chat?.type === 'private' &&
      ctx.from?.id !== undefined &&
      this.allowedUsers.has(ctx.from.id)
    );
  }

  private isAllowedGroup(ctx: Context): boolean {
    const type = ctx.chat?.type;
    return (
      (type === 'group' || type === 'supergroup') &&
      ctx.chat?.id !== undefined &&
      this.allowedGroups.has(ctx.chat.id)
    );
  }

  // Management commands: private chat + whitelisted user only.
  private async guardManagement(ctx: Context): Promise<boolean> {
    if (this.isPrivateWhitelisted(ctx)) return true;
    this.logger.warn(
      `Rejected management command from user ${String(ctx.from?.id)} in chat ${String(ctx.chat?.id)}`,
    );
    if (ctx.chat?.type === 'private') {
      await ctx.reply('⛔ Нет доступа.');
    } else {
      await ctx.reply('Эта команда доступна только в личных сообщениях бота.');
    }
    return false;
  }

  // /comments: whitelisted group (any member) or whitelisted user in private.
  private async guardComments(ctx: Context): Promise<boolean> {
    if (this.isAllowedGroup(ctx) || this.isPrivateWhitelisted(ctx)) return true;
    this.logger.warn(
      `Rejected /comments from user ${String(ctx.from?.id)} in chat ${String(ctx.chat?.id)}`,
    );
    await ctx.reply('⛔ Нет доступа.');
    return false;
  }

  private registerCommands(bot: Bot): void {
    bot.command(['start', 'help'], async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(this.commands.helpText());
    });
    bot.command('add', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleAdd(ctx.match));
    });
    bot.command('list', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleList());
    });
    bot.command('remove', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleRemove(ctx.match));
    });
    bot.command('check', async (ctx) => {
      if (!(await this.guardManagement(ctx))) return;
      await ctx.reply(await this.commands.handleCheck(ctx.match));
    });
    bot.command('comments', async (ctx) => {
      if (!(await this.guardComments(ctx))) return;
      await ctx.reply(await this.commands.handleComments(ctx.match));
    });
  }
}
```

- [ ] **Step 2: Update .env.example**

В `backend/.env.example` рядом с `TELEGRAM_ALLOWED_IDS` добавить:

```
# Comma-separated Telegram group chat IDs allowed to use /comments.
# Group IDs are negative (e.g. -1001234567890). Get it from bot logs or @getidsbot.
TELEGRAM_ALLOWED_GROUP_IDS=
```

- [ ] **Step 3: Backend gates**

Run: `cd backend && npm run lint && npm run build && npm run test`
Expected: зелёные.

- [ ] **Step 4: Commit**

```bash
git add backend/src/telegram/telegram-bot.service.ts backend/.env.example
git commit -m "feat(telegram): per-command auth + group whitelist for /comments"
```

---

### Task 6: Frontend — telegramUsername in account UI

**Files:**
- Create: `frontend/src/shared/lib/telegram.ts`
- Modify: `frontend/src/shared/lib/index.ts` (re-export)
- Modify: `frontend/src/entities/account/model/types.ts`
- Modify: `frontend/src/features/add-account/ui/add-account-form.tsx`
- Modify: `frontend/src/features/edit-account/ui/edit-account-row.tsx`
- Modify: `frontend/src/entities/account/ui/account-row.tsx`
- Test: `frontend/src/shared/lib/telegram.test.ts`

**Interfaces:**
- Produces:
  - `isValidTelegramUsername(raw: string): boolean`
  - `normalizeTelegramUsername(raw: string): string`
  - `Account.telegramUsername: string | null`
  - `CreateAccountPayload.telegramUsername?: string`

- [ ] **Step 1: Write the failing test**

```ts
// frontend/src/shared/lib/telegram.test.ts
import { describe, it, expect } from 'vitest'
import { isValidTelegramUsername, normalizeTelegramUsername } from './telegram'

describe('telegram username', () => {
  it('normalizes @ prefix and case', () => {
    expect(normalizeTelegramUsername('  @Ivan_Petrov ')).toBe('ivan_petrov')
  })

  it('validates length and charset', () => {
    expect(isValidTelegramUsername('ivan_petrov')).toBe(true)
    expect(isValidTelegramUsername('@ivan_petrov')).toBe(true)
    expect(isValidTelegramUsername('abcd')).toBe(false)
    expect(isValidTelegramUsername('bad-name')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/shared/lib/telegram.test.ts`
Expected: FAIL — модуль не найден.

- [ ] **Step 3: Implement the validator**

```ts
// frontend/src/shared/lib/telegram.ts

// Mirror of backend TELEGRAM_USERNAME_REGEX: 5–32 latin/digit/underscore.
const TELEGRAM_USERNAME_REGEX = /^[a-zA-Z0-9_]{5,32}$/

export function normalizeTelegramUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').trim().toLowerCase()
}

export function isValidTelegramUsername(raw: string): boolean {
  return TELEGRAM_USERNAME_REGEX.test(normalizeTelegramUsername(raw))
}
```

Ре-экспорт в `frontend/src/shared/lib/index.ts` (добавить строку рядом с другими):

```ts
export * from './telegram'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/shared/lib/telegram.test.ts`
Expected: PASS.

- [ ] **Step 5: Extend the Account type**

В `entities/account/model/types.ts`:

```ts
export interface Account {
  id: number
  username: string
  fullName: string | null
  phone: string
  telegramUsername: string | null
  isActive: boolean
  isSubscribed: boolean | null
  subscriptionCheckedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  phone: string
  telegramUsername?: string
  isActive?: boolean
}
```

- [ ] **Step 6: Add the field to the add form**

В `add-account-form.tsx`:
- импорт: `import { isValidKgPhone, normalizeKgPhone, normalizeTelegramUsername, isValidTelegramUsername } from '@/shared/lib'`
- состояние: `const [telegram, setTelegram] = useState('')`
- валидность (пустое поле допустимо): `const telegramValid = telegram.trim().length === 0 || isValidTelegramUsername(telegram)`
- `canSubmit` дополнить `&& telegramValid`
- в `mutateAsync` payload добавить: `telegramUsername: telegram.trim() ? normalizeTelegramUsername(telegram) : undefined,`
- в `onSuccess` добавить `setTelegram('')`
- добавить поле в разметку после блока «Имя»:

```tsx
      <div className="space-y-1.5">
        <Label htmlFor="telegram">Telegram</Label>
        <Input
          id="telegram"
          value={telegram}
          onChange={(e) => setTelegram(e.target.value)}
          placeholder="@username"
          aria-invalid={telegram.trim().length > 0 && !telegramValid}
        />
        {telegram.trim().length > 0 && !telegramValid ? (
          <p className="text-sm text-destructive">
            Логин: латинские буквы, цифры, «_», 5–32 символа.
          </p>
        ) : null}
      </div>
```

- [ ] **Step 7: Add the field to the edit form**

В `edit-account-row.tsx` — по аналогии:
- импорт `normalizeTelegramUsername, isValidTelegramUsername` из `@/shared/lib`
- `const [telegram, setTelegram] = useState(account.telegramUsername ?? '')`
- `const telegramValid = telegram.trim().length === 0 || isValidTelegramUsername(telegram)`
- `canSave` дополнить `&& telegramValid`
- в payload: `telegramUsername: telegram.trim() ? normalizeTelegramUsername(telegram) : undefined,`
- поле в разметке после блока «Имя» (id `telegram-${account.id}`, aria-label «Telegram», та же валидация-подсказка).

> Очистка логина: пустое поле шлёт `undefined`, поэтому существующее значение не изменится. Полноценная очистка на бэке доступна через передачу пустой строки (нормализуется в `null`) — но в UI это вне скоупа задачи; поле опциональное для заполнения.

- [ ] **Step 8: Show TG in the account row**

В `entities/account/ui/account-row.tsx` после блока `fullName`:

```tsx
      {account.telegramUsername ? (
        <span className="text-sm text-muted-foreground">
          TG @{account.telegramUsername}
        </span>
      ) : null}
```

- [ ] **Step 9: Frontend gates**

Run: `cd frontend && npm run lint && npm run build && npm run test`
Expected: зелёные.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/shared/lib/telegram.ts frontend/src/shared/lib/index.ts frontend/src/shared/lib/telegram.test.ts frontend/src/entities/account frontend/src/features/add-account frontend/src/features/edit-account
git commit -m "feat(accounts-ui): telegramUsername field in add/edit forms + row"
```

---

## Финальная проверка (после всех задач)

- [ ] `cd backend && npm run lint && npm run build && npm run test` — зелёные.
- [ ] `cd frontend && npm run lint && npm run build && npm run test` — зелёные.
- [ ] Обновить `MEMORY.md` (секция про команду `/comments`) и `STRUCTURE.md` (новые файлы `telegram.constants.ts`, `shared/lib/telegram.ts`, метод `getNonCommenters`).
- [ ] Живой прогон — **вне этой сессии**, после того как пользователь вставит `TELEGRAM_BOT_TOKEN` и `TELEGRAM_ALLOWED_GROUP_IDS`, добавит бота в группу и обновит нужный пост в мониторинге.

## Замечания по интеграции

- **Циклических зависимостей нет:** `TelegramModule → MonitoringModule → (Accounts/Instagram/Whatsapp)Module`; ни один из них не импортирует `TelegramModule`. `forwardRef` не нужен.
- **Снимок комментариев** заполняется только при «Обновить» поста в вебе (`runCheck`). Поэтому по совсем новой ссылке `/comments` вернёт «пост не отслеживается» — это ожидаемое поведение (данные из снимка, «без обновления контента»).
- **Тег работает** обычным текстом `@username`: Telegram уведомляет участника группы по его публичному @username. Числовой `text_mention` не используется (у всех есть публичный логин).
