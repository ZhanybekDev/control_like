export const MINIAPP_HOME = '/'

/** Сегодняшний день в адресе КПД: какой он — решает сервер, а не часы телефона. */
export const KPD_TODAY = 'today'

// Экраны, которые открываются по ссылке из бота (`?to=`). Зеркало
// `MINIAPP_PATH` в backend/src/miniapp/miniapp.config.ts.
const START_PATH =
  /^\/(?:kpd(?:\/(?:today|\d{4}-\d{2}-\d{2}))?|tasks(?:\/\d+)?|chats(?:\/[^/?#]+)?)?$/

/** Первый экран: из `?to=` кнопки бота, иначе — главный. */
export function startPath(search: string): string {
  const to = new URLSearchParams(search).get('to')
  return to !== null && START_PATH.test(to) ? to : MINIAPP_HOME
}

/** Экран на уровень выше: из задачи — к списку, из списка — на главный. */
export function parentPath(pathname: string): string {
  const up = pathname.replace(/\/[^/]+\/?$/, '')
  return up === '' ? MINIAPP_HOME : up
}
