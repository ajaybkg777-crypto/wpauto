const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');

let server;
let base;
before(async () => {
  server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('health responds without a database and hides server identity', async () => {
  const response = await fetch(`${base}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await response.json()).success, true);
});

test('readiness returns 503 when the database is disconnected', async () => {
  const response = await fetch(`${base}/api/ready`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).success, false);
});

test('the deployed login page can complete the authentication preflight', async () => {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://wpauto-nine.vercel.app',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type'
    }
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://wpauto-nine.vercel.app');
});

test('unknown routes return a JSON 404 instead of 500', async () => {
  const response = await fetch(`${base}/api/nonexistent`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).success, false);
});

test('malformed JSON returns a safe 400 response', async () => {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken'
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, 'Invalid JSON request body');
});

test('private endpoints require authentication before database access', async () => {
  const response = await fetch(`${base}/api/auth/me`);
  assert.equal(response.status, 401);
});

test('Google login rejects an unverified email and ID payload', async () => {
  const previousEnabled = process.env.GOOGLE_LOGIN_ENABLED;
  const previousClient = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_LOGIN_ENABLED = 'true';
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  try {
    const response = await fetch(`${base}/api/auth/google`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'person@example.com', googleId: 'unverified', name: 'Person' })
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).message, 'A Google ID token is required');
  } finally {
    if (previousEnabled === undefined) delete process.env.GOOGLE_LOGIN_ENABLED;
    else process.env.GOOGLE_LOGIN_ENABLED = previousEnabled;
    if (previousClient === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClient;
  }
});

test('authentication limits also cover the /auth alias', async () => {
  let response;
  for (let attempt = 0; attempt < 31; attempt++) {
    const route = attempt % 2 ? '/auth/login' : '/api/auth/login';
    response = await fetch(`${base}${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
    });
    await response.json();
  }
  assert.equal(response.status, 429);
});
