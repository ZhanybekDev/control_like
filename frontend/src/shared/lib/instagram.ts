// Instagram usernames: letters, digits, dots and underscores, up to 30 chars.
// Kept in sync with the backend regex (common/instagram.constants.ts).
export const INSTAGRAM_USERNAME_REGEX = /^[a-zA-Z0-9._]{1,30}$/

export function normalizeInstagramUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function isValidInstagramUsername(value: string): boolean {
  return INSTAGRAM_USERNAME_REGEX.test(value.trim())
}

// Strips anything that is not allowed in an Instagram username (only latin
// letters, digits, dots and underscores) and caps the length. Used to filter
// input as the user types, so a leading "@" and Cyrillic letters never land.
export function filterInstagramInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._]/g, '').slice(0, 30)
}

// Public profile URL. A stored handle may carry a leading "@" — Instagram would
// treat it as part of the name and answer 404, so it is stripped here rather
// than at every call site. Case is left alone: instagram.com ignores it, and
// lowercasing would change what the link shows.
export function instagramProfileUrl(
  username: string | null | undefined,
): string | null {
  const handle = (username ?? '').trim().replace(/^@+/, '')
  return handle.length === 0 ? null : `https://www.instagram.com/${handle}/`
}
