const express = require('express');
const router = express.Router();
const { auth } = require('../middlewares/auth');
const {
  getShiftTemplates,
  createShiftTemplate,
  deleteShiftTemplate,
} = require('../controllers/shiftTemplateController');

// All routes require authentication
router.use(auth);

router.route('/').get(getShiftTemplates).post(createShiftTemplate);
router.route('/:id').delete(deleteShiftTemplate);

module.exports = router;
