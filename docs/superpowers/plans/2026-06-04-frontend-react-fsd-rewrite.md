# Frontend React + FSD Rewrite — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Переписать `frontend/` Control Like с Vue 3 на React 19 + TypeScript по архитектуре Feature-Sliced Design, с TanStack Query, Zustand, shadcn/ui (зелёная тема из auction) и i18n RU/EN.

**Architecture:** FSD 2.1 (`app → pages → widgets → features → entities → shared`, импорт строго вниз, каждый срез имеет публичный `index.ts`). Серверное состояние — TanStack Query (queries в `entities/*/model`, мутации в `features/*/model`). UI-состояние (тема) — Zustand. i18n — i18next + react-i18next + language-detector. Бэкенд-контракт не меняется.

**Tech Stack:** React 19.2, react-router-dom 7, @tanstack/react-query 5.101, zustand 5, Vite 8, Tailwind v4, shadcn (`radix-nova`) + radix-ui, lucide-react, Geist Variable, i18next 26 / react-i18next 17, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-06-04-frontend-react-fsd-rewrite-design.md`

---

## File Structure

```
frontend/
├── index.html
├── package.json
├── vite.config.ts                 # react + tailwind + alias @ + dev-proxy /api
├── vitest.config.ts               # jsdom + setup
├── vitest.setup.ts                # jest-dom + i18n init for tests
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── eslint.config.ts
├── components.json                # shadcn → @/shared/ui
├── .env / .env.example            # VITE_API_BASE_URL, VITE_API_PROXY_TARGET
├── playwright.config.ts           # сохраняется
└── src/
    ├── main.tsx
    ├── app/
    │   ├── index.tsx                       # <AppProviders><RouterProvider/></AppProviders>
    │   ├── providers/query-provider.tsx
    │   ├── providers/router-provider.tsx   # BrowserRouter + Routes
    │   └── styles/index.css
    ├── pages/
    │   ├── home/{ui/home-page.tsx,index.ts}
    │   ├── accounts/{ui/accounts-page.tsx,index.ts}
    │   ├── check/{ui/check-page.tsx,index.ts}
    │   └── about/{ui/about-page.tsx,index.ts}
    ├── widgets/
    │   ├── site-header/{ui/site-header.tsx,index.ts}
    │   ├── accounts-table/{ui/accounts-table.tsx,index.ts}
    │   └── likes-result/{ui/likes-result.tsx,index.ts}
    ├── features/
    │   ├── add-account/{ui/add-account-form.tsx,model/use-create-account.ts,index.ts}
    │   ├── edit-account/{ui/edit-account-row.tsx,model/use-update-account.ts,index.ts}
    │   ├── delete-account/{ui/delete-account-button.tsx,model/use-delete-account.ts,index.ts}
    │   ├── toggle-account/{ui/toggle-account-switch.tsx,index.ts}   # reuses use-update-account
    │   ├── check-likes/{ui/check-likes-form.tsx,model/use-check-likes.ts,index.ts}
    │   ├── theme-toggle/{ui/theme-toggle.tsx,model/theme-store.ts,index.ts}
    │   └── language-switcher/{ui/language-switcher.tsx,index.ts}
    ├── entities/
    │   ├── account/{api/accounts-api.ts,model/types.ts,model/queries.ts,ui/account-row.tsx,index.ts}
    │   ├── health/{api/health-api.ts,model/use-health.ts,ui/status-badge.tsx,index.ts}
    │   └── like-check/{api/likes-api.ts,model/types.ts,ui/like-result-row.tsx,index.ts}
    └── shared/
        ├── api/{client.ts,index.ts}
        ├── config/{env.ts,query-client.ts,index.ts}
        ├── i18n/{index.ts,locales/ru.json,locales/en.json}
        ├── lib/{utils.ts,index.ts}
        └── ui/                      # shadcn generated + index.ts barrel
```

**FSD note:** `toggle-account` переиспользует `use-update-account` из `features/edit-account`. Импорт feature→feature нарушает FSD (нельзя вбок). Поэтому хук обновления вынесен в **entity**: `entities/account/model/use-update-account.ts` мутация-хук живёт рядом с queries, а features `edit-account` и `toggle-account` импортят его вниз из entity. Аналогично create/delete-мутации — в `entities/account/model`. UI-формы остаются в features.

> **Скорректированная раскладка мутаций (FSD-совместимая):**
> - `entities/account/model/mutations.ts` — `useCreateAccount`, `useUpdateAccount`, `useDeleteAccount` (все инвалидируют `accountKeys.list`).
> - `entities/like-check/model/use-check-likes.ts` — мутация проверки.
> - features содержат только UI + вызывают эти хуки из entity (импорт вниз ✓).

---

## Task 0: Wipe Vue, scaffold React, git init

**Files:**
- Delete: всё содержимое `frontend/src/`, `frontend/e2e/vue.spec.ts`, Vue-конфиги
- Create: `frontend/package.json`, `frontend/.gitignore` (root), git repo

- [ ] **Step 1: git init (репозиторий ещё не создан)**

```bash
cd /Users/mak/Desktop/all_project/control_like
git init
git add -A
git commit -m "chore: snapshot before React rewrite" || echo "nothing to commit"
git checkout -b feature/react-fsd-rewrite
```

- [ ] **Step 2: Очистить старый фронт (Vue)**

```bash
cd /Users/mak/Desktop/all_project/control_like/frontend
rm -rf src e2e
rm -f vue.config.* env.d.ts eslint.config.ts vitest.config.ts vite.config.ts \
      tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.vitest.json \
      components.json playwright.config.ts .oxlintrc.json .prettierrc.json \
      package.json package-lock.json README.md
rm -rf node_modules
mkdir -p src
```

- [ ] **Step 3: Создать `frontend/package.json`**

```json
{
  "name": "control-like-frontend",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "lint": "eslint .",
    "typecheck": "tsc -b --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@fontsource-variable/geist": "^5.2.9",
    "@tailwindcss/vite": "^4.3.0",
    "@tanstack/react-query": "^5.101.0",
    "class-variance-authority": "^0.7.1",
    "clsx": "^2.1.1",
    "i18next": "^26.2.0",
    "i18next-browser-languagedetector": "^8.2.1",
    "lucide-react": "^1.16.0",
    "radix-ui": "^1.4.3",
    "react": "^19.2.6",
    "react-dom": "^19.2.6",
    "react-i18next": "^17.0.8",
    "react-router-dom": "^7.15.1",
    "tailwind-merge": "^3.6.0",
    "tailwindcss": "^4.3.0",
    "tw-animate-css": "^1.4.0",
    "zustand": "^5.0.13"
  },
  "devDependencies": {
    "@eslint/js": "^10.0.1",
    "@playwright/test": "^1.59.1",
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.3.0",
    "@testing-library/user-event": "^14.5.2",
    "@types/node": "^24.12.3",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@vitejs/plugin-react": "^6.0.1",
    "eslint": "^10.3.0",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.2",
    "globals": "^17.6.0",
    "jsdom": "^26.0.0",
    "typescript": "~6.0.2",
    "typescript-eslint": "^8.59.2",
    "vite": "^8.0.12",
    "vitest": "^4.1.4"
  },
  "engines": { "node": "^20.19.0 || >=22.12.0" }
}
```

- [ ] **Step 4: Установить зависимости**

Run: `cd frontend && npm install`
Expected: завершается без ошибок, появляется `package-lock.json`.

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json
git commit -m "chore: scaffold React frontend package.json, remove Vue sources"
```

---

## Task 1: TypeScript + Vite + ESLint config

**Files:**
- Create: `frontend/tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `eslint.config.ts`, `index.html`, `.env`, `.env.example`

- [ ] **Step 1: `frontend/tsconfig.json`**

```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
```

- [ ] **Step 2: `frontend/tsconfig.app.json`**

```json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "esnext",
    "types": ["vite/client", "node"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true,
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src"]
}
```

- [ ] **Step 3: `frontend/tsconfig.node.json`**

```json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023"],
    "module": "esnext",
    "types": ["node"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["vite.config.ts", "vitest.config.ts"]
}
```

- [ ] **Step 4: `frontend/vite.config.ts` (alias + dev-proxy на бэкенд)**

```ts
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  const proxyTarget = env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000'

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(__dirname, './src') } },
    server: {
      proxy: {
        '/api': { target: proxyTarget, changeOrigin: true },
      },
    },
  }
})
```

- [ ] **Step 5: `frontend/eslint.config.ts`**

```ts
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'playwright-report'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
)
```

- [ ] **Step 6: `frontend/index.html`**

```html
<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.ico" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Control Like</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 7: `.env.example` и `.env`**

`.env.example`:
```
# Базовый путь к API. В dev проксируется Vite (см. vite.config.ts) на VITE_API_PROXY_TARGET.
VITE_API_BASE_URL=/api
# Куда Vite проксирует /api в dev (origin бэкенда).
VITE_API_PROXY_TARGET=http://localhost:3000
```
Скопировать в `.env`:
```bash
cd frontend && cp .env.example .env
```

- [ ] **Step 8: typecheck заглушки нет — проверим что конфиг валиден позже. Commit**

```bash
git add frontend/tsconfig*.json frontend/vite.config.ts frontend/eslint.config.ts \
        frontend/index.html frontend/.env.example
git commit -m "chore: add TS, Vite, ESLint config and env template"
```

---

## Task 2: shared/lib + shared/config

**Files:**
- Create: `src/shared/lib/utils.ts`, `src/shared/lib/index.ts`, `src/shared/config/env.ts`, `src/shared/config/query-client.ts`, `src/shared/config/index.ts`

- [ ] **Step 1: `src/shared/lib/utils.ts`**

```ts
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
```

- [ ] **Step 2: `src/shared/lib/index.ts`**

```ts
export { cn } from './utils'
```

- [ ] **Step 3: `src/shared/config/env.ts` (fail-fast, без молчаливых дефолтов)**

```ts
function readEnv(key: string, fallback?: string): string {
  const value = import.meta.env[key]
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim()
  }
  if (fallback !== undefined) return fallback
  throw new Error(
    `Missing required env var "${key}". Check frontend/.env (see .env.example).`,
  )
}

export const ENV = {
  apiBaseUrl: readEnv('VITE_API_BASE_URL', '/api').replace(/\/+$/, ''),
} as const

export type Env = typeof ENV
```

- [ ] **Step 4: `src/shared/config/query-client.ts`**

```ts
import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
})
```

- [ ] **Step 5: `src/shared/config/index.ts`**

```ts
export { ENV, type Env } from './env'
export { queryClient } from './query-client'
```

- [ ] **Step 6: Commit**

```bash
git add frontend/src/shared/lib frontend/src/shared/config
git commit -m "feat(shared): add cn util, env reader, query client"
```

---

## Task 3: shared/api client (TDD)

**Files:**
- Create: `src/shared/api/client.ts`, `src/shared/api/index.ts`
- Test: `src/shared/api/client.test.ts`

- [ ] **Step 1: Написать падающий тест `src/shared/api/client.test.ts`**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiGet, apiPost } from './client'

function mockFetch(status: number, body: unknown): void {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(text, { status, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
}

describe('api client', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should return parsed json on success', async () => {
    mockFetch(200, { id: 1, username: 'john' })
    const result = await apiGet<{ id: number; username: string }>('/accounts/1')
    expect(result).toEqual({ id: 1, username: 'john' })
  })

  it('should throw ApiError with nest array message', async () => {
    mockFetch(400, { message: ['username must not be empty', 'invalid'] })
    await expect(apiPost('/accounts', {})).rejects.toMatchObject({
      status: 400,
      message: 'username must not be empty; invalid',
    })
    await expect(apiPost('/accounts', {})).rejects.toBeInstanceOf(ApiError)
  })

  it('should return undefined on 204', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
    const result = await apiGet<void>('/health')
    expect(result).toBeUndefined()
  })
})
```

- [ ] **Step 2: Запустить тест — должен упасть**

Run: `cd frontend && npx vitest run src/shared/api/client.test.ts`
Expected: FAIL — `Cannot find module './client'`.

- [ ] **Step 3: Реализовать `src/shared/api/client.ts`**

```ts
import { ENV } from '@/shared/config'

export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

interface RequestOptions {
  signal?: AbortSignal
}

function buildUrl(path: string): string {
  return `${ENV.apiBaseUrl}${path.startsWith('/') ? path : `/${path}`}`
}

function extractErrorMessage(body: unknown): string | null {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message
    if (typeof message === 'string') return message
    if (Array.isArray(message) && message.every((m) => typeof m === 'string')) {
      return message.join('; ')
    }
  }
  if (body && typeof body === 'object' && 'error' in body) {
    const error = (body as { error: unknown }).error
    if (typeof error === 'string') return error
  }
  return null
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  const text = await response.text()
  const body: unknown = text.length > 0 ? safeParseJson(text) : null

  if (!response.ok) {
    const message =
      extractErrorMessage(body) ?? `Request failed with status ${response.status}`
    throw new ApiError(message, response.status, body)
  }
  return body as T
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const hasBody = body !== undefined
  const response = await fetch(buildUrl(path), {
    method,
    headers: {
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    },
    credentials: 'include',
    body: hasBody ? JSON.stringify(body) : undefined,
    signal: options.signal,
  })
  return handleResponse<T>(response)
}

export const apiGet = <T>(path: string, options?: RequestOptions): Promise<T> =>
  request<T>('GET', path, undefined, options)
export const apiPost = <T>(path: string, body: unknown, options?: RequestOptions): Promise<T> =>
  request<T>('POST', path, body, options)
export const apiPatch = <T>(path: string, body: unknown, options?: RequestOptions): Promise<T> =>
  request<T>('PATCH', path, body, options)
export const apiDelete = (path: string, options?: RequestOptions): Promise<void> =>
  request<void>('DELETE', path, undefined, options)
```

- [ ] **Step 4: `src/shared/api/index.ts`**

```ts
export { ApiError, apiGet, apiPost, apiPatch, apiDelete } from './client'
```

- [ ] **Step 5: Создать vitest config + setup (нужно для запуска)**

`frontend/vitest.config.ts`:
```ts
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    css: false,
  },
})
```

`frontend/vitest.setup.ts`:
```ts
import '@testing-library/jest-dom/vitest'

// Полифилл matchMedia для jsdom (используется theme-store).
if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })
}
```

- [ ] **Step 6: Запустить тест — должен пройти**

Run: `cd frontend && npx vitest run src/shared/api/client.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add frontend/src/shared/api frontend/vitest.config.ts frontend/vitest.setup.ts
git commit -m "feat(shared): add typed fetch api client with ApiError (TDD)"
```

---

## Task 4: Tailwind theme + shadcn/ui

**Files:**
- Create: `src/app/styles/index.css`, `components.json`, `src/shared/ui/*` (generated), `src/shared/ui/index.ts`

- [ ] **Step 1: `src/app/styles/index.css` (зелёная тема из auction)**

Скопировать полностью из `/Users/mak/Desktop/all_project/auction/frontend/src/index.css` (см. ниже), оставив `@import` блоки и оба `:root` / `.dark` набора токенов:

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@import "@fontsource-variable/geist";

@custom-variant dark (&:is(.dark *));

@theme inline {
    --font-heading: var(--font-sans);
    --font-sans: 'Geist Variable', sans-serif;
    --color-sidebar-ring: var(--sidebar-ring);
    --color-sidebar-border: var(--sidebar-border);
    --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
    --color-sidebar-accent: var(--sidebar-accent);
    --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
    --color-sidebar-primary: var(--sidebar-primary);
    --color-sidebar-foreground: var(--sidebar-foreground);
    --color-sidebar: var(--sidebar);
    --color-chart-5: var(--chart-5);
    --color-chart-4: var(--chart-4);
    --color-chart-3: var(--chart-3);
    --color-chart-2: var(--chart-2);
    --color-chart-1: var(--chart-1);
    --color-ring: var(--ring);
    --color-input: var(--input);
    --color-border: var(--border);
    --color-destructive: var(--destructive);
    --color-accent-foreground: var(--accent-foreground);
    --color-accent: var(--accent);
    --color-muted-foreground: var(--muted-foreground);
    --color-muted: var(--muted);
    --color-secondary-foreground: var(--secondary-foreground);
    --color-secondary: var(--secondary);
    --color-primary-foreground: var(--primary-foreground);
    --color-primary: var(--primary);
    --color-popover-foreground: var(--popover-foreground);
    --color-popover: var(--popover);
    --color-card-foreground: var(--card-foreground);
    --color-card: var(--card);
    --color-foreground: var(--foreground);
    --color-background: var(--background);
    --radius-sm: calc(var(--radius) * 0.6);
    --radius-md: calc(var(--radius) * 0.8);
    --radius-lg: var(--radius);
    --radius-xl: calc(var(--radius) * 1.4);
    --radius-2xl: calc(var(--radius) * 1.8);
    --radius-3xl: calc(var(--radius) * 2.2);
    --radius-4xl: calc(var(--radius) * 2.6);
}

:root {
    --background: oklch(0.995 0.005 145);
    --foreground: oklch(0.18 0.04 150);
    --card: oklch(1 0 0);
    --card-foreground: oklch(0.18 0.04 150);
    --popover: oklch(1 0 0);
    --popover-foreground: oklch(0.18 0.04 150);
    --primary: oklch(0.55 0.14 148);
    --primary-foreground: oklch(0.99 0.01 145);
    --secondary: oklch(0.95 0.04 145);
    --secondary-foreground: oklch(0.30 0.10 148);
    --muted: oklch(0.965 0.015 145);
    --muted-foreground: oklch(0.48 0.04 150);
    --accent: oklch(0.92 0.07 145);
    --accent-foreground: oklch(0.28 0.10 148);
    --destructive: oklch(0.577 0.245 27.325);
    --border: oklch(0.90 0.03 145);
    --input: oklch(0.92 0.025 145);
    --ring: oklch(0.55 0.14 148);
    --chart-1: oklch(0.55 0.14 148);
    --chart-2: oklch(0.70 0.13 150);
    --chart-3: oklch(0.80 0.10 145);
    --chart-4: oklch(0.65 0.12 90);
    --chart-5: oklch(0.40 0.10 150);
    --radius: 0.625rem;
    --sidebar: oklch(0.98 0.02 145);
    --sidebar-foreground: oklch(0.20 0.04 150);
    --sidebar-primary: oklch(0.55 0.14 148);
    --sidebar-primary-foreground: oklch(0.99 0.01 145);
    --sidebar-accent: oklch(0.93 0.05 145);
    --sidebar-accent-foreground: oklch(0.28 0.10 148);
    --sidebar-border: oklch(0.90 0.03 145);
    --sidebar-ring: oklch(0.55 0.14 148);
}

.dark {
    --background: oklch(0.16 0.02 150);
    --foreground: oklch(0.95 0.005 145);
    --card: oklch(0.20 0.025 150);
    --card-foreground: oklch(0.95 0.005 145);
    --popover: oklch(0.20 0.025 150);
    --popover-foreground: oklch(0.95 0.005 145);
    --primary: oklch(0.70 0.16 148);
    --primary-foreground: oklch(0.15 0.04 150);
    --secondary: oklch(0.25 0.03 148);
    --secondary-foreground: oklch(0.92 0.02 145);
    --muted: oklch(0.25 0.02 148);
    --muted-foreground: oklch(0.72 0.025 145);
    --accent: oklch(0.30 0.05 148);
    --accent-foreground: oklch(0.92 0.02 145);
    --destructive: oklch(0.70 0.20 22);
    --border: oklch(1 0 0 / 12%);
    --input: oklch(1 0 0 / 14%);
    --ring: oklch(0.70 0.16 148);
    --chart-1: oklch(0.70 0.16 148);
    --chart-2: oklch(0.80 0.14 150);
    --chart-3: oklch(0.60 0.13 145);
    --chart-4: oklch(0.75 0.13 90);
    --chart-5: oklch(0.50 0.12 150);
    --sidebar: oklch(0.20 0.025 150);
    --sidebar-foreground: oklch(0.95 0.005 145);
    --sidebar-primary: oklch(0.70 0.16 148);
    --sidebar-primary-foreground: oklch(0.15 0.04 150);
    --sidebar-accent: oklch(0.30 0.05 148);
    --sidebar-accent-foreground: oklch(0.92 0.02 145);
    --sidebar-border: oklch(1 0 0 / 12%);
    --sidebar-ring: oklch(0.70 0.16 148);
}

@layer base {
  * { @apply border-border outline-ring/50; }
  body { @apply bg-background text-foreground; }
  html { @apply font-sans; }
}
```

- [ ] **Step 2: `frontend/components.json` (shadcn → @/shared/ui)**

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "radix-nova",
  "rsc": false,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/app/styles/index.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "rtl": false,
  "aliases": {
    "components": "@/shared",
    "utils": "@/shared/lib/utils",
    "ui": "@/shared/ui",
    "lib": "@/shared/lib",
    "hooks": "@/shared/lib"
  },
  "registries": {}
}
```

- [ ] **Step 3: Сгенерировать shadcn-компоненты**

Run:
```bash
cd frontend
npx shadcn@latest add button card input label badge switch table skeleton dropdown-menu --yes --overwrite
```
Expected: создаются файлы в `src/shared/ui/` (`button.tsx`, `card.tsx`, `input.tsx`, `label.tsx`, `badge.tsx`, `switch.tsx`, `table.tsx`, `skeleton.tsx`, `dropdown-menu.tsx`). Если CLI перезапишет `utils.ts` — оставить наш вариант (идентичен).

> Если `npx shadcn add` недоступен для стиля `radix-nova`, скопировать `button.tsx`, `card.tsx`, `input.tsx`, `dropdown-menu.tsx` из `/Users/mak/Desktop/all_project/auction/frontend/src/components/ui/` в `src/shared/ui/`, а недостающие (`label`, `badge`, `switch`, `table`, `skeleton`) сгенерировать обычным `npx shadcn@latest add ...` (style neutral) — визуально совместимы.

- [ ] **Step 4: `src/shared/ui/index.ts` (barrel)**

```ts
export { Button, buttonVariants } from './button'
export {
  Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent,
} from './card'
export { Input } from './input'
export { Label } from './label'
export { Badge, badgeVariants } from './badge'
export { Switch } from './switch'
export {
  Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption,
} from './table'
export { Skeleton } from './skeleton'
export {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuCheckboxItem, DropdownMenuLabel, DropdownMenuSeparator,
} from './dropdown-menu'
```

> Проверить экспортируемые имена в сгенерированных файлах и привести barrel в точное соответствие (badge может экспортировать `Badge` без `badgeVariants` в новых версиях — тогда убрать).

- [ ] **Step 5: Sanity build CSS — запустить dev на 3 сек**

Run: `cd frontend && timeout 6 npm run dev || true`
Expected: Vite стартует без ошибок Tailwind/CSS-импортов.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app/styles frontend/components.json frontend/src/shared/ui
git commit -m "feat(shared/ui): add green theme tokens and shadcn components"
```

---

## Task 5: shared/i18n (RU/EN) + key-sync test

**Files:**
- Create: `src/shared/i18n/index.ts`, `src/shared/i18n/locales/ru.json`, `src/shared/i18n/locales/en.json`
- Test: `src/shared/i18n/locales.test.ts`

- [ ] **Step 1: `src/shared/i18n/locales/ru.json`**

```json
{
  "header": { "brand": "Control Like", "nav_home": "Главная", "nav_accounts": "Аккаунты", "nav_check": "Проверка", "nav_about": "О сервисе", "theme_light": "Светлая тема", "theme_dark": "Тёмная тема", "language": "Язык" },
  "common": { "loading": "Загрузка…", "retry": "Повторить", "cancel": "Отмена", "save": "Сохранить", "edit": "Изменить", "delete": "Удалить", "online": "онлайн", "error": "ошибка", "yes": "Да", "no": "Нет" },
  "home": {
    "title": "Control Like",
    "subtitle": "Проверяй, кто из списка инстаграм-аккаунтов поставил лайк под нужным постом. Управляй списком логинов, вставляй ссылку на пост — и получай результат.",
    "backend_title": "Backend",
    "backend_ok": "Соединение с {{service}} установлено",
    "backend_checking": "Проверяю соединение…",
    "backend_recheck": "Проверить снова",
    "accounts_title": "Аккаунты",
    "accounts_desc": "Список инстаграм-логинов, которые участвуют в проверке лайков.",
    "accounts_open": "Открыть список",
    "check_title": "Проверка лайков",
    "check_desc": "Вставь ссылку на пост и узнай, кто из аккаунтов поставил лайк.",
    "check_open": "Проверить пост"
  },
  "accounts": {
    "title": "Аккаунты",
    "subtitle": "Инстаграм-логины, которые будем проверять на лайк под постом.",
    "add_title": "Добавить аккаунт",
    "add_desc": "Укажи username (без @) и опционально имя.",
    "username": "Username",
    "full_name": "Имя",
    "username_placeholder": "john.doe",
    "full_name_placeholder": "John Doe",
    "add": "Добавить",
    "adding": "Добавляю…",
    "list": "Список",
    "empty": "Пока нет ни одного аккаунта. Добавь первый сверху.",
    "col_account": "Аккаунт",
    "col_status": "Статус",
    "col_actions": "Действия",
    "active": "Активен",
    "inactive": "Выключен",
    "delete_confirm": "Удалить @{{username}}?"
  },
  "check": {
    "title": "Проверка лайков",
    "subtitle": "Вставь ссылку на пост — проверим, кто из активных аккаунтов поставил лайк.",
    "post_title": "Пост",
    "post_desc": "Ссылка вида https://www.instagram.com/p/XXXX/ или /reel/XXXX/",
    "post_placeholder": "https://www.instagram.com/p/XXXX/",
    "submit": "Проверить",
    "submitting": "Проверяю…",
    "result_title": "Результат",
    "result_summary": "{{liked}} из {{checked}} лайкнули",
    "total_likes": "Всего лайков у поста: {{total}}.",
    "partial": "Instagram отдал {{fetched}} лайкнувших — при большом числе лайков часть пользователей может не попасть в выборку.",
    "no_active": "Нет активных аккаунтов для проверки. Добавь их на странице «Аккаунты».",
    "col_account": "Аккаунт",
    "col_liked": "Лайк"
  },
  "about": {
    "title": "О сервисе",
    "body": "Control Like — инструмент для проверки лайков под постами Instagram по списку отслеживаемых аккаунтов. Фронтенд на React + Feature-Sliced Design, бэкенд на NestJS."
  }
}
```

- [ ] **Step 2: `src/shared/i18n/locales/en.json` (те же ключи)**

```json
{
  "header": { "brand": "Control Like", "nav_home": "Home", "nav_accounts": "Accounts", "nav_check": "Check", "nav_about": "About", "theme_light": "Light theme", "theme_dark": "Dark theme", "language": "Language" },
  "common": { "loading": "Loading…", "retry": "Retry", "cancel": "Cancel", "save": "Save", "edit": "Edit", "delete": "Delete", "online": "online", "error": "error", "yes": "Yes", "no": "No" },
  "home": {
    "title": "Control Like",
    "subtitle": "Check which of your tracked Instagram accounts liked a given post. Manage the list of logins, paste a post link — and get the result.",
    "backend_title": "Backend",
    "backend_ok": "Connected to {{service}}",
    "backend_checking": "Checking connection…",
    "backend_recheck": "Check again",
    "accounts_title": "Accounts",
    "accounts_desc": "The list of Instagram logins used in the like check.",
    "accounts_open": "Open list",
    "check_title": "Like check",
    "check_desc": "Paste a post link and find out who liked it.",
    "check_open": "Check a post"
  },
  "accounts": {
    "title": "Accounts",
    "subtitle": "Instagram logins we will check for a like under a post.",
    "add_title": "Add account",
    "add_desc": "Enter a username (without @) and an optional name.",
    "username": "Username",
    "full_name": "Name",
    "username_placeholder": "john.doe",
    "full_name_placeholder": "John Doe",
    "add": "Add",
    "adding": "Adding…",
    "list": "List",
    "empty": "No accounts yet. Add the first one above.",
    "col_account": "Account",
    "col_status": "Status",
    "col_actions": "Actions",
    "active": "Active",
    "inactive": "Disabled",
    "delete_confirm": "Delete @{{username}}?"
  },
  "check": {
    "title": "Like check",
    "subtitle": "Paste a post link — we will check which active accounts liked it.",
    "post_title": "Post",
    "post_desc": "A link like https://www.instagram.com/p/XXXX/ or /reel/XXXX/",
    "post_placeholder": "https://www.instagram.com/p/XXXX/",
    "submit": "Check",
    "submitting": "Checking…",
    "result_title": "Result",
    "result_summary": "{{liked}} of {{checked}} liked",
    "total_likes": "Total likes on the post: {{total}}.",
    "partial": "Instagram returned {{fetched}} likers — with a high like count some users may not be included.",
    "no_active": "No active accounts to check. Add them on the Accounts page.",
    "col_account": "Account",
    "col_liked": "Liked"
  },
  "about": {
    "title": "About",
    "body": "Control Like is a tool for checking likes under Instagram posts across a list of tracked accounts. Frontend in React + Feature-Sliced Design, backend in NestJS."
  }
}
```

- [ ] **Step 3: `src/shared/i18n/index.ts`**

```ts
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import ru from './locales/ru.json'
import en from './locales/en.json'

export const SUPPORTED_LANGUAGES = ['ru', 'en'] as const
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      ru: { translation: ru },
      en: { translation: en },
    },
    fallbackLng: 'ru',
    supportedLngs: SUPPORTED_LANGUAGES,
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
    },
  })

export default i18n
```

- [ ] **Step 4: Падающий тест `src/shared/i18n/locales.test.ts`**

```ts
import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import en from './locales/en.json'

function flatKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object'
      ? flatKeys(value as Record<string, unknown>, path)
      : [path]
  })
}

describe('i18n locales', () => {
  it('should have identical key sets in ru and en', () => {
    const ruKeys = flatKeys(ru).sort()
    const enKeys = flatKeys(en).sort()
    expect(enKeys).toEqual(ruKeys)
  })
})
```

- [ ] **Step 5: Запустить тест — должен пройти (ключи синхронны)**

Run: `cd frontend && npx vitest run src/shared/i18n/locales.test.ts`
Expected: PASS. Если FAIL — выровнять набор ключей между файлами.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/shared/i18n
git commit -m "feat(shared/i18n): add RU/EN locales, i18next init, key-sync test"
```

---

## Task 6: entities/account

**Files:**
- Create: `src/entities/account/model/types.ts`, `api/accounts-api.ts`, `model/queries.ts`, `model/mutations.ts`, `ui/account-row.tsx`, `index.ts`

- [ ] **Step 1: `model/types.ts`**

```ts
export interface Account {
  id: number
  username: string
  fullName: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAccountPayload {
  username: string
  fullName?: string
  isActive?: boolean
}

export type UpdateAccountPayload = Partial<CreateAccountPayload>
```

- [ ] **Step 2: `api/accounts-api.ts`**

```ts
import { apiDelete, apiGet, apiPatch, apiPost } from '@/shared/api'
import type { Account, CreateAccountPayload, UpdateAccountPayload } from '../model/types'

export const accountsApi = {
  list: (signal?: AbortSignal): Promise<Account[]> =>
    apiGet<Account[]>('/accounts', { signal }),
  create: (payload: CreateAccountPayload): Promise<Account> =>
    apiPost<Account>('/accounts', payload),
  update: (id: number, payload: UpdateAccountPayload): Promise<Account> =>
    apiPatch<Account>(`/accounts/${id}`, payload),
  remove: (id: number): Promise<void> => apiDelete(`/accounts/${id}`),
}
```

- [ ] **Step 3: `model/queries.ts`**

```ts
import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import type { Account } from './types'

export const accountKeys = {
  all: ['accounts'] as const,
  list: () => [...accountKeys.all, 'list'] as const,
}

export function useAccounts() {
  return useQuery<Account[]>({
    queryKey: accountKeys.list(),
    queryFn: ({ signal }) => accountsApi.list(signal),
  })
}
```

- [ ] **Step 4: `model/mutations.ts` (FSD: мутации в entity, переиспользуются features)**

```ts
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import { accountKeys } from './queries'
import type { Account, CreateAccountPayload, UpdateAccountPayload } from './types'

export function useCreateAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, CreateAccountPayload>({
    mutationFn: (payload) => accountsApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useUpdateAccount() {
  const qc = useQueryClient()
  return useMutation<Account, Error, { id: number; payload: UpdateAccountPayload }>({
    mutationFn: ({ id, payload }) => accountsApi.update(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}

export function useDeleteAccount() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => accountsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: accountKeys.all }),
  })
}
```

- [ ] **Step 5: `ui/account-row.tsx` (презентационная ячейка имени)**

```tsx
import type { Account } from '../model/types'

export function AccountIdentity({ account }: { account: Account }) {
  return (
    <div className="flex flex-col">
      <span className="font-medium">@{account.username}</span>
      {account.fullName ? (
        <span className="text-sm text-muted-foreground">{account.fullName}</span>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 6: `index.ts` (публичный API entity)**

```ts
export type { Account, CreateAccountPayload, UpdateAccountPayload } from './model/types'
export { accountKeys, useAccounts } from './model/queries'
export { useCreateAccount, useUpdateAccount, useDeleteAccount } from './model/mutations'
export { AccountIdentity } from './ui/account-row'
```

- [ ] **Step 7: typecheck + commit**

Run: `cd frontend && npm run typecheck`
Expected: PASS (нет ошибок типов).

```bash
git add frontend/src/entities/account
git commit -m "feat(entities/account): types, api, queries, mutations, identity ui"
```

---

## Task 7: entities/health + entities/like-check

**Files:**
- Create: `src/entities/health/{api/health-api.ts,model/use-health.ts,ui/status-badge.tsx,index.ts}`
- Create: `src/entities/like-check/{api/likes-api.ts,model/types.ts,ui/like-result-row.tsx,index.ts}`

- [ ] **Step 1: `entities/health/api/health-api.ts`**

```ts
import { apiGet } from '@/shared/api'

export interface HealthResponse {
  status: string
  service: string
}

export const healthApi = {
  check: (signal?: AbortSignal): Promise<HealthResponse> =>
    apiGet<HealthResponse>('/health', { signal }),
}
```

- [ ] **Step 2: `entities/health/model/use-health.ts`**

```ts
import { useQuery } from '@tanstack/react-query'
import { healthApi, type HealthResponse } from '../api/health-api'

export const healthKeys = { status: ['health'] as const }

export function useHealth() {
  return useQuery<HealthResponse>({
    queryKey: healthKeys.status,
    queryFn: ({ signal }) => healthApi.check(signal),
    retry: 0,
  })
}
```

- [ ] **Step 3: `entities/health/ui/status-badge.tsx`**

```tsx
import { CheckCircle2, Loader2, XCircle } from 'lucide-react'
import { Badge } from '@/shared/ui'

type Status = 'pending' | 'ok' | 'error'

export function StatusBadge({ status, okLabel }: { status: Status; okLabel: string }) {
  return (
    <Badge variant={status === 'ok' ? 'secondary' : 'outline'} className="font-normal">
      {status === 'ok' ? (
        <CheckCircle2 className="text-emerald-500" />
      ) : status === 'error' ? (
        <XCircle className="text-destructive" />
      ) : (
        <Loader2 className="animate-spin" />
      )}
      {status === 'ok' ? okLabel : status}
    </Badge>
  )
}
```

- [ ] **Step 4: `entities/health/index.ts`**

```ts
export { useHealth, healthKeys } from './model/use-health'
export type { HealthResponse } from './api/health-api'
export { StatusBadge } from './ui/status-badge'
```

- [ ] **Step 5: `entities/like-check/model/types.ts`**

```ts
export interface LikeCheckResultItem {
  id: number
  username: string
  fullName: string | null
  liked: boolean
}

export interface LikeCheckResult {
  postUrl: string
  shortcode: string
  mediaId: string
  totalLikes: number
  likersFetched: number
  checked: number
  likedCount: number
  results: LikeCheckResultItem[]
}
```

- [ ] **Step 6: `entities/like-check/api/likes-api.ts`**

```ts
import { apiPost } from '@/shared/api'
import type { LikeCheckResult } from '../model/types'

export const likesApi = {
  check: (postUrl: string): Promise<LikeCheckResult> =>
    apiPost<LikeCheckResult>('/likes/check', { postUrl }),
}
```

- [ ] **Step 7: `entities/like-check/ui/like-result-row.tsx`**

```tsx
import { Check, X } from 'lucide-react'
import { Badge, TableCell, TableRow } from '@/shared/ui'
import { cn } from '@/shared/lib'
import type { LikeCheckResultItem } from '../model/types'

export function LikeResultRow({
  item,
  yesLabel,
  noLabel,
}: {
  item: LikeCheckResultItem
  yesLabel: string
  noLabel: string
}) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          <span className="font-medium">@{item.username}</span>
          {item.fullName ? (
            <span className="text-sm text-muted-foreground">{item.fullName}</span>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="text-right">
        <Badge
          variant={item.liked ? 'secondary' : 'outline'}
          className={cn(
            'font-normal',
            item.liked ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
          )}
        >
          {item.liked ? <Check /> : <X />}
          {item.liked ? yesLabel : noLabel}
        </Badge>
      </TableCell>
    </TableRow>
  )
}
```

- [ ] **Step 8: `entities/like-check/index.ts`**

```ts
export type { LikeCheckResult, LikeCheckResultItem } from './model/types'
export { likesApi } from './api/likes-api'
export { LikeResultRow } from './ui/like-result-row'
```

- [ ] **Step 9: typecheck + commit**

Run: `cd frontend && npm run typecheck`
Expected: PASS.

```bash
git add frontend/src/entities/health frontend/src/entities/like-check
git commit -m "feat(entities): add health and like-check entities"
```

---

## Task 8: features (theme-toggle, language-switcher)

**Files:**
- Create: `src/features/theme-toggle/{model/theme-store.ts,ui/theme-toggle.tsx,index.ts}`
- Create: `src/features/language-switcher/{ui/language-switcher.tsx,index.ts}`
- Test: `src/features/theme-toggle/model/theme-store.test.ts`

- [ ] **Step 1: `features/theme-toggle/model/theme-store.ts` (Zustand + persist)**

```ts
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark'

interface ThemeState {
  theme: Theme
  toggle: () => void
  setTheme: (theme: Theme) => void
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: 'light',
      toggle: () => {
        const next: Theme = get().theme === 'light' ? 'dark' : 'light'
        applyTheme(next)
        set({ theme: next })
      },
      setTheme: (theme) => {
        applyTheme(theme)
        set({ theme })
      },
    }),
    {
      name: 'control-like-theme',
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme)
      },
    },
  ),
)
```

- [ ] **Step 2: Падающий тест `theme-store.test.ts`**

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { useThemeStore } from './theme-store'

describe('theme store', () => {
  beforeEach(() => {
    useThemeStore.setState({ theme: 'light' })
    document.documentElement.classList.remove('dark')
  })

  it('should toggle theme and apply .dark class', () => {
    useThemeStore.getState().toggle()
    expect(useThemeStore.getState().theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    useThemeStore.getState().toggle()
    expect(useThemeStore.getState().theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
```

- [ ] **Step 3: Запустить — FAIL (модуля ещё не было до шага 1; здесь убеждаемся что тест зелёный)**

Run: `cd frontend && npx vitest run src/features/theme-toggle/model/theme-store.test.ts`
Expected: PASS.

- [ ] **Step 4: `features/theme-toggle/ui/theme-toggle.tsx`**

```tsx
import { Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import { useThemeStore } from '../model/theme-store'

export function ThemeToggle() {
  const { t } = useTranslation()
  const theme = useThemeStore((s) => s.theme)
  const toggle = useThemeStore((s) => s.toggle)

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={t(theme === 'light' ? 'header.theme_dark' : 'header.theme_light')}
    >
      {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </Button>
  )
}
```

- [ ] **Step 5: `features/theme-toggle/index.ts`**

```ts
export { ThemeToggle } from './ui/theme-toggle'
export { useThemeStore } from './model/theme-store'
```

- [ ] **Step 6: `features/language-switcher/ui/language-switcher.tsx`**

```tsx
import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from '@/shared/ui'

const LANGUAGES: { code: 'ru' | 'en'; label: string }[] = [
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
]

export function LanguageSwitcher() {
  const { i18n, t } = useTranslation()
  const current = i18n.resolvedLanguage ?? i18n.language

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('header.language')}>
          <Languages className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LANGUAGES.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onSelect={() => void i18n.changeLanguage(lang.code)}
            data-active={current.startsWith(lang.code) ? '' : undefined}
            className="data-[active]:font-semibold data-[active]:text-primary"
          >
            {lang.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
```

- [ ] **Step 7: `features/language-switcher/index.ts`**

```ts
export { LanguageSwitcher } from './ui/language-switcher'
```

- [ ] **Step 8: Commit**

```bash
git add frontend/src/features/theme-toggle frontend/src/features/language-switcher
git commit -m "feat(features): theme-toggle (zustand) and language-switcher"
```

---

## Task 9: features (add/edit/delete/toggle account, check-likes)

**Files:**
- Create: `src/features/add-account/{ui/add-account-form.tsx,index.ts}`
- Create: `src/features/edit-account/{ui/edit-account-row.tsx,index.ts}`
- Create: `src/features/delete-account/{ui/delete-account-button.tsx,index.ts}`
- Create: `src/features/toggle-account/{ui/toggle-account-switch.tsx,index.ts}`
- Create: `src/features/check-likes/{ui/check-likes-form.tsx,index.ts}`

- [ ] **Step 1: `features/add-account/ui/add-account-form.tsx`**

```tsx
import { useState, type FormEvent } from 'react'
import { Plus, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input, Label } from '@/shared/ui'
import { useCreateAccount } from '@/entities/account'

export function AddAccountForm() {
  const { t } = useTranslation()
  const create = useCreateAccount()
  const [username, setUsername] = useState('')
  const [fullName, setFullName] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (!name) return
    await create.mutateAsync(
      { username: name, fullName: fullName.trim() || undefined },
      {
        onSuccess: () => {
          setUsername('')
          setFullName('')
        },
      },
    )
  }

  return (
    <>
      <form className="flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={onSubmit}>
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="username">{t('accounts.username')}</Label>
          <Input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t('accounts.username_placeholder')}
          />
        </div>
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="fullName">{t('accounts.full_name')}</Label>
          <Input
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t('accounts.full_name_placeholder')}
          />
        </div>
        <Button type="submit" disabled={create.isPending || !username.trim()}>
          <Plus />
          {create.isPending ? t('accounts.adding') : t('accounts.add')}
        </Button>
      </form>

      {create.isError ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {create.error.message}
        </div>
      ) : null}
    </>
  )
}
```

- [ ] **Step 2: `features/add-account/index.ts`**

```ts
export { AddAccountForm } from './ui/add-account-form'
```

- [ ] **Step 3: `features/edit-account/ui/edit-account-row.tsx`**

```tsx
import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function EditAccountRow({
  account,
  onDone,
}: {
  account: Account
  onDone: () => void
}) {
  const { t } = useTranslation()
  const update = useUpdateAccount()
  const [username, setUsername] = useState(account.username)
  const [fullName, setFullName] = useState(account.fullName ?? '')

  async function save() {
    await update.mutateAsync(
      { id: account.id, payload: { username: username.trim(), fullName: fullName.trim() || undefined } },
      { onSuccess: onDone },
    )
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input value={username} onChange={(e) => setUsername(e.target.value)} className="sm:max-w-48" />
      <Input value={fullName} onChange={(e) => setFullName(e.target.value)} className="sm:max-w-48" />
      <div className="flex gap-2 sm:ml-auto">
        <Button size="sm" onClick={save} disabled={update.isPending || !username.trim()}>
          <Check />
          {t('common.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          <X />
          {t('common.cancel')}
        </Button>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: `features/edit-account/index.ts`**

```ts
export { EditAccountRow } from './ui/edit-account-row'
```

- [ ] **Step 5: `features/delete-account/ui/delete-account-button.tsx`**

```tsx
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui'
import { useDeleteAccount, type Account } from '@/entities/account'

export function DeleteAccountButton({ account }: { account: Account }) {
  const { t } = useTranslation()
  const remove = useDeleteAccount()

  function onClick() {
    if (!window.confirm(t('accounts.delete_confirm', { username: account.username }))) return
    void remove.mutate(account.id)
  }

  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className="text-destructive hover:text-destructive"
      aria-label={t('common.delete')}
      disabled={remove.isPending}
      onClick={onClick}
    >
      <Trash2 />
    </Button>
  )
}
```

- [ ] **Step 6: `features/delete-account/index.ts`**

```ts
export { DeleteAccountButton } from './ui/delete-account-button'
```

- [ ] **Step 7: `features/toggle-account/ui/toggle-account-switch.tsx`**

```tsx
import { Switch } from '@/shared/ui'
import { useUpdateAccount, type Account } from '@/entities/account'

export function ToggleAccountSwitch({ account }: { account: Account }) {
  const update = useUpdateAccount()
  return (
    <Switch
      checked={account.isActive}
      disabled={update.isPending}
      onCheckedChange={(checked) =>
        update.mutate({ id: account.id, payload: { isActive: checked } })
      }
    />
  )
}
```

- [ ] **Step 8: `features/toggle-account/index.ts`**

```ts
export { ToggleAccountSwitch } from './ui/toggle-account-switch'
```

- [ ] **Step 9: `features/check-likes/ui/check-likes-form.tsx`**

```tsx
import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Loader2, Search, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button, Input } from '@/shared/ui'
import { likesApi, type LikeCheckResult } from '@/entities/like-check'

export function CheckLikesForm({
  onResult,
}: {
  onResult: (result: LikeCheckResult | null) => void
}) {
  const { t } = useTranslation()
  const [postUrl, setPostUrl] = useState('')
  const check = useMutation<LikeCheckResult, Error, string>({
    mutationFn: (url) => likesApi.check(url),
    onSuccess: (result) => onResult(result),
    onError: () => onResult(null),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const url = postUrl.trim()
    if (!url) return
    check.mutate(url)
  }

  return (
    <>
      <form className="flex flex-col gap-3 sm:flex-row" onSubmit={onSubmit}>
        <Input
          value={postUrl}
          onChange={(e) => setPostUrl(e.target.value)}
          className="flex-1"
          placeholder={t('check.post_placeholder')}
        />
        <Button type="submit" disabled={check.isPending || !postUrl.trim()}>
          {check.isPending ? <Loader2 className="animate-spin" /> : <Search />}
          {check.isPending ? t('check.submitting') : t('check.submit')}
        </Button>
      </form>

      {check.isError ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <TriangleAlert className="size-4" />
          {check.error.message}
        </div>
      ) : null}
    </>
  )
}
```

- [ ] **Step 10: `features/check-likes/index.ts`**

```ts
export { CheckLikesForm } from './ui/check-likes-form'
```

- [ ] **Step 11: typecheck + commit**

Run: `cd frontend && npm run typecheck`
Expected: PASS.

```bash
git add frontend/src/features/add-account frontend/src/features/edit-account \
        frontend/src/features/delete-account frontend/src/features/toggle-account \
        frontend/src/features/check-likes
git commit -m "feat(features): account CRUD forms and check-likes form"
```

---

## Task 10: widgets

**Files:**
- Create: `src/widgets/site-header/{ui/site-header.tsx,index.ts}`
- Create: `src/widgets/accounts-table/{ui/accounts-table.tsx,index.ts}`
- Create: `src/widgets/likes-result/{ui/likes-result.tsx,index.ts}`

- [ ] **Step 1: `widgets/site-header/ui/site-header.tsx`**

```tsx
import { Heart } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib'
import { ThemeToggle } from '@/features/theme-toggle'
import { LanguageSwitcher } from '@/features/language-switcher'

export function SiteHeader() {
  const { t } = useTranslation()
  const nav = [
    { to: '/', label: t('header.nav_home'), end: true },
    { to: '/accounts', label: t('header.nav_accounts'), end: false },
    { to: '/check', label: t('header.nav_check'), end: false },
    { to: '/about', label: t('header.nav_about'), end: false },
  ]

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <NavLink to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm">
            <Heart className="h-5 w-5" strokeWidth={2.25} />
          </span>
          <span className="text-lg font-semibold tracking-tight">
            {t('header.brand')}
            <span className="text-primary">.</span>
          </span>
        </NavLink>

        <nav className="flex items-center gap-1">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <LanguageSwitcher />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  )
}
```

- [ ] **Step 2: `widgets/site-header/index.ts`**

```ts
export { SiteHeader } from './ui/site-header'
```

- [ ] **Step 3: `widgets/accounts-table/ui/accounts-table.tsx`**

```tsx
import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Badge, Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/shared/ui'
import { AccountIdentity, useAccounts, type Account } from '@/entities/account'
import { EditAccountRow } from '@/features/edit-account'
import { DeleteAccountButton } from '@/features/delete-account'
import { ToggleAccountSwitch } from '@/features/toggle-account'

export function AccountsTable() {
  const { t } = useTranslation()
  const { data: accounts, isLoading } = useAccounts()
  const [editingId, setEditingId] = useState<number | null>(null)

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-10 w-full" />
        ))}
      </div>
    )
  }

  if (!accounts || accounts.length === 0) {
    return <p className="py-8 text-center text-muted-foreground">{t('accounts.empty')}</p>
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('accounts.col_account')}</TableHead>
          <TableHead className="w-32">{t('accounts.col_status')}</TableHead>
          <TableHead className="w-40 text-right">{t('accounts.col_actions')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {accounts.map((account: Account) =>
          editingId === account.id ? (
            <TableRow key={account.id}>
              <TableCell colSpan={3}>
                <EditAccountRow account={account} onDone={() => setEditingId(null)} />
              </TableCell>
            </TableRow>
          ) : (
            <TableRow key={account.id}>
              <TableCell>
                <AccountIdentity account={account} />
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <ToggleAccountSwitch account={account} />
                  <Badge variant={account.isActive ? 'secondary' : 'outline'} className="font-normal">
                    {account.isActive ? t('accounts.active') : t('accounts.inactive')}
                  </Badge>
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('common.edit')}
                    onClick={() => setEditingId(account.id)}
                  >
                    <Pencil />
                  </Button>
                  <DeleteAccountButton account={account} />
                </div>
              </TableCell>
            </TableRow>
          ),
        )}
      </TableBody>
    </Table>
  )
}
```

- [ ] **Step 4: `widgets/accounts-table/index.ts`**

```ts
export { AccountsTable } from './ui/accounts-table'
```

- [ ] **Step 5: `widgets/likes-result/ui/likes-result.tsx`**

```tsx
import { useTranslation } from 'react-i18next'
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Table, TableBody, TableHead, TableHeader, TableRow,
} from '@/shared/ui'
import { LikeResultRow, type LikeCheckResult } from '@/entities/like-check'

export function LikesResult({ result }: { result: LikeCheckResult }) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {t('check.result_title')}
          <Badge variant="secondary" className="font-normal">
            {t('check.result_summary', { liked: result.likedCount, checked: result.checked })}
          </Badge>
        </CardTitle>
        <CardDescription>
          {t('check.total_likes', { total: result.totalLikes })}{' '}
          {result.likersFetched < result.totalLikes
            ? t('check.partial', { fetched: result.likersFetched })
            : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {result.checked === 0 ? (
          <p className="py-6 text-center text-muted-foreground">{t('check.no_active')}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('check.col_account')}</TableHead>
                <TableHead className="w-32 text-right">{t('check.col_liked')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.results.map((item) => (
                <LikeResultRow
                  key={item.id}
                  item={item}
                  yesLabel={t('common.yes')}
                  noLabel={t('common.no')}
                />
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
```

- [ ] **Step 6: `widgets/likes-result/index.ts`**

```ts
export { LikesResult } from './ui/likes-result'
```

- [ ] **Step 7: typecheck + commit**

Run: `cd frontend && npm run typecheck`
Expected: PASS.

```bash
git add frontend/src/widgets
git commit -m "feat(widgets): site-header, accounts-table, likes-result"
```

---

## Task 11: pages

**Files:**
- Create: `src/pages/home/{ui/home-page.tsx,index.ts}`
- Create: `src/pages/accounts/{ui/accounts-page.tsx,index.ts}`
- Create: `src/pages/check/{ui/check-page.tsx,index.ts}`
- Create: `src/pages/about/{ui/about-page.tsx,index.ts}`

- [ ] **Step 1: `pages/home/ui/home-page.tsx`**

```tsx
import { Link } from 'react-router-dom'
import { Heart, RefreshCw, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { StatusBadge, useHealth } from '@/entities/health'

export function HomePage() {
  const { t } = useTranslation()
  const health = useHealth()
  const status = health.isSuccess ? 'ok' : health.isError ? 'error' : 'pending'

  return (
    <section className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t('home.title')}</h1>
        <p className="max-w-2xl text-muted-foreground">{t('home.subtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              {t('home.backend_title')}
              <StatusBadge status={status} okLabel={t('common.online')} />
            </CardTitle>
            <CardDescription>
              {status === 'ok'
                ? t('home.backend_ok', { service: health.data?.service ?? '' })
                : status === 'error'
                  ? health.error?.message
                  : t('home.backend_checking')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={() => void health.refetch()}>
              <RefreshCw />
              {t('home.backend_recheck')}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              {t('home.accounts_title')}
            </CardTitle>
            <CardDescription>{t('home.accounts_desc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/accounts">{t('home.accounts_open')}</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Heart className="size-4 text-muted-foreground" />
              {t('home.check_title')}
            </CardTitle>
            <CardDescription>{t('home.check_desc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild size="sm">
              <Link to="/check">{t('home.check_open')}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
```

- [ ] **Step 2: `pages/home/index.ts`**

```ts
export { HomePage } from './ui/home-page'
```

- [ ] **Step 3: `pages/accounts/ui/accounts-page.tsx`**

```tsx
import { useTranslation } from 'react-i18next'
import {
  Badge, Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { useAccounts } from '@/entities/account'
import { AddAccountForm } from '@/features/add-account'
import { AccountsTable } from '@/widgets/accounts-table'

export function AccountsPage() {
  const { t } = useTranslation()
  const { data: accounts } = useAccounts()

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('accounts.title')}</h1>
        <p className="text-muted-foreground">{t('accounts.subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('accounts.add_title')}</CardTitle>
          <CardDescription>{t('accounts.add_desc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <AddAccountForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {t('accounts.list')}
            <Badge variant="secondary" className="font-normal">
              {accounts?.length ?? 0}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AccountsTable />
        </CardContent>
      </Card>
    </section>
  )
}
```

- [ ] **Step 4: `pages/accounts/index.ts`**

```ts
export { AccountsPage } from './ui/accounts-page'
```

- [ ] **Step 5: `pages/check/ui/check-page.tsx`**

```tsx
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/shared/ui'
import { CheckLikesForm } from '@/features/check-likes'
import { LikesResult } from '@/widgets/likes-result'
import type { LikeCheckResult } from '@/entities/like-check'

export function CheckPage() {
  const { t } = useTranslation()
  const [result, setResult] = useState<LikeCheckResult | null>(null)

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('check.title')}</h1>
        <p className="text-muted-foreground">{t('check.subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('check.post_title')}</CardTitle>
          <CardDescription>{t('check.post_desc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <CheckLikesForm onResult={setResult} />
        </CardContent>
      </Card>

      {result ? <LikesResult result={result} /> : null}
    </section>
  )
}
```

- [ ] **Step 6: `pages/check/index.ts`**

```ts
export { CheckPage } from './ui/check-page'
```

- [ ] **Step 7: `pages/about/ui/about-page.tsx`**

```tsx
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui'

export function AboutPage() {
  const { t } = useTranslation()
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('about.title')}</h1>
      <Card>
        <CardContent className="pt-6">
          <p className="max-w-2xl text-muted-foreground">{t('about.body')}</p>
        </CardContent>
      </Card>
    </section>
  )
}
```

- [ ] **Step 8: `pages/about/index.ts`**

```ts
export { AboutPage } from './ui/about-page'
```

- [ ] **Step 9: typecheck + commit**

Run: `cd frontend && npm run typecheck`
Expected: PASS.

```bash
git add frontend/src/pages
git commit -m "feat(pages): home, accounts, check, about"
```

---

## Task 12: app layer + entry

**Files:**
- Create: `src/app/providers/query-provider.tsx`, `src/app/providers/router-provider.tsx`, `src/app/index.tsx`, `src/main.tsx`

- [ ] **Step 1: `src/app/providers/query-provider.tsx`**

```tsx
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/shared/config'

export function QueryProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
```

- [ ] **Step 2: `src/app/providers/router-provider.tsx`**

```tsx
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SiteHeader } from '@/widgets/site-header'
import { HomePage } from '@/pages/home'
import { AccountsPage } from '@/pages/accounts'
import { CheckPage } from '@/pages/check'
import { AboutPage } from '@/pages/about'

export function RouterProvider() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-background text-foreground">
        <SiteHeader />
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/check" element={<CheckPage />} />
            <Route path="/about" element={<AboutPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
```

- [ ] **Step 3: `src/app/index.tsx`**

```tsx
import { QueryProvider } from './providers/query-provider'
import { RouterProvider } from './providers/router-provider'

export function App() {
  return (
    <QueryProvider>
      <RouterProvider />
    </QueryProvider>
  )
}
```

- [ ] **Step 4: `src/main.tsx`**

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './app/styles/index.css'
import '@/shared/i18n'
import { App } from './app'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element #root not found in index.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

- [ ] **Step 5: Запустить dev и проверить вручную**

Run: `cd frontend && npm run dev`
Expected: открывается на `http://localhost:5173`, рендерится header + Home, переключение темы и языка работает, навигация по /accounts /check /about без ошибок в консоли. (Бэкенд для health/accounts должен быть запущен; без него — корректные error/empty состояния.)

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app frontend/src/main.tsx
git commit -m "feat(app): providers, router, entry point"
```

---

## Task 13: page-level tests (RTL)

**Files:**
- Create: `src/pages/accounts/ui/accounts-page.test.tsx`
- Create: `src/pages/check/ui/check-page.test.tsx`
- Create test helper: `src/shared/lib/test-utils.tsx`

- [ ] **Step 1: `src/shared/lib/test-utils.tsx` (рендер с провайдерами)**

```tsx
import type { ReactElement, ReactNode } from 'react'
import { render, type RenderOptions } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import '@/shared/i18n'

export function renderWithProviders(ui: ReactElement, options?: RenderOptions) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }
  return render(ui, { wrapper: Wrapper, ...options })
}
```

> Не реэкспортировать из `shared/lib/index.ts` (чтобы тест-утилиты не попали в прод-бандл) — импортировать напрямую из `@/shared/lib/test-utils`.

- [ ] **Step 2: `accounts-page.test.tsx` (падающий — empty state + добавление)**

```tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { AccountsPage } from './accounts-page'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('AccountsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show empty state when no accounts', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse([])))
    renderWithProviders(<AccountsPage />)
    expect(await screen.findByText(/пока нет ни одного аккаунта|no accounts yet/i)).toBeInTheDocument()
  })

  it('should create an account and clear the form', async () => {
    const created = {
      id: 1, username: 'john', fullName: null, isActive: true,
      createdAt: '', updatedAt: '',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]))        // initial list
      .mockResolvedValueOnce(jsonResponse(created))   // POST create
      .mockResolvedValue(jsonResponse([created]))     // refetch list
    vi.stubGlobal('fetch', fetchMock)

    renderWithProviders(<AccountsPage />)
    const user = userEvent.setup()

    const usernameInput = await screen.findByLabelText(/username/i)
    await user.type(usernameInput, 'john')
    await user.click(screen.getByRole('button', { name: /добавить|add/i }))

    await waitFor(() => expect(screen.getByText('@john')).toBeInTheDocument())
    expect((usernameInput as HTMLInputElement).value).toBe('')
  })
})
```

- [ ] **Step 3: `check-page.test.tsx` (рендер результата)**

```tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { CheckPage } from './check-page'

describe('CheckPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should show result table after a successful check', async () => {
    const result = {
      postUrl: 'https://www.instagram.com/p/AAA/', shortcode: 'AAA', mediaId: '1',
      totalLikes: 10, likersFetched: 10, checked: 1, likedCount: 1,
      results: [{ id: 1, username: 'john', fullName: null, liked: true }],
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify(result), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    renderWithProviders(<CheckPage />)
    const user = userEvent.setup()

    await user.type(
      screen.getByPlaceholderText(/instagram\.com\/p/i),
      'https://www.instagram.com/p/AAA/',
    )
    await user.click(screen.getByRole('button', { name: /проверить|check/i }))

    await waitFor(() => expect(screen.getByText('@john')).toBeInTheDocument())
  })
})
```

- [ ] **Step 4: Запустить все тесты**

Run: `cd frontend && npm run test`
Expected: PASS — client, locales, theme-store, accounts-page, check-page.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/shared/lib/test-utils.tsx frontend/src/pages/accounts/ui/accounts-page.test.tsx \
        frontend/src/pages/check/ui/check-page.test.tsx
git commit -m "test: page-level RTL tests for accounts and check"
```

---

## Task 14: playwright config + gates + docs

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/e2e/smoke.spec.ts`
- Modify: `STRUCTURE.md`, `CLAUDE.md`, `MEMORY.md`

- [ ] **Step 1: `frontend/playwright.config.ts` (минимальный, e2e — отдельная сессия)**

```ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5173', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
  },
})
```

- [ ] **Step 2: `frontend/e2e/smoke.spec.ts`**

```ts
import { test, expect } from '@playwright/test'

test('home renders header and brand', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Control Like' })).toBeVisible()
})
```

- [ ] **Step 3: Прогнать все гейты**

Run:
```bash
cd frontend
npm run lint
npm run build
npm run test
```
Expected: все три зелёные. Если lint ругается на неиспользуемые импорты/типы — починить. Build (`tsc -b && vite build`) проходит без ошибок типов.

- [ ] **Step 4: Обновить `STRUCTURE.md`**

Заменить блок `frontend/` (раздел «Дерево проекта») на FSD-структуру React (см. секцию File Structure этого плана) и в таблице «Компоненты верхнего уровня» заменить «SPA на Vue 3 + Pinia» на «SPA на React 19 + FSD (TanStack Query + Zustand), i18n RU/EN». Поставить актуальную дату обновления.

- [ ] **Step 5: Обновить `CLAUDE.md` (раздел Tech Stack)**

В таблице Tech Stack строку Frontend заменить на:
`Frontend | React 19 + TypeScript (Vite) + Feature-Sliced Design + TanStack Query + Zustand + Tailwind v4 + shadcn/ui + i18next (RU/EN)`
Строку Unit Tests: `Vitest + React Testing Library (frontend) + Jest (backend)`.
Обновить команды в разделе Development Commands при необходимости (`npm run dev/build/test/lint` остаются валидны).

- [ ] **Step 6: Обновить `MEMORY.md`**

Добавить запись о переписывании фронта Vue → React + FSD: дата 2026-06-04, стек, ключевые решения (мутации в entity ради FSD-границ, i18n RU/EN дефолт ru, зелёная тема из auction), ссылка на spec и plan.

- [ ] **Step 7: Финальный commit**

```bash
git add frontend/playwright.config.ts frontend/e2e/smoke.spec.ts \
        STRUCTURE.md CLAUDE.md MEMORY.md
git commit -m "chore: playwright smoke, update STRUCTURE/CLAUDE/MEMORY for React rewrite"
```

---

## Self-Review (выполнено при написании плана)

**Spec coverage:**
- Стек → Task 0. FSD-слои → Tasks 2–12. Зелёная тема → Task 4. i18n RU/EN → Tasks 5, 8, и ключи `t()` во всех UI. TanStack Query (queries в entity, мутации в entity для FSD-границ) → Tasks 6,7,9. Zustand тема → Task 8. API-клиент `credentials:'include'` → Task 3. ENV/proxy → Tasks 1,2. Функциональность Home/Accounts/Check/About 1:1 → Tasks 7,10,11. Тесты Vitest + RTL → Tasks 3,5,8,13. Playwright сохранён → Task 14. Обновление доков → Task 14.
- Состояния loading/error/empty/success: Home (StatusBadge + error message), Accounts (Skeleton/empty/error в формах), Check (loading/error/no_active) — покрыты.

**Placeholder scan:** код приведён полностью в каждом шаге, плейсхолдеров нет.

**Type consistency:** `Account`, `LikeCheckResult`, `accountKeys`, хуки `useCreateAccount/useUpdateAccount/useDeleteAccount`, `useAccounts`, `useHealth`, `likesApi.check`, `useThemeStore` — имена согласованы между задачами 3–13. Мутация update принимает `{ id, payload }` единообразно (features edit/toggle).

**FSD compliance:** импорт строго вниз — features→entities→shared, widgets→features/entities/shared, pages→widgets/features/entities/shared, app→всё ниже. Мутации перенесены в entity, чтобы исключить импорт feature→feature (toggle переиспользует update из entity). ✓

**Известная зона риска (проверить при исполнении):** точные имена экспортов сгенерированных shadcn-компонентов (Task 4 Step 4) и сигнатура `Switch` (`checked`/`onCheckedChange`) — привести barrel и использование в соответствие реально сгенерированному коду.
```
