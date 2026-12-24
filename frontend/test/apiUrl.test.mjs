import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeApiUrl, PRODUCTION_API_URL } from '../src/services/apiUrl.mjs';

test('explicit backend URLs are preserved on production domains', () => {
  assert.equal(normalizeApiUrl('https://custom.example/api', 'app.example'), 'https://custom.example/api');
  assert.equal(normalizeApiUrl('https://custom.example/', 'app.example'), 'https://custom.example/api');
  assert.equal(normalizeApiUrl(' https://custom.example/v1/api/ '), 'https://custom.example/v1/api');
});

test('explicit relative paths stay on the current origin', () => {
  assert.equal(normalizeApiUrl('/api', 'app.example'), '/api');
  assert.equal(normalizeApiUrl('/proxy/api/', 'app.example'), '/proxy/api');
});

test('default API uses the local proxy only on loopback hosts', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) assert.equal(normalizeApiUrl('', host), '/api');
  assert.equal(normalizeApiUrl('', 'app.example'), PRODUCTION_API_URL);
});

test('unsafe or ambiguous API URLs are rejected', () => {
  for (const value of ['javascript:alert(1)', 'https://user:pass@example.com', 'https://example.com?x=1', 'https://example.com#fragment', '//example.com', 'example.com']) {
    assert.throws(() => normalizeApiUrl(value));
  }
});
