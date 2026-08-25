const express = require('express');
const router = express.Router();
const {
  createPlan,
  getPlans, // Changed from getAllPlans
  getPlanById,
  updatePlan,
  deletePlan,
  getDayPassPlanTemplates,
  syncDayPassPlans,
} = require('../controllers/planController');
const { isAdmin } = require('../middlewares/adminAuth');

// Admin routes for managing plans
/**
 * @swagger
 * tags:
 *   name: Plan Management
 *   description: API for managing subscription plans (Admin only)
 */

/**
 * @swagger
 * /admin/plans:
 *   post:
 *     summary: Create a new subscription plan (Admin only)
 *     tags: [Plan Management]
 *     description: Allows an admin to create a new subscription plan.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Plan'
 *           examples:
 *             newPlan:
 *               value:
 *                 planId: "basic_individual_monthly"
 *                 name: "Basic Individual Monthly"
 *                 userType: "individual"
 *                 planPrice: 10.00
 *                 period: "month"
 *                 description: "Basic plan for individual users, billed monthly."
 *                 features: ["Access to basic features"]
 *                 isRecommended: false
 *                 displayColor: "#ADD8E6"
 *                 isActive: true
 *                 isCustomPricing: false
 *                 razorpay_plan_id: "plan_basic_monthly"
 *     responses:
 *       201:
 *         description: Plan created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Plan'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   planId: "basic_individual_monthly"
 *                   name: "Basic Individual Monthly"
 *                   userType: "individual"
 *                   planPrice: 10.00
 *                   period: "month"
 *                   description: "Basic plan for individual users, billed monthly."
 *                   features: ["Access to basic features"]
 *                   isRecommended: false
 *                   displayColor: "#ADD8E6"
 *                   isActive: true
 *                   isCustomPricing: false
 *                   razorpay_plan_id: "plan_basic_monthly"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or planId already exists.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid plan price
 *               PlanIdExists:
 *                 value:
 *                   success: false
 *                   message: Plan with this planId already exists
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can perform this action
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/admin/plans', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               planId: "basic_individual_monthly",
 *               name: "Basic Individual Monthly",
 *               userType: "individual",
 *               planPrice: 10.00,
 *               period: "month"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/admin/plans" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"planId": "basic_individual_monthly", "name": "Basic Individual Monthly", "userType": "individual", "planPrice": 10.00, "period": "month"}'
 *   get:
 *     summary: Get all subscription plans (Admin only)
 *     tags: [Plan Management]
 *     description: Retrieves a paginated list of subscription plans, optionally filtered by user type or a free-text search over the plan name and planId.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Page number (1-based).
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Number of plans per page.
 *       - in: query
 *         name: userType
 *         schema:
 *           type: string
 *           enum: [individual, entity, corporate]
 *         description: Restrict results to a single user type.
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Case-insensitive partial match against the plan name or planId.
 *     responses:
 *       200:
 *         description: A list of subscription plans.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Plan'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     planId: "basic_individual_monthly"
 *                     name: "Basic Individual Monthly"
 *                     userType: "individual"
 *                     planPrice: 10.00
 *                     period: "month"
 *                     description: "Basic plan for individual users, billed monthly."
 *                     features: ["Access to basic features"]
 *                     isRecommended: false
 *                     displayColor: "#ADD8E6"
 *                     isActive: true
 *                     isCustomPricing: false
 *                     razorpay_plan_id: "plan_basic_monthly"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     planId: "premium_entity_annual"
 *                     name: "Premium Entity Annual"
 *                     userType: "entity"
 *                     planPrice: 100.00
 *                     period: "year"
 *                     description: "Premium plan for entities, billed annually."
 *                     features: ["Access to all features"]
 *                     isRecommended: true
 *                     displayColor: "#FFD700"
 *                     isActive: true
 *                     isCustomPricing: false
 *                     razorpay_plan_id: "plan_premium_annual"
 *                     createdAt: "2025-10-01T10:00:00.000Z"
 *                     updatedAt: "2025-10-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can access this resource
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/admin/plans', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/plans" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 */
router.route('/admin/plans').post(isAdmin, createPlan).get(isAdmin, getPlans); // Changed from getAllPlans
router.get('/admin/plans/templates/day-pass', isAdmin, getDayPassPlanTemplates);
router.post('/admin/plans/sync-day-pass', isAdmin, syncDayPassPlans);

/**
 * @swagger
 * /admin/plans/{id}:
 *   get:
 *     summary: Get subscription plan by ID (Admin only)
 *     tags: [Plan Management]
 *     description: Retrieves a single subscription plan by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the plan to retrieve.
 *     responses:
 *       200:
 *         description: Plan details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Plan'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   planId: "basic_individual_monthly"
 *                   name: "Basic Individual Monthly"
 *                   userType: "individual"
 *                   planPrice: 10.00
 *                   period: "month"
 *                   description: "Basic plan for individual users, billed monthly."
 *                   features: ["Access to basic features"]
 *                   isRecommended: false
 *                   displayColor: "#ADD8E6"
 *                   isActive: true
 *                   isCustomPricing: false
 *                   razorpay_plan_id: "plan_basic_monthly"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can access this resource
 *       404:
 *         description: Plan not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Plan not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/admin/plans/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/plans/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 *   put:
 *     summary: Update subscription plan (Admin only)
 *     tags: [Plan Management]
 *     description: Updates an existing subscription plan by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the plan to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Updated Basic Individual Monthly" }
 *               planPrice: { type: number, format: float, example: 12.00 }
 *               isActive: { type: boolean, example: false }
 *     responses:
 *       200:
 *         description: Plan updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Plan'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   planId: "basic_individual_monthly"
 *                   name: "Updated Basic Individual Monthly"
 *                   userType: "individual"
 *                   planPrice: 12.00
 *                   period: "month"
 *                   description: "Basic plan for individual users, billed monthly."
 *                   features: ["Access to basic features"]
 *                   isRecommended: false
 *                   displayColor: "#ADD8E6"
 *                   isActive: false
 *                   isCustomPricing: false
 *                   razorpay_plan_id: "plan_basic_monthly"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid plan price
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can perform this action
 *       404:
 *         description: Plan not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Plan not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/admin/plans/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Updated Basic Individual Monthly",
 *               planPrice: 12.00,
 *               isActive: false
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/plans/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"name": "Updated Basic Individual Monthly", "planPrice": 12.00, "isActive": false}'
 *   delete:
 *     summary: Delete subscription plan (Admin only)
 *     tags: [Plan Management]
 *     description: Deletes a subscription plan by its ID. This is typically a soft delete.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the plan to delete.
 *     responses:
 *       200:
 *         description: Plan deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Plan deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Plan deleted successfully"
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Unauthorized:
 *                 value:
 *                   success: false
 *                   message: Unauthorized - No token provided or token is invalid
 *       403:
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can perform this action
 *       404:
 *         description: Plan not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Plan not found
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InternalServerError:
 *                 value:
 *                   success: false
 *                   message: Internal server error
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: |
 *           fetch('/api/admin/plans/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/admin/plans/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 */
router
  .route('/admin/plans/:id')
  .get(isAdmin, getPlanById)
  .put(isAdmin, updatePlan)
  .delete(isAdmin, deletePlan);

module.exports = router;
