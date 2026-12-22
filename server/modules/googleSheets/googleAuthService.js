const fs = require('fs');
const { OAuth2Client, JWT } = require('google-auth-library');
const { ENV, encryptSecret, decryptSecret } = require('../../config/env');

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];

function getOAuth2Client() {
  if (!ENV.GOOGLE_CLIENT_ID || !ENV.GOOGLE_CLIENT_SECRET) return null;
  return new OAuth2Client(
    ENV.GOOGLE_CLIENT_ID,
    ENV.GOOGLE_CLIENT_SECRET,
    ENV.GOOGLE_REDIRECT_URI
  );
}

function getOAuthAuthUrl(stateToken = '') {
  const client = getOAuth2Client();
  if (!client) return null;
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state: stateToken
  });
}

async function createSheetsAuthClient({ authMethod = 'service_account', encryptedCredentials = null, rawServiceAccountJson = null } = {}) {
  // 1. Explicit Service Account JSON passed or stored encrypted
  let saJsonStr = rawServiceAccountJson;
  let storedObj = null;

  if (!saJsonStr && encryptedCredentials) {
    const decrypted = decryptSecret(encryptedCredentials);
    if (decrypted) {
      try {
        storedObj = JSON.parse(decrypted);
      } catch {}
    }
  }

  if (authMethod === 'service_account' || storedObj?.private_key || saJsonStr || ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH) {
    let creds = storedObj;
    if (!creds && saJsonStr) {
      creds = typeof saJsonStr === 'string' ? JSON.parse(saJsonStr) : saJsonStr;
    }
    if (!creds && ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH && fs.existsSync(ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH)) {
      creds = JSON.parse(fs.readFileSync(ENV.GOOGLE_SERVICE_ACCOUNT_KEY_PATH, 'utf8'));
    }
    if (creds && creds.client_email && creds.private_key) {
      const auth = new JWT({
        email: creds.client_email,
        key: creds.private_key,
        scopes: SCOPES
      });
      return { auth, mode: 'service_account', accountEmail: creds.client_email };
    }
  }

  // 2. OAuth2 tokens stored encrypted
  if (authMethod === 'oauth2' && storedObj?.refresh_token) {
    const client = getOAuth2Client();
    if (client) {
      client.setCredentials(storedObj);
      return { auth: client, mode: 'oauth2', accountEmail: storedObj.email || 'oauth-user' };
    }
  }

  return { auth: null, mode: 'public_csv', accountEmail: null };
}

function encryptCredentialsPayload(obj) {
  if (!obj) return null;
  const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return encryptSecret(str);
}

module.exports = {
  SCOPES,
  getOAuth2Client,
  getOAuthAuthUrl,
  createSheetsAuthClient,
  encryptCredentialsPayload
};
