const express = require('express');
const multer = require('multer');
const { uploadFileToS3 } = require('../utils/s3Uploader');

const router = express.Router();
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      console.error('No file received in request.');
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const fileUrl = await uploadFileToS3(req.file);

    res.json({ message: 'File uploaded successfully!', url: fileUrl });
  } catch (error) {
    console.error('Upload failed:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
