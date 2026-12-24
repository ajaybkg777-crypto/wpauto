const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyGoogleCredential } = require('../services/googleAuthService');

test('Google verification requires server configuration and a credential', async () => {
  const previous = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  try {
    await assert.rejects(verifyGoogleCredential('token'), { statusCode: 503 });
    process.env.GOOGLE_CLIENT_ID = 'test-client';
    await assert.rejects(verifyGoogleCredential(undefined), { statusCode: 400 });
    await assert.rejects(verifyGoogleCredential({ sub: 'fake' }), { statusCode: 400 });
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previous;
  }
});

test('Google verification uses the configured audience and requires verified email', async () => {
  const previous = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  try {
    const payload = { sub: 'google-subject', email: 'person@example.com', email_verified: true };
    const verifier = { async verifyIdToken(options) {
      assert.deepEqual(options, { idToken: 'credential', audience: 'test-client' });
      return { getPayload: () => payload };
    } };
    assert.deepEqual(await verifyGoogleCredential('credential', verifier), payload);
    for (const bad of [{}, { ...payload, email_verified: false }]) {
      await assert.rejects(verifyGoogleCredential('credential', {
        verifyIdToken: async () => ({ getPayload: () => bad })
      }), { statusCode: 401 });
    }
    await assert.rejects(verifyGoogleCredential('credential', {
      verifyIdToken: async () => { throw new Error('invalid signature'); }
    }), { statusCode: 401 });
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previous;
  }
});
