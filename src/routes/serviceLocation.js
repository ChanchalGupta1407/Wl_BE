const express = require('express');
const {
  createServiceLocation,
  getAllServiceLocations,
  getActiveServiceLocations,
  updateServiceLocation,
  deleteServiceLocation,
} = require('../controllers/serviceLocationController');
const { auth } = require('../middlewares/auth');
const { isAdmin } = require('../middlewares/adminAuth');

const router = express.Router();

// Public routes
router.get('/active', getActiveServiceLocations);

// Admin routes
router.use(auth);
router.use(isAdmin);

router.post('/', createServiceLocation);
router.get('/all', getAllServiceLocations);
router.put('/:id', updateServiceLocation);
router.delete('/:id', deleteServiceLocation);

module.exports = router;
