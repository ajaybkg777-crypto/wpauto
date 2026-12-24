const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { validateEnv } = require('./config/env');
const { isAllowedOrigin } = require('./config/cors');
const { asyncHandler, errorHandler, notFound } = require('./middleware/errorHandler');
const { processDueScheduledBroadcasts } = require('./controllers/broadcastController');
const { handleOnboardingCallback } = require('./controllers/whatsappController');
const { runDataRetentionCleanup } = require('./services/dataRetentionService');
const { runBootstrap } = require('./services/bootstrapService');

// Route files
const authRoutes = require('./routes/auth');
const schoolRoutes = require('./routes/schools');
const leadRoutes = require('./routes/leads');
const chatRoutes = require('./routes/chats');
const whatsappRoutes = require('./routes/whatsapp');
const webhookRoutes = require('./routes/webhook');
const chatbotRoutes = require('./routes/chatbot');
const broadcastRoutes = require('./routes/broadcasts');
const templateRoutes = require('./routes/templates');
const flowRoutes = require('./routes/flows');
const subscriptionRoutes = require('./routes/subscriptions');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Body parser. Keep the raw JSON bytes for Meta's X-Hub-Signature-256 check.
app.use(express.json({
  limit: process.env.JSON_BODY_LIMIT || '25mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: true, limit: process.env.JSON_BODY_LIMIT || '25mb' }));

// Allow only configured production origins; local development has its own policy.
app.use(cors({
  origin(origin, callback) {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }

    return callback(Object.assign(new Error('Not allowed by CORS'), { statusCode: 403 }));
  },
  credentials: true
}));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Public uploaded assets
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'API is running' });
});

app.get('/api/ready', (req, res) => {
  const ready = require('mongoose').connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ success: ready, message: ready ? 'API is ready' : 'Database unavailable' });
});

// Rate limiting
const rateLimitMax = Number(process.env.RATE_LIMIT_MAX || 1000);
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  // Webhook endpoints must never be throttled: Meta retries and delivery
  // receipts arrive in bursts and a 429 would drop customer messages.
  skip: (req) => req.method === 'OPTIONS'
    || req.path === '/health'
    || req.path.startsWith('/webhook'),
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later'
  }
});

app.use('/api/', limiter);

// Mount routers
app.use('/api/auth', authRoutes);
app.use('/auth', authRoutes);
app.use('/api/schools', schoolRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/chats', chatRoutes);
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/webhook', webhookRoutes);
app.use('/webhook', webhookRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/broadcasts', broadcastRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/flows', flowRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.get('/auth/meta/callback', asyncHandler(handleOnboardingCallback));
app.post('/auth/meta/callback', asyncHandler(handleOnboardingCallback));

app.get('/', (req, res) => {
  res.json({ success: true, message: 'WaAuto backend is running' });
});

app.get('/favicon.ico', (req, res) => {
  res.status(204).end();
});

// Error handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

async function startServer() {
  validateEnv();
  await connectDB();
  await runBootstrap();

  const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  // Scheduler + retention timers. Guarded so overlapping ticks never stack up
  // (a slow broadcast run must not queue a second pass) and re-entrant timers
  // are only armed when the scheduler is enabled.
  if (process.env.ENABLE_SCHEDULER !== 'false') {
    let broadcastTickRunning = false;
    let retentionTickRunning = false;

    const runBroadcastTick = async () => {
      if (broadcastTickRunning) return;
      broadcastTickRunning = true;
      try {
        await processDueScheduledBroadcasts();
      } catch (error) {
        console.error('Scheduled broadcast worker error:', error);
      } finally {
        broadcastTickRunning = false;
      }
    };

    const runRetentionTick = async () => {
      if (retentionTickRunning) return;
      retentionTickRunning = true;
      try {
        const summary = await runDataRetentionCleanup();
        console.log('Data retention cleanup:', summary);
      } catch (error) {
        console.error('Data retention cleanup error:', error);
      } finally {
        retentionTickRunning = false;
      }
    };

    setTimeout(runBroadcastTick, 5 * 1000);
    setInterval(runBroadcastTick, 60 * 1000);

    setTimeout(runRetentionTick, 30 * 1000);
    setInterval(runRetentionTick, 24 * 60 * 60 * 1000);
  }

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    console.error(`Unhandled rejection: ${err?.message || err}`);
    // Close server & exit process
    server.close(() => process.exit(1));
  });

  process.on('uncaughtException', (err) => {
    console.error(`Uncaught exception: ${err?.message || err}`);
    server.close(() => process.exit(1));
  });

  // Graceful shutdown for container orchestrators (Render, Railway, Docker).
  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down gracefully`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10 * 1000).unref();
  };
  ['SIGTERM', 'SIGINT'].forEach((signal) => process.on(signal, () => shutdown(signal)));
  return server;
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Startup failed: ${error.message}`);
    process.exit(1);
  });
}

module.exports = app;
module.exports.startServer = startServer;
