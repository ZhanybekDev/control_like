import '@testing-library/jest-dom/vitest'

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
