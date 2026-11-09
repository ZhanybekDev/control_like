// Kyrgyzstan phone numbers in canonical form: "+996" followed by 9 digits,
// e.g. +996509311322. Kept in sync with the backend regex.
export const KG_PHONE_REGEX = /^\+996\d{9}$/

// Strips spaces, dashes and parentheses so "+996 (509) 31-13-22" becomes canonical.
export function normalizeKgPhone(value: string): string {
  return value.replace(/[\s()-]/g, '')
}

export function isValidKgPhone(value: string): boolean {
  return KG_PHONE_REGEX.test(normalizeKgPhone(value))
}

export const KG_COUNTRY_CODE = '+996'

// Number of national digits after the +996 country code.
const KG_NATIONAL_DIGITS = 9
// Международный префикс набора вместо «+»: «00996…».
const INTERNATIONAL_DIAL_PREFIX = '00'
const KG_COUNTRY_DIGITS = KG_COUNTRY_CODE.slice(1)

/**
 * Где в поле сделана правка.
 *
 * `end` — дописали или стёрли в конце (набор подряд, вставка в пустое или
 * выделенное целиком поле); `previous` — что было в поле до правки, в том же
 * виде, в каком оно там стояло («(509) 31-13-2»), "" — поле было пустым.
 * `middle` — правка внутри уже набранного номера.
 */
export type KgPhoneEdit = { at: 'end'; previous: string } | { at: 'middle' }

const WHOLE_NUMBER_ENTRY: KgPhoneEdit = { at: 'end', previous: '' }

/**
 * Стоял ли в поле до правки первым ноль, и сохранила ли его правка.
 *
 * При правке в конце поле до и после совпадают до места правки; если этот общий
 * участок начинается с нуля, ноль — не новый: человек уже видел его в поле
 * первой цифрой (он остаётся там после правки середины, например стёртой «5» в
 * «(509) …»).
 */
function keepsLeadingZero(value: string, previous: string): boolean {
  let common = 0
  while (common < value.length && common < previous.length && value[common] === previous[common]) {
    common += 1
  }
  return /^\D*0/.test(previous.slice(0, common))
}

/**
 * Национальные цифры номера из того, что стало в поле после правки, или `null`,
 * если правку надо отклонить: цифр больше, чем бывает в номере.
 *
 * «+996» стоит отдельным аддоном, поэтому человек, набирающий номер с кодом
 * страны по привычке, набирает его во внутреннее поле. Пока цифр не больше
 * девяти, «996…» неотличимо от номера оператора 996; десятая цифра, дописанная
 * в конец, означает, что это был код страны, — он срезается, и номер встаёт на
 * место: «+996509311322» посимвольно даёт «(509) 31-13-22». Обрезать лишнее до
 * девяти цифр нельзя ни в одном случае — получился бы чужой, но валидный номер.
 *
 * Дописали в конец:
 * - «00996…» — международный префикс срезается;
 * - «996» и больше девяти цифр — срезается код страны (у оператора 996, к
 *   которому дописали десятую цифру, номер станет неполным — видимая ошибка
 *   вместо подменённого номера);
 * - ведущие нули срезаются: национальный номер с нуля не начинается, а «0» —
 *   начало местной записи «0509…»;
 * - больше девяти цифр и после этого — правка отклоняется.
 *
 * Ничего из этого не делается, если первой в поле уже стоял ноль и правка его
 * сохранила (см. `keepsLeadingZero`): срезы относятся к номеру, который сейчас
 * набирают или вставляют, а такой ноль — часть номера в том виде, в каком его
 * видит человек. Срежь его при правке конца — и номер сдвинулся бы влево на
 * цифру. Набор и вставка в пустое или выделенное целиком поле приносят первую
 * цифру заново, и местная запись «0509…» по-прежнему распознаётся.
 *
 * В середину номера ничего не срезается: стёртая первая цифра не должна утащить
 * за собой следующий за ней ноль. Правка, после которой цифр больше девяти,
 * отклоняется — цифра, вставленная в полный номер, не выталкивает последнюю.
 *
 * Значение, начинающееся с текста «+996» (значение формы, прежний вид
 * черновиков, вставленный номер), разбирается без угадывания: код уже назван,
 * всё после него — национальная часть. Ноль после кода срезается, только если
 * без него цифр слишком много («+996 0509…»): значение формы, где ноль остался
 * после правки середины, должно показываться как есть.
 */
function nationalDigitsOf(value: string, edit: KgPhoneEdit): string | null {
  const trimmed = value.trim()
  if (trimmed.startsWith(KG_COUNTRY_CODE)) {
    let national = trimmed.slice(KG_COUNTRY_CODE.length).replace(/\D/g, '')
    if (national.length > KG_NATIONAL_DIGITS) national = national.replace(/^0+/, '')
    return national.length <= KG_NATIONAL_DIGITS ? national : null
  }
  let digits = trimmed.replace(/\D/g, '')
  if (edit.at === 'end' && !keepsLeadingZero(value, edit.previous)) {
    if (digits.startsWith(INTERNATIONAL_DIAL_PREFIX + KG_COUNTRY_DIGITS)) {
      digits = digits.slice(INTERNATIONAL_DIAL_PREFIX.length)
    }
    if (digits.startsWith(KG_COUNTRY_DIGITS) && digits.length > KG_NATIONAL_DIGITS) {
      digits = digits.slice(KG_COUNTRY_DIGITS.length)
    }
    digits = digits.replace(/^0+/, '')
  }
  return digits.length <= KG_NATIONAL_DIGITS ? digits : null
}

/**
 * Национальная часть в виде маски «(XXX) XX-XX-XX».
 *
 * Разделитель ставится только перед следующей цифрой, а не после последней:
 * иначе Backspace стирал бы скобку или дефис, маска возвращала бы их обратно, и
 * удалить цифру было бы нельзя.
 */
function groupNational(digits: string): string {
  if (digits.length === 0) return ''
  const code = digits.slice(0, 3)
  if (digits.length <= 3) return `(${code}`
  const first = digits.slice(3, 5)
  if (digits.length <= 5) return `(${code}) ${first}`
  const second = digits.slice(5, 7)
  if (digits.length <= 7) return `(${code}) ${first}-${second}`
  return `(${code}) ${first}-${second}-${digits.slice(7)}`
}

/**
 * Номер в виде маски «+996 (XXX) XX-XX-XX» по тому, что стало в поле после
 * правки, или `null`, если правку надо отклонить (см. `nationalDigitsOf`).
 *
 * Принимает и вставку в любом виде (местный «0509…», «996509…», «00996…», с
 * пробелами, скобками, дефисами) и прежний вид черновиков «+996 509 311 322».
 * Пустой ввод даёт "", чтобы поле можно было очистить.
 */
export function formatKgPhoneInput(
  value: string,
  edit: KgPhoneEdit = WHOLE_NUMBER_ENTRY,
): string | null {
  const digits = nationalDigitsOf(value, edit)
  if (digits === null) return null
  const national = groupNational(digits)
  return national ? `${KG_COUNTRY_CODE} ${national}` : ''
}

/**
 * Значение формы «+996 (XXX) XX-XX-XX» для сохранённого номера или `null`, если
 * номер не в каноническом виде `+996XXXXXXXXX`.
 *
 * Номер из базы не угадывается: «+79161234567» маской превратился бы в
 * правдоподобный кыргызский номер, и сохранение карточки молча записало бы его
 * вместо настоящего, а номер — ключ входа.
 */
export function kgPhoneFormValue(stored: string): string | null {
  return isValidKgPhone(stored) ? formatKgPhoneInput(normalizeKgPhone(stored)) : null
}

/**
 * Та же маска без кода страны — для поля, где «+996» стоит отдельным
 * неизменяемым аддоном. Принимает значение формы.
 *
 * Значение, в котором цифр больше, чем в номере (бывает только в старом
 * черновике анкеты), показывается пустым полем: под ним уже стоит ошибка
 * формата, а показать обрезанный номер значило бы выдать его за верный.
 */
export function formatKgPhoneNational(value: string): string {
  const formatted = formatKgPhoneInput(value)
  return formatted === null ? '' : formatted.slice(KG_COUNTRY_CODE.length + 1)
}

/**
 * Ссылка на чат в WhatsApp по номеру.
 *
 * `wa.me` принимает только цифры — плюс и пробелы ломают ссылку. Формат
 * отображения при этом остаётся человеческим: пользователь видит
 * «+996 (509) 31-13-22», а уходит по «996509311322».
 *
 * Пустой номер даёт `null`, а не ссылку в никуда: у части перенесённых записей
 * телефона нет, и «открыть чат» без номера открыл бы пустой WhatsApp.
 */
export function whatsappChatUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '')
  return digits.length === 0 ? null : `https://wa.me/${digits}`
}
