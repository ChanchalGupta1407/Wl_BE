const express = require('express');
const { uploadStreamToS3 } = require('../utils/s3Uploader');
const { auth } = require('../middlewares/auth');
const router = express.Router();

const fileFilter = (mimetype) => {
  const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  const allowedDocTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  if (allowedImageTypes.includes(mimetype) || allowedDocTypes.includes(mimetype)) {
    return true;
  } else {
    return false;
  }
};

const MAX_IMAGE_SIZE_BYTES = 1 * 1024 * 1024;

router.post(
  '/upload-document',
  auth,
  async (req, res) => {
    try {
      if (!req.files || Object.keys(req.files).length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No files were uploaded.',
        });
      }

      const uploadedFile = req.files.file; // File input field is named 'file' from frontend
      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: 'No file found with the name "document".',
        });
      }

      const fileMimetype = uploadedFile.mimetype;
      if (!fileFilter(fileMimetype)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid file format. Only JPEG, JPG, PNG for images and PDF/DOC/DOCX for documents are allowed.',
        });
      }

      const isImage = fileMimetype.startsWith('image/');
      if (isImage && Number(uploadedFile.size || 0) > MAX_IMAGE_SIZE_BYTES) {
        return res.status(400).json({
          success: false,
          message: 'Image size must be 1 MB or less.',
        });
      }

      const fileName = `uploads/${Date.now()}-${Math.random().toString(36).substring(7)}`;
      
      // Upload original file
      const data = await uploadStreamToS3(uploadedFile.data, fileName, fileMimetype);
      
      let optimizedImageUrl = null;
      if (isImage) {
        try {
          // Upload optimized WebP version
          const optimizedData = await uploadStreamToS3(uploadedFile.data, fileName, fileMimetype, true);
          optimizedImageUrl = optimizedData.Location;
        } catch (optError) {
          console.error('Failed to upload optimized version:', optError);
          // Don't fail the whole request if optimization fails
        }
      }

      res.status(200).json({
        success: true,
        message: 'File uploaded successfully',
        data: {
          fileUrl: data.Location,
          imageUrl: data.Location, // Kept for backward compatibility
          optimizedImageUrl: optimizedImageUrl, // New field
          fileName: data.Key,
          fileType: fileMimetype,
          fileSize: uploadedFile.size,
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
