const express = require('express');
const router = express.Router();

const {
  createPromoCode,
  deletePromoCode,
  updatePromoCode,
  getPromoCodesByEntity,
  getPromoCodes,
  validatePromoCode,
  validatePromoCodeForBooking,
  applyPromoCodeToBooking,
  clonePromoCode,
} = require('../controllers/promoCodesController');


/**
 * @swagger
 * tags:
 *   name: PromoCodes
 *   description: API for managing promo codes
 */

/**
 * @swagger
 * /api/promo-codes/createPromoCode:
 *   post:
 *     summary: Create a new promo code
 *     tags: [PromoCodes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreatePromoCodeRequest'
 *     responses:
 *       201:
 *         description: Created
 *       400:
 *         description: Bad Request
 *       409:
 *         description: Conflict — duplicate promo code
 */
/**
 * @swagger
 * /api/promo-codes:
 *   get:
 *     summary: Get all promo codes (optionally filtered by entity_id and is_active)
 *     tags: [PromoCodes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entity_id
 *         schema:
 *           type: string
 *         description: Filter by entity (also returns global promos)
 *       - in: query
 *         name: is_active
 *         schema:
 *           type: boolean
 *         description: Filter by active status
 *     responses:
 *       200:
 *         description: Promo codes list
 */
router.get('/', getPromoCodes);

router.post('/createPromoCode', createPromoCode);


/**
 * @swagger
 * /api/promo-codes/validatePromoCode:
 *   post:
 *     summary: Validate a promo code for an entity
 *     tags: [PromoCodes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ValidatePromoCodeRequest'
 *     responses:
 *       200:
 *         description: Valid
 *       400:
 *         description: Invalid/Expired/Overused
 *       404:
 *         description: Not Found
 */
router.post('/validatePromoCode', validatePromoCode);

/**
 * @swagger
 * /api/promo-codes/updatePromoCode/{id}:
 *   put:
 *     summary: Update a promo code
 *     tags: [PromoCodes]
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
 *             $ref: '#/components/schemas/UpdatePromoCodeRequest'
 *     responses:
 *       200:
 *         description: Updated
 */
router.put('/updatePromoCode/:id', updatePromoCode);

/**
 * @swagger
 * /api/promo-codes/deletePromoCode/{id}:
 *   delete:
 *     summary: Delete a promo code
 *     tags: [PromoCodes]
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
 *         description: Deleted
 */
router.delete('/deletePromoCode/:id', deletePromoCode);
/**
 * @swagger
 * /api/promo-codes/entity/{entityId}:
 *   get:
 *     summary: Get promo codes by entity
 *     tags: [PromoCodes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *         description: Entity ID
 *       - in: query
 *         name: is_active
 *         schema:
 *           type: boolean
 *         description: Filter by active/inactive promo codes
 *     responses:
 *       200:
 *         description: Promo codes fetched successfully
 *       400:
 *         description: Entity ID missing
 *       500:
 *         description: Server error
 */
router.get('/entity/:entityId', getPromoCodesByEntity);

/**
 * @swagger
 * /api/promo-codes/validateForBooking:
 *   post:
 *     summary: Validate a promo code for booking with specific constraints
 *     tags: [PromoCodes]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - code
 *               - user_id
 *             properties:
 *               code:
 *                 type: string
 *               entity_id:
 *                 type: string
 *               user_id:
 *                 type: string
 *               duration_hours:
 *                 type: number
 *               no_of_guests:
 *                 type: number
 *     responses:
 *       200:
 *         description: Valid
 *       400:
 *         description: Invalid/Expired/Constraints violated
 *       404:
 *         description: Not Found
 */
router.post('/validateForBooking', validatePromoCodeForBooking);

/**
 * @swagger
 * /api/promo-codes/applyToBooking:
 *   post:
 *     summary: Apply promo code to a booking (record usage)
 *     tags: [PromoCodes]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - promo_code_id
 *               - user_id
 *             properties:
 *               promo_code_id:
 *                 type: string
 *               user_id:
 *                 type: string
 *               booking_id:
 *                 type: string
 *     responses:
 *       200:
 *         description: Applied successfully
 *       404:
 *         description: Promo code not found
 */
router.post('/applyToBooking', applyPromoCodeToBooking);

/**
 * @swagger
 * /api/promo-codes/clone/{id}:
 *   post:
 *     summary: Clone an existing promo code with a new code name
 *     tags: [PromoCodes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Source promo code ID to clone
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - new_code
 *             properties:
 *               new_code:
 *                 type: string
 *                 description: New promo code name for the clone
 *     responses:
 *       201:
 *         description: Cloned
 *       409:
 *         description: Code already exists
 */
router.post('/clone/:id', clonePromoCode);

module.exports = router;

