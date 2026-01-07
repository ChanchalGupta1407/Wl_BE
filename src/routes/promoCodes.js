
const express = require('express');
const router = express.Router();

const {
  createPromoCode,
  deletePromoCode,
  updatePromoCode,
  getPromoCodesByEntity,
  validatePromoCode,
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

module.exports = router;
