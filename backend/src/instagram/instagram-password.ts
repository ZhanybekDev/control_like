import { createCipheriv, randomBytes } from 'node:crypto';
import sodium from 'libsodium-wrappers';

const AES_KEY_BYTES = 32;
const NONCE_BYTES = 12;
const VERSION_BYTE = 1;
const PREFIX = '#PWD_INSTAGRAM_BROWSER';

export interface EncPasswordInput {
  password: string;
  /** Instagram's public key, hex-encoded, from /data/shared_data/. */
  publicKey: string;
  /** Numeric key id that pairs with the public key. */
  keyId: number;
  /** Encryption version Instagram reports alongside the key. */
  version: string;
  /** Unix seconds, used as AES-GCM additional authenticated data. */
  timestamp: number;
}

/**
 * Builds the `enc_password` field Instagram's web login expects.
 *
 * The scheme is a hybrid: the password is encrypted with a one-off AES-256-GCM
 * key, and that key is sealed to Instagram's public key. The sealed box is a
 * real libsodium `crypto_box_seal` — an ephemeral keypair plus a nonce derived
 * as BLAKE2b-24(ephemeral_pk ‖ recipient_pk). That derivation is why plain
 * `nacl.box` cannot stand in: without BLAKE2b the nonce is wrong and Instagram
 * rejects the payload with no useful error.
 *
 * Caller must `await sodium.ready` first — this stays synchronous so it can be
 * unit-tested against a locally generated keypair.
 */
export function buildEncPassword({
  password,
  publicKey,
  keyId,
  version,
  timestamp,
}: EncPasswordInput): string {
  const aesKey = randomBytes(AES_KEY_BYTES);
  // Instagram uses a zero nonce here; the key is single-use, so it never repeats.
  const nonce = Buffer.alloc(NONCE_BYTES, 0);

  const cipher = createCipheriv('aes-256-gcm', aesKey, nonce);
  cipher.setAAD(Buffer.from(String(timestamp), 'utf8'));
  const ciphertext = Buffer.concat([
    cipher.update(password, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  const sealedKey = Buffer.from(
    sodium.crypto_box_seal(aesKey, Buffer.from(publicKey, 'hex')),
  );

  const sealedLength = Buffer.alloc(2);
  sealedLength.writeUInt16LE(sealedKey.length, 0);

  const payload = Buffer.concat([
    Buffer.from([VERSION_BYTE, keyId]),
    sealedLength,
    sealedKey,
    tag,
    ciphertext,
  ]);

  return `${PREFIX}:${version}:${timestamp}:${payload.toString('base64')}`;
}

/** Ensures the WASM module is initialised before the first build. */
export async function readySodium(): Promise<void> {
  await sodium.ready;
}
