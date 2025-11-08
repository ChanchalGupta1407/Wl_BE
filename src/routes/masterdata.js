const express = require('express');
const {
  createMasterData,
  getMasterDataById,
  updateMasterData,
  deleteMasterData,
} = require('../controllers/masterData');

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Master Data
 *   description: API for managing master data (e.g., amenities, space types)
 */

/**
 * @swagger
 * /masterdata:
 *   post:
 *     summary: Create new master data entry
 *     tags: [Master Data]
 *     description: Creates a new master data entry.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - type
 *               - value
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [Category, Cuisine, Amenity, SpaceType, TableType, SubscriptionPlan, FeedbackType, Highlight]
 *                 example: Amenity
 *               value:
 *                 type: string
 *                 example: Swimming Pool
 *               description:
 *                 type: string
 *                 example: A large swimming pool for guests.
 *               icon:
 *                 type: string
 *                 example: pool-icon.png
 *               isActive:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       201:
 *         description: Master data entry created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MasterData'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   type: "Amenity"
 *                   value: "Swimming Pool"
 *                   description: "A large swimming pool for guests."
 *                   icon: "pool-icon.png"
 *                   isActive: true
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: "Missing required fields: type, value"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid master data type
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to create master data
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
 *           fetch('/api/masterdata', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               type: "Amenity",
 *               value: "Swimming Pool",
 *               description: "A large swimming pool for guests."
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X POST "http://localhost:3000/api/masterdata" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"type": "Amenity", "value": "Swimming Pool", "description": "A large swimming pool for guests."}'
 * */
router
  .route('/masterdata')
  .post(createMasterData);
  // .get(getMasterData); // This route is already documented in common.js

/**
 * @swagger
 * /masterdata/{id}:
 *   get:
 *     summary: Get master data by ID
 *     tags: [Master Data]
 *     description: Retrieves a single master data entry by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the master data entry to retrieve.
 *     responses:
 *       200:
 *         description: Master data entry details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MasterData'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   type: "Amenity"
 *                   value: "Swimming Pool"
 *                   description: "A large swimming pool for guests."
 *                   icon: "pool-icon.png"
 *                   isActive: true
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to access this resource
 *       404:
 *         description: Master data entry not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Master data entry not found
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
 *           fetch('/api/masterdata/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/masterdata/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 *   put:
 *     summary: Update master data entry
 *     tags: [Master Data]
 *     description: Updates an existing master data entry by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the master data entry to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [Category, Cuisine, Amenity, SpaceType, TableType, SubscriptionPlan, FeedbackType, Highlight]
 *                 example: Amenity
 *               value:
 *                 type: string
 *                 example: Updated Swimming Pool
 *               description:
 *                 type: string
 *                 example: A newly renovated swimming pool.
 *               icon:
 *                 type: string
 *                 example: new-pool-icon.png
 *               isActive:
 *                 type: boolean
 *                 example: false
 *     responses:
 *       200:
 *         description: Master data entry updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MasterData'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   type: "Amenity"
 *                   value: "Updated Swimming Pool"
 *                   description: "A newly renovated swimming pool."
 *                   icon: "new-pool-icon.png"
 *                   isActive: false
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
 *                   message: Invalid value for master data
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to update master data
 *       404:
 *         description: Master data entry not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Master data entry not found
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
 *           fetch('/api/masterdata/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               value: "Updated Swimming Pool",
 *               isActive: false
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/masterdata/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"value": "Updated Swimming Pool", "isActive": false}'
 *   delete:
 *     summary: Delete master data entry
 *     tags: [Master Data]
 *     description: Deletes a master data entry by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the master data entry to delete.
 *     responses:
 *       200:
 *         description: Master data entry deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Master data entry deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Master data entry deleted successfully"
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - You do not have permission to delete master data
 *       404:
 *         description: Master data entry not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Master data entry not found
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
 *           fetch('/api/masterdata/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X DELETE "http://localhost:3000/api/masterdata/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router
  .route('/masterdata/:id')
  .get(getMasterDataById)
  .put(updateMasterData)
  .delete(deleteMasterData);

module.exports = router;
