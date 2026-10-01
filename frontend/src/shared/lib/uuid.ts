// UUID v4 (RFC 9562) из `crypto.getRandomValues`, а не `crypto.randomUUID`:
// второй браузер даёт только в защищённом контексте (HTTPS, localhost), и на
// стенде, открытом по http с адреса в локальной сети, чат падал при открытии.
// `getRandomValues` доступен везде и даёт ту же криптостойкую случайность.

const UUID_BYTES = 16
const VERSION_BYTE = 6
const VARIANT_BYTE = 8

export function uuidV4(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(UUID_BYTES))
  bytes[VERSION_BYTE] = (bytes[VERSION_BYTE] & 0x0f) | 0x40
  bytes[VARIANT_BYTE] = (bytes[VARIANT_BYTE] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
