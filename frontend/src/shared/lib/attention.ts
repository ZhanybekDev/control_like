import { useSyncExternalStore } from 'react'

/**
 * Сколько без мыши, клавиш, прокрутки и касаний человек ещё считается
 * читающим. Дольше — отошёл от экрана, даже если окно открыто и в фокусе.
 */
export const IDLE_AFTER_MS = 15_000

// Только то, что делает сам человек. `scroll` сюда не входит: ленту
// прокручивает и само приложение, когда приходит сообщение, — и простой
// превращался бы в чтение. Ручная прокрутка видна по колесу, касанию,
// клавишам и нажатию на полосу прокрутки.
const ACTIVITY_EVENTS = [
  'pointermove',
  'pointerdown',
  'keydown',
  'wheel',
  'touchstart',
  'touchmove',
] as const

const listeners = new Set<() => void>()
let attentive = false
let lastActivity = 0
let idleTimer: ReturnType<typeof setTimeout> | null = null
let started = false

function compute(): boolean {
  return (
    document.visibilityState === 'visible' &&
    document.hasFocus() &&
    Date.now() - lastActivity < IDLE_AFTER_MS
  )
}

function refresh(): void {
  const next = compute()
  if (next !== attentive) {
    attentive = next
    listeners.forEach((listener) => listener())
  }
  if (idleTimer !== null) clearTimeout(idleTimer)
  idleTimer = null
  // Таймер один на весь срок, а не перезапуск на каждое движение мыши:
  // сработав, он пересчитает и, если активность была, поставит себя заново.
  if (attentive) {
    idleTimer = setTimeout(refresh, Math.max(0, lastActivity + IDLE_AFTER_MS - Date.now()))
  }
}

function onActivity(): void {
  lastActivity = Date.now()
  if (!attentive) refresh()
}

// Вернуться в окно — тоже действие человека: переключился и смотрит.
function onReturn(): void {
  if (document.visibilityState === 'visible' && document.hasFocus()) {
    lastActivity = Date.now()
  }
  refresh()
}

function start(): void {
  if (started) return
  started = true
  for (const type of ACTIVITY_EVENTS) {
    // capture: чтобы остановленное внутри страницы событие всё равно дошло.
    window.addEventListener(type, onActivity, { capture: true, passive: true })
  }
  window.addEventListener('focus', onReturn)
  window.addEventListener('blur', refresh)
  document.addEventListener('visibilitychange', onReturn)
  // Страницу только что открыли — значит, человек здесь.
  if (document.hasFocus()) lastActivity = Date.now()
  refresh()
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Человек смотрит в окно: вкладка видна, окно в фокусе и за последние
 * 15 секунд было движение. Только тогда пришедшее считается прочитанным и
 * уведомлять о треде незачем.
 */
export function useAttention(): boolean {
  return useSyncExternalStore(subscribe, () => attentive, () => false)
}

/** То же вне React — для обработчиков сокета. */
export function isAttentive(): boolean {
  start()
  return attentive
}
