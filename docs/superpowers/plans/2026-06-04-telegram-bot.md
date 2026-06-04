# Telegram Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить Telegram-бота (grammY, long-polling) как второй интерфейс к существующей логике бэкенда: команды `/add /list /remove /check` для управления списком инстаграм-логинов и проверки поста на лайки, с whitelist-доступом.

**Architecture:** NestJS-модуль `backend/src/telegram/`. Чистая логика команд в `TelegramCommandsService` (возвращает текст, юнит-тестируемо, переиспользует `AccountsService` + `LikesService`); grammY-обвязка с lifecycle и whitelist в `TelegramBotService`; форматирование в `telegram.formatter.ts`. Бот опционален: без `TELEGRAM_BOT_TOKEN` не стартует. Бэкенд-логика и схема БД не меняются.

**Tech Stack:** NestJS 11, grammY (latest), @nestjs/config 4, Jest + ts-jest.

**Spec:** `docs/superpowers/specs/2026-06-04-telegram-bot-design.md`

---

## File Structure

```
backend/src/
├── common/
│   └── instagram.constants.ts        # NEW: INSTAGRAM_USERNAME_REGEX, INSTAGRAM_POST_URL_REGEX
├── accounts/dto/create-account.dto.ts # MODIFY: import username regex from common
├── likes/
│   ├── dto/check-likes.dto.ts         # MODIFY: import url regex from common
│   └── likes.module.ts                # MODIFY: exports: [LikesService]
├── telegram/
│   ├── telegram.formatter.ts          # NEW: formatAccountList, formatCheckResult
│   ├── telegram-commands.service.ts   # NEW: pure command logic → text
│   ├── telegram-commands.service.spec.ts # NEW: Jest unit
│   ├── telegram-bot.service.ts        # NEW: grammY Bot, lifecycle, whitelist
│   └── telegram.module.ts             # NEW
├── app.module.ts                      # MODIFY: import TelegramModule
└── (backend/.env.example, .env)       # MODIFY: TELEGRAM_BOT_TOKEN, TELEGRAM_ALLOWED_IDS
```

---

## Task 0: deps, env, shared regex, module exports

**Files:**
- Install: `grammy`
- Create: `backend/src/common/instagram.constants.ts`
- Modify: `backend/src/accounts/dto/create-account.dto.ts`, `backend/src/likes/dto/check-likes.dto.ts`, `backend/src/likes/likes.module.ts`, `backend/.env.example`, `backend/.env`

- [ ] **Step 1: Install grammY**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npm install grammy`
Expected: installs without error, adds `grammy` to dependencies. Pin whatever version resolves (caret is fine).

- [ ] **Step 2: Create `backend/src/common/instagram.constants.ts`**

```ts
// Instagram usernames: letters, digits, dots and underscores, up to 30 chars.
export const INSTAGRAM_USERNAME_REGEX = /^[a-zA-Z0-9._]{1,30}$/;

// Instagram post/reel/tv URL — matches the shareable link form.
export const INSTAGRAM_POST_URL_REGEX =
  /instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/;
```

- [ ] **Step 3: Update `backend/src/accounts/dto/create-account.dto.ts`**

Replace the local `INSTAGRAM_USERNAME` const with the shared import. Final file:
```ts
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { INSTAGRAM_USERNAME_REGEX } from '../../common/instagram.constants';

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateAccountDto {
  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME_REGEX, {
    message:
      'username must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  username: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fullName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
```

- [ ] **Step 4: Update `backend/src/likes/dto/check-likes.dto.ts`**

```ts
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { INSTAGRAM_POST_URL_REGEX } from '../../common/instagram.constants';

const trimValue = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CheckLikesDto {
  @Transform(trimValue)
  @IsString()
  @Matches(INSTAGRAM_POST_URL_REGEX, {
    message:
      'postUrl must be an Instagram post/reel URL (e.g. https://www.instagram.com/p/XXXX/)',
  })
  postUrl: string;
}
```

- [ ] **Step 5: Export LikesService — `backend/src/likes/likes.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { InstagramModule } from '../instagram/instagram.module';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';

@Module({
  imports: [AccountsModule, InstagramModule],
  controllers: [LikesController],
  providers: [LikesService],
  exports: [LikesService],
})
export class LikesModule {}
```

- [ ] **Step 6: Add env vars to `backend/.env.example` and `backend/.env`**

Append to both files:
```
# Telegram bot
TELEGRAM_BOT_TOKEN=
# CSV разрешённых Telegram user ID, напр. 123456789,987654321
TELEGRAM_ALLOWED_IDS=
```
(Leave values empty; bot stays disabled until a token is provided.)

- [ ] **Step 7: Verify existing tests still pass after the regex refactor**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npm test`
Expected: existing suites (accounts, likes, instagram) PASS — the regex extraction is behavior-preserving.

- [ ] **Step 8: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add backend/src/common backend/src/accounts/dto/create-account.dto.ts \
        backend/src/likes/dto/check-likes.dto.ts backend/src/likes/likes.module.ts \
        backend/.env.example backend/package.json backend/package-lock.json
git commit -m "chore(backend): add grammy, shared instagram regex, export LikesService"
```
(`.env` is gitignored — not committed.)

---

## Task 1: telegram.formatter.ts

**Files:**
- Create: `backend/src/telegram/telegram.formatter.ts`

- [ ] **Step 1: Create `backend/src/telegram/telegram.formatter.ts`**

```ts
import type { Account } from '../accounts/entities/account.entity';
import type { LikeCheckResult } from '../likes/likes.service';

export function formatAccountList(accounts: Account[]): string {
  if (accounts.length === 0) {
    return 'Список пуст. Добавь логин командой: /add <username>';
  }
  const lines = accounts.map(
    (a) =>
      `${a.isActive ? '🟢' : '⚪️'} @${a.username}${a.fullName ? ` — ${a.fullName}` : ''}`,
  );
  return `Аккаунты (${accounts.length}):\n${lines.join('\n')}`;
}

export function formatCheckResult(result: LikeCheckResult): string {
  if (result.checked === 0) {
    return 'Нет активных аккаунтов для проверки. Добавь их командой /add.';
  }
  const lines = result.results.map(
    (i) => `${i.liked ? '✅' : '❌'} @${i.username}`,
  );
  let text =
    `Результат: ${result.likedCount} из ${result.checked} лайкнули\n` +
    `Всего лайков у поста: ${result.totalLikes}\n\n` +
    lines.join('\n');
  if (result.likersFetched < result.totalLikes) {
    text +=
      `\n\n⚠️ Instagram отдал ${result.likersFetched} из ${result.totalLikes} ` +
      `лайкнувших — при большом числе лайков часть могла не попасть в выборку.`;
  }
  return text;
}
```

- [ ] **Step 2: Typecheck**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npx tsc --noEmit -p tsconfig.json`
Expected: clean (confirms `Account` and `LikeCheckResult` import paths resolve).

- [ ] **Step 3: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add backend/src/telegram/telegram.formatter.ts
git commit -m "feat(telegram): add message formatters for account list and check result"
```

---

## Task 2: TelegramCommandsService (TDD)

**Files:**
- Create: `backend/src/telegram/telegram-commands.service.ts`
- Test: `backend/src/telegram/telegram-commands.service.spec.ts`

- [ ] **Step 1: Write failing test `backend/src/telegram/telegram-commands.service.spec.ts`**

```ts
import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService, type LikeCheckResult } from '../likes/likes.service';
import { Account } from '../accounts/entities/account.entity';
import { TelegramCommandsService } from './telegram-commands.service';

const account = (over: Partial<Account>): Account => ({
  id: 1,
  username: 'john',
  fullName: null,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('TelegramCommandsService', () => {
  let service: TelegramCommandsService;
  const accountsService = {
    create: jest.fn(),
    findAll: jest.fn(),
    remove: jest.fn(),
  };
  const likesService = { check: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramCommandsService,
        { provide: AccountsService, useValue: accountsService },
        { provide: LikesService, useValue: likesService },
      ],
    }).compile();
    service = module.get(TelegramCommandsService);
  });

  describe('handleAdd', () => {
    it('should_add_account_and_confirm', async () => {
      accountsService.create.mockResolvedValue(account({ username: 'jane' }));
      const reply = await service.handleAdd('jane');
      expect(accountsService.create).toHaveBeenCalledWith({ username: 'jane' });
      expect(reply).toContain('@jane');
    });

    it('should_report_usage_when_empty', async () => {
      const reply = await service.handleAdd('');
      expect(reply).toMatch(/\/add/);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_reject_invalid_username', async () => {
      const reply = await service.handleAdd('bad name!!');
      expect(reply).toMatch(/некоррект/i);
      expect(accountsService.create).not.toHaveBeenCalled();
    });

    it('should_report_duplicate', async () => {
      accountsService.create.mockRejectedValue(new ConflictException('dup'));
      const reply = await service.handleAdd('john');
      expect(reply).toMatch(/уже/i);
    });
  });

  describe('handleList', () => {
    it('should_say_empty_when_no_accounts', async () => {
      accountsService.findAll.mockResolvedValue([]);
      const reply = await service.handleList();
      expect(reply).toMatch(/пуст/i);
    });

    it('should_list_accounts_with_status', async () => {
      accountsService.findAll.mockResolvedValue([
        account({ id: 1, username: 'john', isActive: true }),
        account({ id: 2, username: 'jane', isActive: false }),
      ]);
      const reply = await service.handleList();
      expect(reply).toContain('@john');
      expect(reply).toContain('@jane');
    });
  });

  describe('handleRemove', () => {
    it('should_remove_existing_account', async () => {
      accountsService.findAll.mockResolvedValue([account({ id: 7, username: 'john' })]);
      const reply = await service.handleRemove('JOHN');
      expect(accountsService.remove).toHaveBeenCalledWith(7);
      expect(reply).toMatch(/john/i);
    });

    it('should_report_not_found', async () => {
      accountsService.findAll.mockResolvedValue([account({ username: 'john' })]);
      const reply = await service.handleRemove('ghost');
      expect(accountsService.remove).not.toHaveBeenCalled();
      expect(reply).toMatch(/не найден/i);
    });
  });

  describe('handleCheck', () => {
    const result: LikeCheckResult = {
      postUrl: 'https://www.instagram.com/p/AAA/',
      shortcode: 'AAA',
      mediaId: '1',
      totalLikes: 10,
      likersFetched: 10,
      checked: 2,
      likedCount: 1,
      results: [
        { id: 1, username: 'john', fullName: null, liked: true },
        { id: 2, username: 'jane', fullName: null, liked: false },
      ],
    };

    it('should_return_formatted_result', async () => {
      likesService.check.mockResolvedValue(result);
      const reply = await service.handleCheck('https://www.instagram.com/p/AAA/');
      expect(likesService.check).toHaveBeenCalledWith('https://www.instagram.com/p/AAA/');
      expect(reply).toContain('✅ @john');
      expect(reply).toContain('❌ @jane');
      expect(reply).toMatch(/1 из 2/);
    });

    it('should_reject_non_instagram_url', async () => {
      const reply = await service.handleCheck('https://example.com/x');
      expect(reply).toMatch(/instagram/i);
      expect(likesService.check).not.toHaveBeenCalled();
    });

    it('should_surface_instagram_error', async () => {
      likesService.check.mockRejectedValue(new Error('Instagram session expired'));
      const reply = await service.handleCheck('https://www.instagram.com/p/AAA/');
      expect(reply).toMatch(/Instagram session expired/);
    });
  });
});
```

- [ ] **Step 2: Run — confirm FAIL (no module)**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npx jest telegram-commands`
Expected: FAIL — cannot find `./telegram-commands.service`.

- [ ] **Step 3: Implement `backend/src/telegram/telegram-commands.service.ts`**

```ts
import { ConflictException, Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { LikesService } from '../likes/likes.service';
import {
  INSTAGRAM_POST_URL_REGEX,
  INSTAGRAM_USERNAME_REGEX,
} from '../common/instagram.constants';
import { formatAccountList, formatCheckResult } from './telegram.formatter';

const HELP = [
  'Control Like — бот проверки лайков Instagram.',
  '',
  'Команды:',
  '/add <username> — добавить логин в список',
  '/list — показать список логинов',
  '/remove <username> — удалить логин',
  '/check <ссылка> — проверить, кто из списка лайкнул пост',
].join('\n');

@Injectable()
export class TelegramCommandsService {
  constructor(
    private readonly accounts: AccountsService,
    private readonly likes: LikesService,
  ) {}

  helpText(): string {
    return HELP;
  }

  async handleAdd(arg: string): Promise<string> {
    const username = (arg ?? '').trim().toLowerCase();
    if (!username) {
      return 'Использование: /add <username>';
    }
    if (!INSTAGRAM_USERNAME_REGEX.test(username)) {
      return 'Некорректный username. Разрешены буквы, цифры, точки и подчёркивания (до 30 символов).';
    }
    try {
      const created = await this.accounts.create({ username });
      return `✅ Добавлен @${created.username}`;
    } catch (error) {
      if (error instanceof ConflictException) {
        return `@${username} уже в списке`;
      }
      throw error;
    }
  }

  async handleList(): Promise<string> {
    const accounts = await this.accounts.findAll();
    return formatAccountList(accounts);
  }

  async handleRemove(arg: string): Promise<string> {
    const username = (arg ?? '').trim().toLowerCase();
    if (!username) {
      return 'Использование: /remove <username>';
    }
    const accounts = await this.accounts.findAll();
    const found = accounts.find((a) => a.username === username);
    if (!found) {
      return `@${username} не найден в списке`;
    }
    await this.accounts.remove(found.id);
    return `🗑 Удалён @${username}`;
  }

  async handleCheck(arg: string): Promise<string> {
    const url = (arg ?? '').trim();
    if (!url) {
      return 'Использование: /check <ссылка на пост>';
    }
    if (!INSTAGRAM_POST_URL_REGEX.test(url)) {
      return 'Это не похоже на ссылку на пост Instagram (нужна форма https://www.instagram.com/p/XXXX/).';
    }
    try {
      const result = await this.likes.check(url);
      return formatCheckResult(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'неизвестная ошибка';
      return `⚠️ Не удалось проверить: ${message}`;
    }
  }
}
```

- [ ] **Step 4: Run — confirm PASS**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npx jest telegram-commands`
Expected: PASS (all describe blocks green).

- [ ] **Step 5: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add backend/src/telegram/telegram-commands.service.ts \
        backend/src/telegram/telegram-commands.service.spec.ts
git commit -m "feat(telegram): command logic service with unit tests (TDD)"
```

---

## Task 3: TelegramBotService (grammY wiring + lifecycle + whitelist)

**Files:**
- Create: `backend/src/telegram/telegram-bot.service.ts`

> Note: this file is the thin grammY plumbing layer (lifecycle, middleware, command routing). It has no unit test by design — all testable logic lives in `TelegramCommandsService`. It is covered by build + manual smoke.

- [ ] **Step 1: Create `backend/src/telegram/telegram-bot.service.ts`**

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

    const allowed = this.parseAllowedIds(
      this.config.get<string>('TELEGRAM_ALLOWED_IDS'),
    );
    if (allowed.size === 0) {
      this.logger.warn(
        'TELEGRAM_ALLOWED_IDS is empty — the bot will reject every user.',
      );
    }

    const bot = new Bot(token);
    this.registerAuth(bot, allowed);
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

  private parseAllowedIds(raw: string | undefined): Set<number> {
    const ids = (raw ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map((part) => Number(part))
      .filter((id) => Number.isInteger(id));
    return new Set(ids);
  }

  private registerAuth(bot: Bot, allowed: Set<number>): void {
    bot.use(async (ctx: Context, next) => {
      const userId = ctx.from?.id;
      if (userId === undefined || !allowed.has(userId)) {
        this.logger.warn(`Rejected update from user ${String(userId)}`);
        if (ctx.chat) {
          await ctx.reply('⛔ Нет доступа.');
        }
        return;
      }
      await next();
    });
  }

  private registerCommands(bot: Bot): void {
    bot.command(['start', 'help'], (ctx) =>
      ctx.reply(this.commands.helpText()),
    );
    bot.command('add', async (ctx) =>
      ctx.reply(await this.commands.handleAdd(ctx.match)),
    );
    bot.command('list', async (ctx) =>
      ctx.reply(await this.commands.handleList()),
    );
    bot.command('remove', async (ctx) =>
      ctx.reply(await this.commands.handleRemove(ctx.match)),
    );
    bot.command('check', async (ctx) =>
      ctx.reply(await this.commands.handleCheck(ctx.match)),
    );
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && npx tsc --noEmit -p tsconfig.json`
Expected: clean. If grammY's `ctx.match` type is `string | RegExpMatchArray` and tsc complains passing it to `handleAdd(arg: string)`, coerce at the call site with `String(ctx.match)` (grammY's `command()` always yields a string match — `String()` is safe). Apply that coercion only if the compiler requires it; do not add `any`.

- [ ] **Step 3: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add backend/src/telegram/telegram-bot.service.ts
git commit -m "feat(telegram): grammY bot service with lifecycle and whitelist"
```

---

## Task 4: TelegramModule + app wiring + gates

**Files:**
- Create: `backend/src/telegram/telegram.module.ts`
- Modify: `backend/src/app.module.ts`

- [ ] **Step 1: Create `backend/src/telegram/telegram.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { LikesModule } from '../likes/likes.module';
import { TelegramCommandsService } from './telegram-commands.service';
import { TelegramBotService } from './telegram-bot.service';

@Module({
  imports: [AccountsModule, LikesModule],
  providers: [TelegramCommandsService, TelegramBotService],
})
export class TelegramModule {}
```

- [ ] **Step 2: Wire into `backend/src/app.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AccountsModule } from './accounts/accounts.module';
import { LikesModule } from './likes/likes.module';
import { TelegramModule } from './telegram/telegram.module';
import { dataSourceOptions } from './config/typeorm.config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot(dataSourceOptions),
    AccountsModule,
    LikesModule,
    TelegramModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

- [ ] **Step 3: Run ALL gates**

Run:
```bash
cd /Users/mak/Desktop/all_project/control_like/backend
npm run lint
npm run build
npm test
```
Expected: all green. `npm run build` (`nest build`) compiles the whole backend including grammY. `npm test` runs all suites including `telegram-commands`. Fix any error WITHOUT `any`/`@ts-ignore`.

- [ ] **Step 4: Smoke — app boots with bot disabled (no token)**

Run: `cd /Users/mak/Desktop/all_project/control_like/backend && timeout 12 npm run start 2>&1 | head -40 || true`
Expected: Nest boots; log line `TELEGRAM_BOT_TOKEN is not set — Telegram bot is disabled.` appears; no crash. (DB must be reachable for full boot; if DB is down the TypeORM error is unrelated to this task — note it and rely on build+lint+test as the gate.)

- [ ] **Step 5: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add backend/src/telegram/telegram.module.ts backend/src/app.module.ts
git commit -m "feat(telegram): register TelegramModule in app"
```

---

## Task 5: docs

**Files:**
- Modify: `STRUCTURE.md`, `MEMORY.md`, `CLAUDE.md`

- [ ] **Step 1: Update `STRUCTURE.md`**

In the backend tree (`backend/src/`) add the new module after `likes/`:
```
│   │   ├── telegram/         # Telegram-бот (grammY, long-polling)
│   │   │   ├── telegram-bot.service.ts       # grammY Bot: lifecycle, whitelist, роутинг команд
│   │   │   ├── telegram-commands.service.ts  # чистая логика команд (reuse Accounts/Likes)
│   │   │   ├── telegram.formatter.ts         # форматирование ответов
│   │   │   └── telegram.module.ts
│   │   ├── common/           # shared константы (instagram regex)
```
Update «Последнее обновление» date to 2026-06-04.

- [ ] **Step 2: Update `CLAUDE.md` — раздел «Внешние API»**

Change the `### Внешние API` section content from `none` to:
```
Telegram Bot API (grammY, long-polling) — бот-интерфейс к управлению логинами и проверке лайков. Instagram private API (cookie-auth) — получение лайкнувших пост.
```

- [ ] **Step 3: Update `MEMORY.md`**

Append a dated entry (2026-06-04):
```
## Telegram-бот (2026-06-04)

Добавлен Telegram-бот как второй интерфейс к бэкенду (модуль backend/src/telegram/).
- Стек: grammY напрямую (не nestjs-telegraf — Nest 11 peer-dep риск), long-polling, NestJS lifecycle.
- Команды: /add /list /remove /check. Переиспользует AccountsService + LikesService (общий список с вебом).
- Доступ: whitelist по TELEGRAM_ALLOWED_IDS (CSV). Бот опционален: без TELEGRAM_BOT_TOKEN не стартует (лог-warning).
- Логика в TelegramCommandsService (юнит-тесты), grammY-обвязка в TelegramBotService (без unit-теста by design).
- Вынесены общие regex в src/common/instagram.constants.ts (username + post URL), используются в DTO и боте.
- Spec: docs/superpowers/specs/2026-06-04-telegram-bot-design.md; Plan: docs/superpowers/plans/2026-06-04-telegram-bot.md.
```

- [ ] **Step 4: Commit**

```bash
cd /Users/mak/Desktop/all_project/control_like
git add STRUCTURE.md CLAUDE.md MEMORY.md
git commit -m "docs: document Telegram bot module"
```

---

## Self-Review (выполнено при написании плана)

**Spec coverage:**
- Команды /add /list /remove /check + /start /help → Task 2 (commands) + Task 3 (routing). ✓
- grammY напрямую, long-polling → Task 0 (install), Task 3 (Bot, void start). ✓
- Whitelist TELEGRAM_ALLOWED_IDS → Task 3 (parseAllowedIds + registerAuth). ✓
- Бот опционален без токена → Task 3 (onModuleInit early return + warn). ✓
- Reuse AccountsService/LikesService, общий список → Task 2 (inject + calls), Task 0 (export LikesService). ✓
- Вынос URL-regex (и username-regex) в общую константу → Task 0. ✓
- Обработка ошибок (дубликат/не найден/плохой URL/Instagram-ошибка) без глушения → Task 2 handlers + тесты. ✓
- env TELEGRAM_BOT_TOKEN/ALLOWED_IDS → Task 0 Step 6. ✓
- Тесты Jest на commands → Task 2. Гейты lint/build/test → Task 4. ✓
- Docs STRUCTURE/MEMORY/CLAUDE → Task 5. ✓

**Placeholder scan:** полный код в каждом шаге, плейсхолдеров нет.

**Type consistency:** `handleAdd/handleList/handleRemove/handleCheck(arg: string): Promise<string>`, `helpText(): string` — согласованы между Task 2 (impl+test) и Task 3 (вызовы `ctx.match`). `formatAccountList(Account[])`, `formatCheckResult(LikeCheckResult)` — согласованы Task 1 ↔ Task 2. `INSTAGRAM_USERNAME_REGEX`/`INSTAGRAM_POST_URL_REGEX` — Task 0 определены, Task 2 используются. `LikeCheckResult` импортируется из `../likes/likes.service` (существующий экспорт). ✓

**Зона риска (проверить при исполнении):** тип `ctx.match` в grammY (Task 3 Step 2) — при необходимости `String(ctx.match)`; точная сигнатура `bot.command([...])` для массива алиасов start/help (grammY поддерживает массив команд).
```
