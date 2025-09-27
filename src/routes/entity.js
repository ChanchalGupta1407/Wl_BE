const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const upload = require('../middlewares/multerConfig');   // <-- add multer
const {
    addEntity, 
    getEntity, 
    getEntityById, 
    updateProfile,
    searchEntities,
    updateEntityTiming,
    getAllEntities,
    approveRejectEntity,
    deleteEntity,
    entityVerificaton 
} = require('../controllers/entity');

// Entity management routes
router.post('/entities', addEntity);
router.get('/entities/filter', getEntity);
router.get('/search-entities', searchEntities);
router.get('/admin/entities', auth, getAllEntities);
router.put('/admin/entity/status/:entityId', auth, approveRejectEntity);
router.delete('/admin/entity/:entityId', auth, deleteEntity);
router.get('/entity/:id', getEntityById);
router.put('/entities/:id/profile', updateProfile);

router.post(
  '/entity-verification',
  upload.array("files", 10),
  entityVerificaton
);

module.exports = router;
