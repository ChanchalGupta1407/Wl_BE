const express = require("express");
const multer = require("multer");
const { uploadFileToS3 } = require("../utils/s3Uploader");

const router = express.Router();
const storage = multer.memoryStorage();
const upload = multer({ storage });

router.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const fileUrl = await uploadFileToS3(req.file);
    res.json({ message: "File uploaded successfully!", url: fileUrl });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "File upload failed" });
  }
});

module.exports = router;