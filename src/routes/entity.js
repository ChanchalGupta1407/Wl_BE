const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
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

module.exports = router;
