# Research: automatic Instagram authorization (login + password → cookies)

Date: 2026-07-22

## Goal

Replace the manual 8-field cookie paste in the "Update cookies" modal with a backend
login: store Instagram credentials once, let the server obtain a fresh session on
demand and on expiry, with the admin watching the progress live.

## Current practice (July 2026)

### Web login endpoint

Instagram's browser login is still `POST /api/v1/web/accounts/login/ajax/` with an
`enc_password` field. The algorithm is stable and documented:

1. `GET https://www.instagram.com/data/shared_data/` returns `encryption.public_key`,
   `encryption.key_id`, `encryption.version`. The same response sets the `csrftoken`,
   `mid` and `datr` cookies.
2. Generate a random 32-byte AES key. AES-256-GCM encrypt the password with a
   zero 12-byte nonce, using the current unix timestamp as additional authenticated
   data. Keep the 16-byte auth tag.
3. Seal the AES key with NaCl `crypto_box_seal` against Instagram's public key.
4. Concatenate: version byte `1`, key id, sealed-key length (2 bytes LE), sealed key,
   16-byte tag, ciphertext. Base64 it.
5. Final value: `#PWD_INSTAGRAM_BROWSER:{version}:{timestamp}:{base64}`.

Responses to handle: `authenticated: true` (harvest `Set-Cookie`),
`two_factor_required`, `checkpoint_required`, `user: false` (bad username),
`authenticated: false` (bad password), and 429 rate limiting.

### Two-factor

TOTP is the only 2FA form that can be automated: store the seed, generate the code
server-side, post it to `/api/v1/web/accounts/login/ajax/two_factor/`. SMS and email
codes require a human every time. instagrapi's docs confirm the same split — plain
login raises immediately unless a `verification_code` is supplied.

### What separates working setups from broken ones

Consistently reported across sources: **session reuse and device/IP stability**.
Log in rarely, persist the device fingerprint (`mid`, `ig_did`, `datr`, User-Agent)
and reuse it on every subsequent login; a new fingerprint on every attempt is what
triggers `checkpoint_required`. Datacenter IPs are challenged far more often than
residential ones.

## Ready-made solutions

| Option | State (July 2026) | Verdict |
|---|---|---|
| `instagram-private-api` (dilame, Node/TS) | Last meaningful release Aug 2024, effectively unmaintained | Reject — stale, and pulls a large surface for one login call |
| `instagrapi` (Python) | Actively maintained, the reference implementation | Not directly usable — wrong language |
| `aiograpi-rest` (Python, Docker sidecar) | Maintained, HTTP wrapper over instagrapi | Viable, but adds a second language + service to a clean TS stack |
| Playwright headless login | Works, higher success rate against challenges | Rejected — ~400 MB dependency for one call |
| Hand-rolled TS login | ~250 lines, matches existing code style | Recommended |

## Existing code in this project

`backend/src/instagram/instagram.service.ts` (889 lines) already hand-rolls the
private API with `fetch`: web headers, XHR headers, a mobile-API fallback and
WWW-claim minting (`ensureWwwClaim`). A login routine is the same kind of code, and
it plugs into the existing seam:

- `INSTAGRAM_COOKIE_FIELDS` (`instagram.cookies.ts`) — the 8 fields to fill
- `updateCookieValues()` — already persists them and resets the cached WWW-claim
- `checkConnection()` — already verifies a session and never throws

So the login only has to produce a `Record<name, value>` and hand it to code that
exists. No consumer changes.

Node's `crypto` covers AES-256-GCM and X25519 but not XSalsa20-Poly1305, so the
sealed box needs one small dependency (`tweetnacl` + a sealedbox helper, or
`libsodium-wrappers`). TOTP needs `otplib`.

## Recommendation

Write the login natively in TypeScript inside `InstagramModule`. Store credentials
and the TOTP seed encrypted at rest, persist the device fingerprint between logins,
surface each step to the UI, and fail loudly on `checkpoint_required` rather than
degrading silently.

## Sources

- https://gist.github.com/lorenzodifuccia/c857afa47ede66db852e6a25c0a1a027
- https://github.com/glizzykingdreko/Instagram-Password-Encryption
- https://github.com/subzeroid/instagrapi
- https://subzeroid.github.io/instagrapi/usage-guide/best-practices.html
- https://github.com/subzeroid/aiograpi-rest
- https://www.npmjs.com/package/instagram-private-api
