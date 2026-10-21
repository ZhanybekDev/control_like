import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function passwordKey(): Buffer {
  const key = Buffer.from(process.env.ACCOUNT_PASSWORD_KEY ?? '', 'base64');
  if (key.length !== 32) {
    throw new Error(
      'ACCOUNT_PASSWORD_KEY must contain a base64-encoded 32-byte key',
    );
  }
  return key;
}

export function encryptAccountPassword(password: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', passwordKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(password, 'utf8'),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString('base64'))
    .join(':');
}

export function decryptAccountPassword(encrypted: string): string {
  const parts = encrypted.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted account password');
  const [iv, tag, ciphertext] = parts.map((part) =>
    Buffer.from(part, 'base64'),
  );
  if (iv.length !== 12 || tag.length !== 16)
    throw new Error('Invalid encrypted account password');
  const decipher = createDecipheriv('aes-256-gcm', passwordKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}
