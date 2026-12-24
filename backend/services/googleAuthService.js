const { OAuth2Client } = require('google-auth-library');

const client = new OAuth2Client();

async function verifyGoogleCredential(credential, verifier = client) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    throw Object.assign(new Error('Google sign-in is not configured'), { statusCode: 503 });
  }
  if (typeof credential !== 'string' || !credential.trim()) {
    throw Object.assign(new Error('A Google ID token is required'), { statusCode: 400 });
  }
  try {
    const ticket = await verifier.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const identity = ticket.getPayload();
    if (!identity?.sub || !identity.email || identity.email_verified !== true) {
      throw new Error('Unverified identity');
    }
    return identity;
  } catch {
    throw Object.assign(new Error('Invalid Google sign-in token'), { statusCode: 401 });
  }
}

module.exports = { verifyGoogleCredential };
