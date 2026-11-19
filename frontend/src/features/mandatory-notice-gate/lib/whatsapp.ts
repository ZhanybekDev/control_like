/** Ссылка вида `https://wa.me/996551356350` или `…api.whatsapp.com/send?phone=…`. */
const WA_ME = /^https:\/\/wa\.me\/(\d{7,15})\/?(?:\?.*)?$/i
const WA_API = /^https:\/\/(?:api\.)?whatsapp\.com\/send\/?\?(?:.*&)?phone=(\d{7,15})(?:&.*)?$/i

/** Номер из ссылки на чат WhatsApp (только цифры); не ссылка на чат — `null`. */
export function whatsappNumber(url: string): string | null {
  const match = WA_ME.exec(url) ?? WA_API.exec(url)
  return match === null ? null : match[1]
}

/** Кусок текста: обычный текст, упоминание номера или подпись ссылки. */
export type TextPart =
  | { kind: 'text'; text: string }
  | { kind: 'phone'; text: string }
  | { kind: 'label'; text: string }

/** Ссылка на WhatsApp вообще — чат, группа, канал: рядом со ссылкой значок. */
export function isWhatsappUrl(url: string): boolean {
  return /^https:\/\/([a-z]+\.)?(whatsapp\.com|wa\.me)(\/|$)/i.test(url)
}

/** Приглашение в группу WhatsApp: `https://chat.whatsapp.com/<код>`. */
export function isWhatsappGroupInvite(url: string): boolean {
  return /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?(?:\?.*)?$/i.test(url)
}

/**
 * Текст, разрезанный по `[подписям]`: подпись в квадратных скобках
 * становится ссылкой уведомления, скобки не показываются.
 */
export function splitByLinkLabel(text: string): TextPart[] {
  const parts: TextPart[] = []
  let last = 0
  for (const match of text.matchAll(/\[([^\]\n]+)\]/g)) {
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) })
    parts.push({ kind: 'label', text: match[1] })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

/**
 * Текст, разрезанный по упоминаниям номера: «+996 551 356 350»,
 * «996551356350», «+996-551-356-350» — с плюсом или без, с пробелами и
 * дефисами между цифрами. Соседние цифры не дают совпадения: номер внутри
 * более длинного числа — не он.
 */
export function splitByPhone(text: string, digits: string): TextPart[] {
  const pattern = new RegExp(
    `(?<![\\d+])\\+?${digits.split('').join('[\\s-]?')}(?!\\d)`,
    'g',
  )
  const parts: TextPart[] = []
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index
    if (start > last) parts.push({ kind: 'text', text: text.slice(last, start) })
    parts.push({ kind: 'phone', text: match[0] })
    last = start + match[0].length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}
