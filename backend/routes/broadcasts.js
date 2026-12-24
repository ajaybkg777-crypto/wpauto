const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { 
  getBroadcasts, 
  getBroadcast, 
  createBroadcast, 
  uploadBroadcastMedia,
  updateBroadcast, 
  deleteBroadcast,
  startBroadcast,
  resumeBroadcast,
  getBroadcastStats
} = require('../controllers/broadcastController');
const { protect, attachSchoolId, checkSubscription } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const broadcastDir = path.join(__dirname, '..', 'uploads', 'broadcasts');
fs.mkdirSync(broadcastDir, { recursive: true });

const mediaStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, broadcastDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${req.schoolId}-${Date.now()}${ext}`);
  }
});

const mediaUpload = multer({
  storage: mediaStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedDocumentTypes = new Set([
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'text/csv'
    ]);
    const imageExts = new Set(['.jpg', '.jpeg', '.png', '.webp']);
    const videoExts = new Set(['.mp4', '.3gp', '.3gpp']);
    const documentExts = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.csv']);
    const allowed = file.mimetype.startsWith('image/')
      || file.mimetype.startsWith('video/')
      || allowedDocumentTypes.has(file.mimetype)
      || imageExts.has(ext)
      || videoExts.has(ext)
      || documentExts.has(ext);

    if (!allowed) {
      return cb(new Error('Only image, video, or document files are allowed'));
    }
    cb(null, true);
  }
});

router.use(asyncHandler(protect));
router.use(attachSchoolId);
router.use(checkSubscription('basic'));

const handleMediaUpload = (fieldName) => (req, res, next) => {
  mediaUpload.single(fieldName)(req, res, (error) => {
    if (!error) return next();

    return res.status(400).json({
      success: false,
      message: error.code === 'LIMIT_FILE_SIZE'
        ? 'Media file is too large. Videos must be 16MB or less; images/documents must be 25MB or less.'
        : error.message || 'Media upload failed'
    });
  });
};

router.get('/stats', asyncHandler(getBroadcastStats));
router.post('/upload-media', handleMediaUpload('media'), asyncHandler(uploadBroadcastMedia));
router.post('/upload-image', handleMediaUpload('image'), asyncHandler(uploadBroadcastMedia));
router.get('/', asyncHandler(getBroadcasts));
router.get('/:id', asyncHandler(getBroadcast));
router.post('/', asyncHandler(createBroadcast));
router.put('/:id', asyncHandler(updateBroadcast));
router.delete('/:id', asyncHandler(deleteBroadcast));
router.post('/:id/start', asyncHandler(startBroadcast));
router.post('/:id/resume', asyncHandler(resumeBroadcast));

module.exports = router;
