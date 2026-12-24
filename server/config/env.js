const crypto = require('crypto');

const ENV = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || '',
  REDIS_URL: process.env.REDIS_URL || '',
  JWT_SECRET: process.env.JWT_SECRET || 'maruti-fab-dev-jwt-secret-key-change-in-prod-2026',
  AUTH_COOKIE_NAME: process.env.AUTH_COOKIE_NAME || 'ba_auth_token',
  CREDENTIAL_KEY: crypto
    .createHash('sha256')
    .update(process.env.CREDENTIAL_ENCRYPTION_KEY || 'maruti-fab-google-credential-key-2026')
    .digest(),
  GOOGLE_SERVICE_ACCOUNT_KEY_PATH: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || '',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/sheets/oauth/callback',
  GST_API_KEY: process.env.GST_API_KEY || '',
  GST_API_URL: process.env.GST_API_URL || '',
  DEFAULT_SYNC_INTERVAL_MINUTES: Number(process.env.DEFAULT_SYNC_INTERVAL_MINUTES || 10)
};

function encryptSecret(plaintext) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENV.CREDENTIAL_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload) {
  if (!payload) return null;
  const parts = String(payload).split(':');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENV.CREDENTIAL_KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

module.exports = { ENV, encryptSecret, decryptSecret };
