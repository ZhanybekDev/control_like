import { KYRGYZSTAN_PHONE_REGEX } from '../common/phone.constants';

// WhatsApp addresses individual chats by JID: "<country+number>@s.whatsapp.net"
// with no leading "+". We only message Kyrgyzstan numbers (+996XXXXXXXXX).
const WHATSAPP_USER_SUFFIX = '@s.whatsapp.net';

// Converts a stored phone (+996XXXXXXXXX) into a WhatsApp JID, stripping spaces
// and separators first. Returns null when the value is not a valid KG number so
// the caller can skip it instead of sending to a malformed address.
export function phoneToJid(phone: string): string | null {
  const canonical = phone.replace(/[\s()-]/g, '');
  if (!KYRGYZSTAN_PHONE_REGEX.test(canonical)) return null;
  return `${canonical.slice(1)}${WHATSAPP_USER_SUFFIX}`;
}

// The reminder asks each participant to like the post within 12 hours. The
// recipient name is prepended (when known) so the text is not byte-identical
// across recipients — identical bulk text is a primary WhatsApp ban trigger.
export function buildReminderText(
  name: string | null,
  postUrl: string,
): string {
  const greeting = name && name.trim().length > 0 ? `${name.trim()}, ` : '';
  return (
    `${greeting}пожалуйста, в течение 12 часов поставьте лайк на пост:\n` +
    `${postUrl}\n\n` +
    `Спасибо!`
  );
}

// Random delay (inclusive) used between sends to mimic human pacing instead of
// robotic fixed intervals. `rng` is injectable for deterministic tests.
export function randomDelayMs(
  minMs: number,
  maxMs: number,
  rng: () => number = Math.random,
): number {
  const low = Math.max(0, Math.min(minMs, maxMs));
  const high = Math.max(minMs, maxMs);
  return Math.floor(low + rng() * (high - low + 1));
}

// Caps a recipient list to at most `max` entries. `max <= 0` means "no cap".
export function capRecipients<T>(items: readonly T[], max: number): T[] {
  if (max <= 0) return [...items];
  return items.slice(0, max);
}
