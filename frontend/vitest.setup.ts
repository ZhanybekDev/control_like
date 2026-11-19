import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
// Переводы поднимаются один раз на весь прогон: компоненты рендерятся в тестах
// напрямую, без точки входа приложения, а `t()` без инициализации отдаёт ключи.
// Язык — русский по умолчанию: ожидания тестов написаны на нём.
import '@/shared/i18n'

// Полифилл matchMedia для jsdom (используется theme-store).
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}

// jsdom не реализует scrollIntoView. Прокрутка активного пункта к видимой части
// списка — поведение браузера, а не логика компонента, поэтому заглушка живёт
// здесь, а не в исходниках.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}

// jsdom не реализует ResizeObserver, а Radix меряет им элементы (Switch и
// прочие компоненты с «большим пальцем»). Измерения — поведение браузера, не
// логика приложения, поэтому заглушка живёт здесь, рядом с остальными.
if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

// jsdom не реализует адреса для Blob. Тесты подменяют их через `vi.spyOn`, а
// шпиону нужно, на чём стоять: здесь только сама пара функций, без поведения.
if (!('createObjectURL' in URL)) {
  Object.assign(URL, {
    createObjectURL: (): string => {
      throw new Error('URL.createObjectURL is not stubbed in this test')
    },
    revokeObjectURL: (): void => {},
  })
}

// `findBy*` и `waitFor` ждут по умолчанию 1 с. Этого мало для первого теста в
// файле под общей нагрузкой: холодный воркер делит процессор с остальными, а
// ленивые чанки (редактор КПД, плеер) Vite преобразует в момент импорта. На
// загруженной машине первый рендер такого теста занимает 1–9 с, и тест падал
// «Unable to find…», хотя по отдельности зелёный. Срок ожидания — тот же запас
// на планировщик, что и `testTimeout` в vitest.config.ts, и меньше него: тест,
// который не дождался, падает с понятной ошибкой запроса, а не общим таймаутом.
configure({ asyncUtilTimeout: 10_000 })
