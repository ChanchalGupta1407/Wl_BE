const express = require("express");
const multer = require("multer");
const { uploadFileToS3 } = require("../utils/s3Uploader");
const auth = require("../middlewares/auth");
const router = express.Router();
const MasterData = require("../models/masterData");
const Entity = require("../models/entity");

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowedImageTypes = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
  ];
  const allowedDocTypes = [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ];

  if (
    allowedImageTypes.includes(file.mimetype) ||
    allowedDocTypes.includes(file.mimetype)
  ) {
    cb(null, true);
  } else {
    cb(
      new Error(
        "Invalid file format. Only JPEG, JPG, PNG for images and PDF/DOC/DOCX for documents are allowed.",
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

router.post(
  "/upload-document",
  auth,
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, message: err.message });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const { amenityId, spaceTypeId, id, type } = req.body;
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          message: "No file provided",
        });
      }
      const fileUrl = await uploadFileToS3(file);

      let entityType = "document";
      let entityId = id;
      let updateResult = null;
      if (amenityId) {
        entityType = "amenity";
        entityId = amenityId;
        const existingAmenity = await MasterData.findOne({
          _id: amenityId,
          type: "Amenity",
        });
        if (!existingAmenity) {
          return res.status(404).json({
            success: false,
            message: "Amenity not found with the provided ID",
          });
        }

        updateResult = await MasterData.findByIdAndUpdate(
          amenityId,
          { icon: fileUrl },
          { new: true },
        );
      } else if (spaceTypeId) {
        entityType = "spaceType";
        entityId = spaceTypeId;
        const existingSpace = await MasterData.findOne({
          _id: spaceTypeId,
          type: "SpaceType",
        });
        if (!existingSpace) {
          return res.status(404).json({
            success: false,
            message: "Space type not found with the provided ID",
          });
        }

        updateResult = await MasterData.findByIdAndUpdate(
          spaceTypeId,
          { icon: fileUrl },
          { new: true },
        );
      } else if (id && type === "gst_certificate") {
        entityType = "gst";
        entityId = id;
        const existingEntity = await Entity.findById(id);
        if (!existingEntity) {
          return res.status(404).json({
            success: false,
            message: "Entity not found with the provided ID",
          });
        }

        updateResult = await Entity.findByIdAndUpdate(
          id,
          { gst_certificate_url: fileUrl },
          { new: true },
        );
      } else {
        return res.status(400).json({
          success: false,
          message:
            "Invalid upload parameters. Provide amenityId, spaceTypeId, or id with type=gst_certificate",
        });
      }
      res.status(200).json({
        success: true,
        message: `${entityType === "gst" ? "GST certificate" : entityType + " image"} uploaded successfully`,
        data: {
          fileUrl: fileUrl,
          imageUrl: fileUrl,
          entityId: entityId,
          entityType: entityType,
          documentType: type || "image",
          ...(updateResult && { updatedRecord: updateResult }),
        },
        fileUrl: fileUrl,
        fileName: file.originalname,
        fileType: file.mimetype,
        fileSize: file.size,
      });
    } catch (error) {
      console.error("Upload error:", error);

      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          success: false,
          message: "File size exceeds 10MB limit",
        });
      }

      if (
        error.message.includes("Invalid file type") ||
        error.message.includes("Invalid file format")
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      res.status(500).json({
        success: false,
        message: "Internal server error during file upload: " + error.message,
      });
    }
  },
);

module.exports = router;
