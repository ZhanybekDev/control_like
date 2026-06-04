// Instagram shortcode alphabet (URL-safe base64) used to encode media primary keys.
const SHORTCODE_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const SHORTCODE_RE = /instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;

/**
 * Extracts the shortcode from an Instagram post/reel/tv URL.
 * Throws if the URL is not a recognizable Instagram media URL.
 */
export function extractShortcode(postUrl: string): string {
  const match = SHORTCODE_RE.exec(postUrl.trim());
  if (!match) {
    throw new Error(`Not a valid Instagram post/reel URL: ${postUrl}`);
  }
  return match[1];
}

/**
 * Converts an Instagram shortcode into its numeric media id (pk).
 * The shortcode is a base64 (URL-safe alphabet) encoding of the media pk.
 */
export function shortcodeToMediaId(shortcode: string): string {
  let id = 0n;
  for (const char of shortcode) {
    const value = SHORTCODE_ALPHABET.indexOf(char);
    if (value === -1) {
      throw new Error(`Invalid character "${char}" in shortcode: ${shortcode}`);
    }
    id = id * 64n + BigInt(value);
  }
  return id.toString();
}
