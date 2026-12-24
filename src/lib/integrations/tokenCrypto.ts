import 'server-only';
import crypto from 'node:crypto';

function getEncryptionKey(): Buffer {
  const secret = (process.env.INTEGRATION_TOKEN_SECRET ?? '').trim();
  if (secret.length < 16) {
    throw new Error(
      'INTEGRATION_TOKEN_SECRET must be set (at least 16 characters) to encrypt OAuth tokens.'
    );
  }
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptToken(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptToken(payload: string): string {
  const key = getEncryptionKey();
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted token payload.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const encrypted = Buffer.from(dataB64, 'base64url');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}
