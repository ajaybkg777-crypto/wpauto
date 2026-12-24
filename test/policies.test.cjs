const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedOrigin } = require('../config/cors');
const { asyncHandler, errorHandler } = require('../middleware/errorHandler');
const { validateEnv } = require('../config/env');

test('production CORS allows configured origins and rejects unrelated hosted apps', () => {
  const env = { NODE_ENV: 'production', FRONTEND_URL: 'https://school.example/' };
  assert.equal(isAllowedOrigin('https://school.example', env), true);
  assert.equal(isAllowedOrigin('https://unrelated.vercel.app', env), false);
  assert.equal(isAllowedOrigin('https://random.trycloudflare.com', env), false);
  assert.equal(isAllowedOrigin('http://localhost:5173', env), false);
  assert.equal(isAllowedOrigin(undefined, env), true);
  assert.equal(isAllowedOrigin('https://unknown.example', { NODE_ENV: 'production' }), false);
});

test('development CORS supports loopback and explicitly enabled tunnels', () => {
  assert.equal(isAllowedOrigin('http://localhost:5173', {}), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:5173', {}), true);
  assert.equal(isAllowedOrigin('https://demo.trycloudflare.com', {}), false);
  assert.equal(isAllowedOrigin('https://demo.trycloudflare.com', { CORS_ALLOW_TUNNELS: 'true' }), true);
  assert.equal(isAllowedOrigin('https://demo.trycloudflare.com.attacker.example', { CORS_ALLOW_TUNNELS: 'true' }), false);
});

test('production CORS supports the existing application and both explicit origin settings', () => {
  const env = {
    NODE_ENV: 'production', CORS_ORIGINS: 'https://old.example', FRONTEND_URL: 'https://custom.example/'
  };
  assert.equal(isAllowedOrigin('https://wpauto-nine.vercel.app', env), true);
  assert.equal(isAllowedOrigin('https://custom.example', env), true);
  assert.equal(isAllowedOrigin('https://old.example', env), true);
  assert.equal(isAllowedOrigin('https://wpauto-nine.vercel.app.attacker.example', env), false);
  assert.equal(isAllowedOrigin('https://another-project.vercel.app', env), false);
});

test('async middleware forwards both synchronous exceptions and rejected promises', async () => {
  for (const fn of [() => { throw new Error('sync'); }, async () => { throw new Error('async'); }]) {
    let received;
    await asyncHandler(fn)({}, {}, (error) => { received = error; });
    assert.ok(received instanceof Error);
  }
});

test('duplicate key errors without keyValue remain a client error', () => {
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; }
  };
  errorHandler(Object.assign(new Error('duplicate'), { code: 11000 }), {}, response, () => {});
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, 'Record already exists');
});

test('error middleware delegates when headers have already been sent', () => {
  const error = new Error('stream closed');
  let received;
  errorHandler(error, {}, { headersSent: true }, (value) => { received = value; });
  assert.equal(received, error);
});

test('environment validation reads production mode when called', () => {
  const original = { ...process.env };
  Object.assign(process.env, { NODE_ENV: 'production', MONGODB_URI: 'mongodb://localhost/test', JWT_SECRET: 'short' });
  delete process.env.APP_BASE_URL;
  delete process.env.FRONTEND_URL;
  delete process.env.TOKEN_ENCRYPTION_KEY;
  try {
    assert.throws(validateEnv, /APP_BASE_URL/);
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
    Object.assign(process.env, original);
  }
});
