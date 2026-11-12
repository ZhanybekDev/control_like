/** Встреча Zoom из ссылки-приглашения. */
export interface ZoomLink {
  meetingId: string;
  password: string | null;
}

const JOIN_PATH = /^\/[jw]\/(\d{9,12})\/?$/;

/**
 * Достаёт ID встречи и пароль из ссылки `https://{поддомен.}zoom.us/j/<ID>`.
 * Личная комната (`/my/...`), чужой домен и всё прочее — `null`: из такой
 * ссылки встречу с регистрацией не сделать.
 */
export function parseZoomLink(raw: string): ZoomLink | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:') return null;
  if (host !== 'zoom.us' && !host.endsWith('.zoom.us')) return null;
  const match = JOIN_PATH.exec(url.pathname);
  if (match === null) return null;
  return { meetingId: match[1], password: url.searchParams.get('pwd') };
}
