import '@testing-library/jest-dom/vitest'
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
