const express = require('express');
const { validateMongooseId, validateEntityId } = require('../middlewares/validators');
const {
  getEntityManagerDashboardData,
  getAdminDashboardData,
  getReferralPartnerDashboardData,
  getProfessionalDashboardData,
} = require('../controllers/dashboard');
const authMiddleware = require('../middlewares/auth');

const dashboardRouter = express.Router();

// Dashboard routes with proper validation middleware
const validateVenueId = validateEntityId('entity_id', 'Invalid Restaurant ID', { from: 'user' });
const validateUserId = validateEntityId('user_id', 'Invalid User ID', { from: 'user' });

/**
 * @swagger
 * tags:
 *   name: Dashboard
 *   description: API for retrieving dashboard data based on user roles
 */

/**
 * @swagger
 * /dashboard/entity-manager:
 *   get:
 *     summary: Get Entity Manager Dashboard Data
 *     tags: [Dashboard]
 *     description: Retrieves dashboard data specific to an entity manager.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Entity Manager dashboard data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalBookings: { type: number, example: 150 }
 *                     pendingBookings: { type: number, example: 20 }
 *                     revenue: { type: number, example: 150000 }
 *                     # Add more specific properties as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalBookings: 150
 *                     pendingBookings: 20
 *                     revenue: 150000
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
 *         description: Forbidden (only entity managers can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only entity managers can access this resource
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
 *           fetch('/api/dashboard/entity-manager', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ENTITY_MANAGER_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/dashboard/entity-manager" -H 'Authorization: Bearer YOUR_ENTITY_MANAGER_JWT_TOKEN'
 * */
dashboardRouter.get(
  '/dashboard/entity-manager',
  authMiddleware.authorize('entity_manager'),
  validateVenueId,
  getEntityManagerDashboardData,
);

/**
 * @swagger
 * /dashboard/admin:
 *   get:
 *     summary: Get Admin Dashboard Data
 *     tags: [Dashboard]
 *     description: Retrieves dashboard data specific to an administrator.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Admin dashboard data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalUsers: { type: number, example: 1000 }
 *                     totalEntities: { type: number, example: 120 }
 *                     totalRevenue: { type: number, example: 500000 }
 *                     # Add more specific properties as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalUsers: 1000
 *                     totalEntities: 120
 *                     totalRevenue: 500000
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
 *         description: Forbidden (only admins can access)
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
 *           fetch('/api/dashboard/admin', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/dashboard/admin" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
dashboardRouter.get('/dashboard/admin', authMiddleware.authorize('admin'), getAdminDashboardData);

/**
 * @swagger
 * /dashboard/referral-partner:
 *   get:
 *     summary: Get Referral Partner Dashboard Data
 *     tags: [Dashboard]
 *     description: Retrieves dashboard data specific to a referral partner.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Referral Partner dashboard data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalReferrals: { type: number, example: 50 }
 *                     totalEarnings: { type: number, example: 5000 }
 *                     # Add more specific properties as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalReferrals: 50
 *                     totalEarnings: 5000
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
 *         description: Forbidden (only referral partners can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only referral partners can access this resource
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
 *           fetch('/api/dashboard/referral-partner', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_REFERRAL_PARTNER_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/dashboard/referral-partner" -H 'Authorization: Bearer YOUR_REFERRAL_PARTNER_JWT_TOKEN'
 * */
dashboardRouter.get(
  '/dashboard/referral-partner',
  authMiddleware.authorize('referral_partner'),
  validateUserId,
  getReferralPartnerDashboardData,
);

/**
 * @swagger
 * /dashboard/professional:
 *   get:
 *     summary: Get Professional Dashboard Data
 *     tags: [Dashboard]
 *     description: Retrieves dashboard data specific to a professional user.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Professional dashboard data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     totalBookings: { type: number, example: 10 }
 *                     upcomingBookings: { type: number, example: 3 }
 *                     # Add more specific properties as per actual implementation
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     totalBookings: 10
 *                     upcomingBookings: 3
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
 *         description: Forbidden (only professional users can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only professional users can access this resource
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
 *           fetch('/api/dashboard/professional', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_PROFESSIONAL_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/dashboard/professional" -H 'Authorization: Bearer YOUR_PROFESSIONAL_JWT_TOKEN'
 * */
dashboardRouter.get(
  '/dashboard/professional',
  authMiddleware.authorize('professional'),
  validateUserId,
  getProfessionalDashboardData,
);

module.exports = dashboardRouter;
