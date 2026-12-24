// Error handler middleware
exports.errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  let error = { ...err };
  error.message = err.message;

  // Log error for dev
  if (process.env.NODE_ENV === 'development') {
    console.error(err);
  }

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    const message = 'Resource not found';
    error = { message, statusCode: 404 };
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || 'record';
    const message = `${field.charAt(0).toUpperCase() + field.slice(1)} already exists`;
    error = { message, statusCode: 400 };
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(val => val.message).join(', ');
    error = { message, statusCode: 400 };
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    const message = 'Invalid token';
    error = { message, statusCode: 401 };
  }

  if (err.name === 'TokenExpiredError') {
    const message = 'Token expired';
    error = { message, statusCode: 401 };
  }

  const candidateStatus = Number(error.statusCode || err.status || res.statusCode);
  const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599
    ? candidateStatus : 500;
  if (err.type === 'entity.parse.failed') error.message = 'Invalid JSON request body';
  if (err.type === 'entity.too.large') error.message = 'Request body is too large';

  // Never leak raw stack traces, driver/network messages or internal paths
  // in production responses (or in server logs that may be shipped off-box).
  if (statusCode >= 500 && process.env.NODE_ENV !== 'development') {
    console.error('[ERROR]', {
      method: req.method,
      path: req.originalUrl,
      statusCode,
      message: err.message,
      stack: err.stack
    });
  }

  const isServerError = statusCode >= 500;
  const publicMessage = isServerError && process.env.NODE_ENV !== 'development'
    ? 'Server error. Please try again later.'
    : error.message || 'Server Error';

  res.status(statusCode).json({
    success: false,
    message: publicMessage,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};

// Async handler
exports.asyncHandler = (fn) => (req, res, next) => {
  return Promise.resolve().then(() => fn(req, res, next)).catch(next);
};

// Not found middleware
exports.notFound = (req, res, next) => {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};

// Rate limit message
exports.rateLimitMessage = (req, res) => {
  res.status(429).json({
    success: false,
    message: 'Too many requests, please try again later'
  });
};
