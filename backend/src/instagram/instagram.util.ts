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
