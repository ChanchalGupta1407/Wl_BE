const express = require('express');
const {
  createServiceLocation,
  getAllServiceLocations,
  getActiveServiceLocations,
  updateServiceLocation,
  deleteServiceLocation,
} = require('../controllers/serviceLocationController');
const { protect, adminProtect } = require('../middlewares/auth');

const router = express.Router();

// Public routes
router.get('/active', getActiveServiceLocations);

// Admin routes
router.use(protect);
router.use(adminProtect);

router.post('/', createServiceLocation);
router.get('/all', getAllServiceLocations);
router.put('/:id', updateServiceLocation);
router.delete('/:id', deleteServiceLocation);

module.exports = router;
