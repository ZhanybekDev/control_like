/**
 * The browser identity every outbound Instagram request must share.
 *
 * The login flow and the ordinary API calls have to look like *one* device:
 * Instagram treats a shifting fingerprint as a new sign-in location and answers
 * with `checkpoint_required`. These values therefore live here rather than in
 * either consumer, so a bump lands in both at once.
 */
export const WEB_API_BASE = 'https://www.instagram.com';

export const WEB_APP_ID = '936619743392459';

export const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Part of the web client's request signature; Instagram sends it on every
// first-party XHR and its absence is one more thing that marks a caller out.
export const ASBD_ID = '359341';

export const ACCEPT_LANGUAGE = 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7';
