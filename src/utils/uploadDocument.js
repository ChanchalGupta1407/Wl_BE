const express = require('express');
const multer = require('multer');
const { uploadFileToS3 } = require('../utils/s3Uploader');
const { auth } = require('../middlewares/auth');
const router = express.Router();
const MasterData = require('../models/masterData');
const Entity = require('../models/entity');

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const allowedDocTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  if (allowedImageTypes.includes(file.mimetype) || allowedDocTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error(
        'Invalid file format. Only JPEG, JPG, PNG for images and PDF/DOC/DOCX for documents are allowed.',
      ),
      false,
    );
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: fileFilter,
});

const multerErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File size exceeds 10MB limit',
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  } else if (err) {
    if (err.message.includes('Invalid file format')) {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }
    return next(err);
  }
  next();
};

router.post(
  '/upload-document',
  auth,
  upload.single('file'),
  multerErrorHandler,
  async (req, res) => {
    try {
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: 'No file provided',
        });
      }
      const fileUrl = await uploadFileToS3(file);

      res.status(200).json({
        success: true,
        message: 'File uploaded successfully',
        data: {
          fileUrl: fileUrl,
          imageUrl: fileUrl,
          fileName: file.originalname,
          fileType: file.mimetype,
          fileSize: file.size,
        },
      });
    } catch (error) {
      console.error('Upload error:', error);

      res.status(500).json({
        success: false,
        message: 'Internal server error during file upload: ' + error.message,
      });
    }
  },
);

module.exports = router;
