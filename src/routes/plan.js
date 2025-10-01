const express = require('express');
const router = express.Router();
const planController = require('../controllers/planController');
const { isAdmin } = require('../middlewares/adminAuth'); // Assuming adminAuth middleware exists

// Admin routes for managing plans
router.route('/admin/plans')
    .post(isAdmin, planController.createPlan)
    .get(isAdmin, planController.getPlans);

router.route('/admin/plans/:id')
    .get(isAdmin, planController.getPlanById)
    .put(isAdmin, planController.updatePlan)
    .delete(isAdmin, planController.deletePlan);

module.exports = router;
