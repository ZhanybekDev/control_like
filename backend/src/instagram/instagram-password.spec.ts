import { createDecipheriv } from 'node:crypto';
import sodium from 'libsodium-wrappers';
import { buildEncPassword, readySodium } from './instagram-password';

const PASSWORD = 'tehvcT5=';
const KEY_ID = 219;
const VERSION = '10';
const TIMESTAMP = 1784000000;

// The shipped types expose crypto_box_keypair's result loosely; this is the
// shape libsodium actually returns.
interface TestKeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

describe('buildEncPassword', () => {
  let keypair: TestKeyPair;

  beforeAll(async () => {
    await readySodium();
    keypair = sodium.crypto_box_keypair();
  });

  function build(): string {
    return buildEncPassword({
      password: PASSWORD,
      publicKey: Buffer.from(keypair.publicKey).toString('hex'),
      keyId: KEY_ID,
      version: VERSION,
      timestamp: TIMESTAMP,
    });
  }

  function payloadOf(value: string): Buffer {
    return Buffer.from(value.split(':')[3], 'base64');
  }

  it('should_use_the_prefix_version_and_timestamp_instagram_expects', () => {
    const [prefix, version, timestamp] = build().split(':');
    expect(prefix).toBe('#PWD_INSTAGRAM_BROWSER');
    expect(version).toBe(VERSION);
    expect(timestamp).toBe(String(TIMESTAMP));
  });

  it('should_lead_the_payload_with_the_version_byte_and_key_id', () => {
    const payload = payloadOf(build());
    expect(payload[0]).toBe(1);
    expect(payload[1]).toBe(KEY_ID);
  });

  it('should_declare_the_sealed_key_length_little_endian', () => {
    const payload = payloadOf(build());
    // 32-byte AES key + libsodium's 48-byte seal overhead.
    expect(payload.readUInt16LE(2)).toBe(sodium.crypto_box_SEALBYTES + 32);
  });

  it('should_never_embed_the_password_in_clear', () => {
    const built = build();
    expect(built).not.toContain(PASSWORD);
    expect(payloadOf(built).toString('utf8')).not.toContain(PASSWORD);
  });

  it('should_produce_a_different_payload_every_call', () => {
    // A fresh AES key and ephemeral keypair per call, so two logins with the
    // same password never look alike on the wire.
    expect(build()).not.toBe(build());
  });

  it('should_decrypt_back_to_the_original_password', () => {
    // The whole point: opening the seal with the recipient's secret key and
    // decrypting proves this is a genuine crypto_box_seal, not nacl.box with an
    // invented nonce — which Instagram would reject with no useful error.
    const payload = payloadOf(build());

    const sealedLength = payload.readUInt16LE(2);
    const sealed = payload.subarray(4, 4 + sealedLength);
    const tag = payload.subarray(4 + sealedLength, 4 + sealedLength + 16);
    const ciphertext = payload.subarray(4 + sealedLength + 16);

    const aesKey = sodium.crypto_box_seal_open(
      sealed,
      keypair.publicKey,
      keypair.privateKey,
    );

    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(aesKey),
      Buffer.alloc(12, 0),
    );
    decipher.setAAD(Buffer.from(String(TIMESTAMP), 'utf8'));
    decipher.setAuthTag(tag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');

    expect(plaintext).toBe(PASSWORD);
  });

  it('should_bind_the_ciphertext_to_the_timestamp', () => {
    const payload = payloadOf(build());
    const sealedLength = payload.readUInt16LE(2);
    const sealed = payload.subarray(4, 4 + sealedLength);
    const tag = payload.subarray(4 + sealedLength, 4 + sealedLength + 16);
    const ciphertext = payload.subarray(4 + sealedLength + 16);

    const aesKey = sodium.crypto_box_seal_open(
      sealed,
      keypair.publicKey,
      keypair.privateKey,
    );
    const decipher = createDecipheriv(
      'aes-256-gcm',
      Buffer.from(aesKey),
      Buffer.alloc(12, 0),
    );
    // Wrong AAD: the GCM tag must fail rather than yield a plausible plaintext.
    decipher.setAAD(Buffer.from(String(TIMESTAMP + 1), 'utf8'));
    decipher.setAuthTag(tag);

    expect(() => {
      decipher.update(ciphertext);
      decipher.final();
    }).toThrow();
  });
});
