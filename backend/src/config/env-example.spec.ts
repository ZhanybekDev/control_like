import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Каждая переменная окружения, которую читает бэкенд, описана в обоих
 * шаблонах: `.env.example` (прод-стек) и `backend/.env.example` (локально).
 *
 * `.env` сервера выкаткой не обновляется. Переменная, о которой шаблон молчит,
 * всплывает падением бэкенда на первой выкатке — так чуть не упал прод с
 * PR #5 (S3_*, CHAT_*, MINIAPP_URL). Тест ловит это до merge.
 */

const SRC = join(__dirname, '..');
const ROOT_EXAMPLE = join(SRC, '..', '..', '.env.example');
const BACKEND_EXAMPLE = join(SRC, '..', '.env.example');

// Нужна только тестам (SQL-спеки), на проде её нет.
const TEST_ONLY = new Set(['TEST_DB_DATABASE']);

// Как бэкенд читает окружение: ConfigService, обёртки вида `positiveIntEnv`,
// поля кук Instagram и константы с именем переменной.
const READ_PATTERNS: RegExp[] = [
  /\b(?:get|getOrThrow)\s*(?:<[^>]*>)?\(\s*'([A-Z][A-Z0-9_]*)'/g,
  /\b[a-zA-Z]*Env\(\s*(?:config\s*,\s*)?'([A-Z][A-Z0-9_]*)'/g,
  /\bfield\(\s*'[a-z_]+'\s*,\s*'([A-Z][A-Z0-9_]*)'\s*\)/g,
  /\bconst\s+[A-Z_]*ENV[A-Z_]*\s*=\s*'([A-Z][A-Z0-9_]*)'/g,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.spec.ts') ? [path] : [];
  });
}

function keysReadByCode(): Set<string> {
  const keys = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of READ_PATTERNS) {
      for (const match of text.matchAll(pattern)) keys.add(match[1]);
    }
  }
  return keys;
}

function keysInExample(path: string): Set<string> {
  const keys = readFileSync(path, 'utf8')
    .split('\n')
    .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
    .filter((key): key is string => key !== undefined);
  return new Set(keys);
}

describe('шаблоны .env', () => {
  const read = keysReadByCode();

  // Иначе тест прошёл бы вхолостую, перестань шаблоны поиска находить чтения.
  it('should_find_the_variables_the_code_actually_reads', () => {
    for (const key of [
      'PORT',
      'JWT_SECRET',
      'S3_BUCKET',
      'CHAT_MAX_FILE_MB',
      'INSTAGRAM_SESSIONID',
      'INSTAGRAM_CRED_KEY',
      'ORG_NUDGE_COOLDOWN_MINUTES',
      'WHATSAPP_MIN_DELAY_MS',
    ]) {
      expect(read).toContain(key);
    }
  });

  it('should_describe_every_variable_in_the_production_template', () => {
    const documented = keysInExample(ROOT_EXAMPLE);
    const missing = [...read].filter(
      (key) => !TEST_ONLY.has(key) && !documented.has(key),
    );
    expect(missing).toEqual([]);
  });

  it('should_describe_every_variable_in_the_local_template', () => {
    const documented = keysInExample(BACKEND_EXAMPLE);
    expect([...read].filter((key) => !documented.has(key))).toEqual([]);
  });
});
