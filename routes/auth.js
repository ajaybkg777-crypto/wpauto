const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { 
  register, 
  login, 
  requestOtp,
  verifyOtp,
  googleLogin,
  getMe, 
  updateProfile, 
  updatePassword,
  adminLogin,
  facebookDeauthorize,
  facebookDataDeletion,
  facebookDataDeletionStatus
} = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

// This limiter also covers the /auth alias, which bypasses the general /api limiter.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Please try again later.' }
});
router.post('/register', authLimiter, asyncHandler(register));
router.post('/login', authLimiter, asyncHandler(login));
router.post('/otp/request', authLimiter, asyncHandler(requestOtp));
router.post('/otp/verify', authLimiter, asyncHandler(verifyOtp));
router.post('/google', authLimiter, asyncHandler(googleLogin));
router.post('/admin-login', authLimiter, asyncHandler(adminLogin));
router.post('/deauthorize', asyncHandler(facebookDeauthorize));
router.post('/data-deletion', asyncHandler(facebookDataDeletion));
router.get('/data-deletion/status/:code', asyncHandler(facebookDataDeletionStatus));
router.get('/me', asyncHandler(protect), asyncHandler(getMe));
router.put('/profile', asyncHandler(protect), asyncHandler(updateProfile));
router.put('/password', asyncHandler(protect), asyncHandler(updatePassword));

module.exports = router;
