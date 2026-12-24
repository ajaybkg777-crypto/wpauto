function isAllowedOrigin(origin, env = process.env) {
  if (!origin) return true;
  const normalized = String(origin).trim().replace(/\/+$/, '');
  const allowed = (env.CORS_ORIGINS || env.FRONTEND_URL || '')
    .split(',').map((value) => value.trim().replace(/\/+$/, '')).filter(Boolean);
  if (allowed.includes(normalized)) return true;
  if (env.NODE_ENV === 'production') return false;
  try {
    const { protocol, hostname } = new URL(normalized);
    return ['http:', 'https:'].includes(protocol) && (
      ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
      || (env.CORS_ALLOW_TUNNELS === 'true' && protocol === 'https:' && hostname.endsWith('.trycloudflare.com'))
    );
  } catch {
    return false;
  }
}

module.exports = { isAllowedOrigin };
