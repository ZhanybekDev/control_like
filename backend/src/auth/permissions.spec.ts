import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALL_MAILINGS,
  ALL_PERMISSIONS,
  MAILINGS,
  PERMISSION_SECTIONS,
  isMailing,
  isPermission,
} from './permissions';

const SRC_ROOT = join(__dirname, '..');

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.ts') && !full.endsWith('.spec.ts') ? [full] : [];
  });

const controllers = (): string[] =>
  sourceFiles(SRC_ROOT).filter((file) => file.endsWith('.controller.ts'));

const permissionsUsedIn = (file: string): string[] => {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/@RequirePermission\(([^)]*)\)/g)].flatMap(
    (match) => [...match[1].matchAll(/'([^']+)'/g)].map((inner) => inner[1]),
  );
};

// Каталог прав и код обязаны сходиться в обе стороны. Право, которого нет ни на
// одном маршруте, — пустая галочка в матрице; декоратор со строкой, которой нет
// в каталоге, — маршрут, закрытый навсегда, потому что выдать это право неоткуда.
// Ошибиться здесь легко: прав семнадцать, а мест их применения — полсотни.
describe('Каталог прав и его применение в коде', () => {
  const used = new Set(controllers().flatMap(permissionsUsedIn));

  it('should_only_reference_permissions_that_exist_in_the_catalog', () => {
    const unknown = [...used].filter(
      (permission) => !ALL_PERMISSIONS.includes(permission),
    );
    expect(unknown).toEqual([]);
  });

  it('should_use_every_permission_the_catalog_offers', () => {
    const unused = ALL_PERMISSIONS.filter(
      (permission) => !used.has(permission),
    );
    expect(unused).toEqual([]);
  });

  // Прежний RolesGuard подключался вручную и молча не работал без @UseGuards.
  // Если декоратор @Roles где-то уцелел, маршрут остался без всякой защиты.
  it('should_not_leave_any_route_on_the_removed_roles_decorator', () => {
    const leftovers = sourceFiles(SRC_ROOT).filter((file) =>
      /^\s*@Roles\(/m.test(readFileSync(file, 'utf8')),
    );
    expect(leftovers).toEqual([]);
  });

  // Список закрытых маршрутов до перехода на права. Снят grep'ом с рабочего
  // кода и зафиксирован здесь: тест падает, если маршрут потерял защиту при
  // замене полусотни декораторов вручную.
  it('should_keep_every_route_that_was_guarded_before_the_migration', () => {
    const expected: Record<string, number> = {
      // Было 7: список аккаунтов и карточка по id отдавали телефон и Telegram
      // любому авторизованному — закрыты правом `accounts.view`.
      'accounts/accounts.controller.ts': 9,
      'users/users.controller.ts': 6,
      // Было 3: чтение списка заявок отдавало телефон, дату рождения и код
      // подтверждения Telegram любому авторизованному.
      'submissions/submissions.controller.ts': 5,
      // Было 6: `POST :id/remind` (напоминание о лайке) удалён вместе с лайками.
      'monitoring/monitoring.controller.ts': 5,
      'instagram/instagram.controller.ts': 6,
      // Было 11: учёт присутствия отменён, и вместе с ним ушли графики смен
      // (три маршрута) и правка/удаление смены сменились правкой КПД.
      'kpd/kpd-admin.controller.ts': 7,
      // Классовое право, четыре пишущих маршрута, ручная рассылка и продление:
      // раньше классовый @Roles закрывал первые шесть скопом, продление
      // добавилось вместе с историей продлений.
      'contracts/contracts.controller.ts': 7,
      'config-options/config-options.controller.ts': 5,
      'proposals/proposals.controller.ts': 2,
      'fund/fund.controller.ts': 5,
      // Список, карта выездов и поток видео — `view`, закрытие дела —
      // `manage`, удаление видео — `delete`.
      'video-reports/video-reports-admin.controller.ts': 5,
    };

    const actual = Object.fromEntries(
      Object.keys(expected).map((relative) => [
        relative,
        permissionsUsedIn(join(SRC_ROOT, relative)).length,
      ]),
    );
    expect(actual).toEqual(expected);
  });

  it('should_expose_view_and_manage_for_every_section', () => {
    for (const section of PERMISSION_SECTIONS) {
      expect(ALL_PERMISSIONS).toContain(`${section.code}.view`);
      expect(ALL_PERMISSIONS).toContain(`${section.code}.manage`);
    }
  });

  it('should_describe_every_section_and_extra_operation_in_russian', () => {
    for (const section of PERMISSION_SECTIONS) {
      expect(section.name.length).toBeGreaterThan(2);
      expect(section.hint.length).toBeGreaterThan(10);
      for (const extra of section.extras) {
        expect(extra.name.length).toBeGreaterThan(2);
        expect(extra.hint.length).toBeGreaterThan(10);
      }
    }
  });
});

describe('Подписки на рассылки', () => {
  /**
   * Страж: подписка не открывает дверей.
   *
   * `mail.*` живёт в той же таблице, что и права, и `PermissionsGuard` умеет
   * проверить любой код. Значит повесить подписку на маршрут технически можно —
   * и тогда «получать письмо» молча превратится в «иметь доступ». Разница
   * принципиальная: подписки выданы всем ролям миграцией, включая `user`.
   */
  it('ни один маршрут не требует подписку вместо права', () => {
    const used = new Set(controllers().flatMap(permissionsUsedIn));
    const abused = [...used].filter((code) => isMailing(code));

    expect(abused).toEqual([]);
  });

  it('коды рассылок не пересекаются с правами', () => {
    const overlap = ALL_MAILINGS.filter((code) => isPermission(code));

    expect(overlap).toEqual([]);
  });

  it('каждая рассылка живёт в своём пространстве имён', () => {
    expect(ALL_MAILINGS.every((code) => code.startsWith('mail.'))).toBe(true);
  });

  it('коды рассылок уникальны', () => {
    expect(new Set(ALL_MAILINGS).size).toBe(ALL_MAILINGS.length);
  });

  // Каталог читает администратор, а не разработчик: без названия и пояснения
  // галочка «mail.kpd» ничего ему не говорит.
  it('у каждой рассылки есть человеческое название и пояснение', () => {
    for (const mailing of MAILINGS) {
      expect(mailing.name.length).toBeGreaterThan(0);
      expect(mailing.hint.length).toBeGreaterThan(0);
    }
  });

  it('подписки не попадают в синтезируемый список прав', () => {
    expect(ALL_PERMISSIONS.some((code) => code.startsWith('mail.'))).toBe(
      false,
    );
  });
});
