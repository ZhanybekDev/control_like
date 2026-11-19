export interface RetryableImport<T> {
  /** Одно и то же обещание при каждом вызове, пока не вызван `reset()` после провала. */
  load: () => Promise<T>
  /** После провала — следующий `load()` грузит заново. Удачную загрузку не трогает. */
  reset: () => void
}

/**
 * Ленивая загрузка модуля с одним общим обещанием на всех, кто его ждёт:
 * `use()` требует одно и то же обещание от рендера к рендеру.
 *
 * Провал остаётся провалом, пока его не сбросят явно (`reset()` по кнопке
 * «Повторить»): если бы обещание сбрасывалось само, React на каждом повторном
 * рендере запускал бы новую загрузку, и упавший чанк грузился бы по кругу.
 * Без `reset()` же один обрыв сети делал бы модуль недоступным до
 * перезагрузки страницы.
 */
export function retryableImport<T>(importer: () => Promise<T>): RetryableImport<T> {
  let pending: Promise<T> | null = null
  let failed = false
  return {
    load: () => {
      pending ??= importer().catch((error: unknown) => {
        failed = true
        throw error
      })
      return pending
    },
    reset: () => {
      if (!failed) return
      pending = null
      failed = false
    },
  }
}
