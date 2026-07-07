const express = require('express');
const {
  createServiceLocation,
  getAllServiceLocations,
  getActiveServiceLocations,
  updateServiceLocation,
  updateOnboardingCharge,
  deleteServiceLocation,
} = require('../controllers/serviceLocationController');
const { auth } = require('../middlewares/auth');
const { isAdmin } = require('../middlewares/adminAuth');

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Service Locations
 *   description: Service Location management (Cities/Zones)
 */

/**
 * @swagger
 * /api/service-locations/active:
 *   get:
 *     summary: Get all active service locations (Public)
 *     tags: [Service Locations]
 *     responses:
 *       200:
 *         description: List of active service locations
 */
router.get('/active', getActiveServiceLocations);

// Admin routes
router.use(auth);
router.use(isAdmin);

/**
 * @swagger
 * /api/service-locations/:
 *   post:
 *     summary: Create a new service location (Admin only)
 *     tags: [Service Locations]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *             properties:
 *               name:
 *                 type: string
 *               isActive:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Location created successfully
 */
router.post('/', createServiceLocation);

/**
 * @swagger
 * /api/service-locations/all:
 *   get:
 *     summary: Get all service locations including inactive (Admin only)
 *     tags: [Service Locations]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of all service locations
 */
router.get('/all', getAllServiceLocations);

/**
 * @swagger
 * /api/service-locations/{id}:
 *   put:
 *     summary: Update a service location (Admin only)
 *     tags: [Service Locations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               isActive:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Location updated successfully
 */
router.put('/:id', updateServiceLocation);

/**
 * @swagger
 * /api/service-locations/{id}:
 *   delete:
 *     summary: Delete a service location (Admin only)
 *     tags: [Service Locations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Location deleted successfully
 */
router.delete('/:id', deleteServiceLocation);

/**
 * @swagger
 * /api/service-locations/{id}/onboarding-charge:
 *   put:
 *     summary: Update city-specific onboarding charge (Admin only)
 *     tags: [Service Locations]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               onboardingCharge:
 *                 type: number
 *                 example: 1000
 *     responses:
 *       200:
 *         description: Onboarding charge updated successfully
 */
router.put('/:id/onboarding-charge', updateOnboardingCharge);

module.exports = router;
