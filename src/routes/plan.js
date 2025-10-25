const express = require('express');
const router = express.Router();
const {
  createPlan,
  getPlans,  // Changed from getAllPlans
  getPlanById,
  updatePlan,
  deletePlan,
} = require('../controllers/planController');
const { isAdmin } = require('../middlewares/adminAuth');

// Admin routes for managing plans
router
  .route('/admin/plans')
  .post(isAdmin, createPlan)
  .get(isAdmin, getPlans);  // Changed from getAllPlans

router
  .route('/admin/plans/:id')
  .get(isAdmin, getPlanById)
  .put(isAdmin, updatePlan)
  .delete(isAdmin, deletePlan);

module.exports = router;
