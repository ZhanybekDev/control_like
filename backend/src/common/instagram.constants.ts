// Instagram usernames: letters, digits, dots and underscores, up to 30 chars.
export const INSTAGRAM_USERNAME_REGEX = /^[a-zA-Z0-9._]{1,30}$/;

// Instagram post/reel/tv URL — matches the shareable link form.
export const INSTAGRAM_POST_URL_REGEX =
  /instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/;
