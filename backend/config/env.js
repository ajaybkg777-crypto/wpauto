const REQUIRED_ALWAYS = ['MONGODB_URI', 'JWT_SECRET'];
const REQUIRED_PRODUCTION = ['APP_BASE_URL', 'FRONTEND_URL', 'TOKEN_ENCRYPTION_KEY'];

const getMissing = (keys) => keys.filter((key) => !process.env[key]);

const validateEnv = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const missing = [
    ...getMissing(REQUIRED_ALWAYS),
    ...(isProduction ? getMissing(REQUIRED_PRODUCTION) : [])
  ];

  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (isProduction && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }

  if (!process.env.TOKEN_ENCRYPTION_KEY && !isProduction) {
    console.warn('TOKEN_ENCRYPTION_KEY is not set. Falling back to JWT_SECRET for local encryption only.');
  }

  if (process.env.AUTH_OTP_REQUIRED === 'true' && process.env.AUTH_OTP_DEBUG === 'true' && isProduction) {
    throw new Error('AUTH_OTP_DEBUG cannot be true in production when AUTH_OTP_REQUIRED is enabled');
  }

  if (isProduction) {
    const warnings = [];
    if (!process.env.META_APP_SECRET) {
      warnings.push('META_APP_SECRET is not set; incoming Meta webhooks will be rejected in production');
    }
    if (!process.env.META_VERIFY_TOKEN) {
      warnings.push('META_VERIFY_TOKEN is not set; webhook verification will fail');
    }
    if (!process.env.META_SYSTEM_USER_ACCESS_TOKEN && !process.env.META_ACCESS_TOKEN) {
      warnings.push('No Meta system access token configured; WhatsApp sending will not work');
    }
    if (!process.env.CLOUDINARY_CLOUD_NAME) {
      warnings.push('Cloudinary is not configured; broadcast/template media uploads will be limited');
    }
    if (warnings.length) {
      console.warn('[env] Production configuration warnings:\n - ' + warnings.join('\n - '));
    }
  }
};

module.exports = { validateEnv };
