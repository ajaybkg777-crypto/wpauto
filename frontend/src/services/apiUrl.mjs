export const PRODUCTION_API_URL = 'https://waauto-backend-6aey.onrender.com/api';

export function normalizeApiUrl(value, hostname = '') {
  const raw = String(value || '').trim().replace(/\/+$/, '');
  if (!raw || raw === '/') {
    return ['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? '/api' : PRODUCTION_API_URL;
  }
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('VITE_API_URL must be an HTTP(S) URL or a relative path');
  }
  return url.pathname.endsWith('/api') ? raw : `${raw}/api`;
}
