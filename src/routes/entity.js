const express = require('express');
const router = express.Router();

const { validateObjectId, validateEntityId } = require('../middlewares/validators');

const {
  addEntity,
  getEntityById,
  addRemoveAmenity,
  addRemoveSpaceType,
  updateProfile,
  updateEntityTiming,
  updateKitchenStatus,
  approveRejectEntity,
  deleteEntity,
  entityVerification,
  getAllEntitiesForAdmin,
  generateEntityQRCode,
  downloadEntityQRCode,
  getEntityProfile,
  createOnboardingPaymentOrder,
  verifyOnboardingPayment,
  waiveOnboardingPayment,
  updateOnboardingFee,
  generateOnboardingPaymentLink,
  getOnboardingPaymentDetailsViaToken,
  createOnboardingPaymentOrderViaToken,
  verifyOnboardingPaymentViaToken,
} = require('../controllers/entity');

// ------------------- Entity Management Routes ------------------- //

// Add new entity (only for admins or authorized users)
/**
 * @swagger
 * tags:
 *   name: Entity Management
 *   description: API for managing entities (restaurants/venues)
 */

/**
 * @swagger
 * /entities:
 *   post:
 *     summary: Add a new entity
 *     tags: [Entity Management]
 *     description: Creates a new entity. This endpoint is typically for admins or authorized users.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Entity'
 *           examples:
 *             newEntity:
 *               value:
 *                 name: "New Restaurant"
 *                 email: "contact@newrestaurant.com"
 *                 contact_no: "+919876543210"
 *                 owner: "60d0fe4f5311236168a109c0"
 *                 address: "60d0fe4f5311236168a109c1"
 *                 opening_time: "09:00"
 *                 closing_time: "22:00"
 *                 allowIndividualBooking: true
 *     responses:
 *       201:
 *         description: Entity created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "New Restaurant"
 *                   email: "contact@newrestaurant.com"
 *                   contact_no: "+919876543210"
 *                   owner: "60d0fe4f5311236168a109c1"
 *                   address: "60d0fe4f5311236168a109c2"
 *                   opening_time: "09:00"
 *                   closing_time: "22:00"
 *                   allowIndividualBooking: true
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
 *                   message: "Missing required fields: name, email, contact_no, owner, address"
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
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
 *                   message: Forbidden - You do not have permission to create entities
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
 *           fetch('/api/entities', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "New Restaurant",
 *               email: "contact@newrestaurant.com",
 *               contact_no: "+919876543210",
 *               owner: "60d0fe4f5311236168a109c1",
 *               address: "60d0fe4f5311236168a109c2",
 *               opening_time: "09:00",
 *               closing_time: "22:00",
 *               allowIndividualBooking: true
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/entities" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "New Restaurant", "email": "contact@newrestaurant.com", "contact_no": "+919876543210", "owner": "60d0fe4f5311236168a109c1", "address": "60d0fe4f5311236168a109c2", "opening_time": "09:00", "closing_time": "22:00", "allowIndividualBooking": true}'
 *       - lang: "cURL (Error - Missing Fields)"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/entities" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "New Restaurant"}'
 * */
router.post('/entity', addEntity);

// Reusable validator for restaurant entity IDs
const validateRestaurantId = validateEntityId('entityId', 'entity');

// Admin: get all entities

/**
 * @swagger
 * /admin/entities:
 *   get:
 *     summary: Get all entities for admin
 *     tags: [Entity Management]
 *     description: Retrieves a list of all entities, intended for administrative use.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of entities.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     name: "Restaurant A"
 *                     email: "rest.a@example.com"
 *                     status: "Approved"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Cafe B"
 *                     email: "cafe.b@example.com"
 *                     status: "Pending"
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
 *           fetch('/api/admin/entities', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/entities" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 *       - lang: "cURL (Error - Forbidden)"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/entities" -H 'Authorization: Bearer NON_ADMIN_JWT_TOKEN'
 *           # Expected 403 Forbidden: {"success":false,"message":"Forbidden - Only administrators can access this resource"}
 * */
router.get('/admin/entities', getAllEntitiesForAdmin);

/**
 * @swagger
 * /admin/entities/{entityId}:
 *   get:
 *     summary: Get entity by ID for admin
 *     tags: [Entity Management]
 *     description: Retrieves details of a specific entity by its ID, intended for administrative use.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve.
 *     responses:
 *       200:
 *         description: Entity details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Restaurant A"
 *                   email: "rest.a@example.com"
 *                   status: "Approved"
 *                   address: "123 Main St, City"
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
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/admin/entities/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/entities/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 *       - lang: "cURL (Error - Not Found)"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/entities/non_existent_id" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 *           # Expected 404 Not Found: {"success":false,"message":"Entity not found"}
 * */
router.get('/admin/entities/:entityId', validateRestaurantId, getEntityById);

/**
 * @swagger
 * /entities/{entityId}/qrcode:
 *   get:
 *     summary: Generate QR code for an entity
 *     tags: [Entity Management]
 *     description: Generates a QR code for a specific entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to generate QR code for.
 *     responses:
 *       200:
 *         description: QR code generated successfully.
 *         content:
 *           image/png:
 *             schema:
 *               type: string
 *               format: binary
 *             examples:
 *               success:
 *                 value: "Binary image data of the QR code"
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
 *                   message: Forbidden - You do not have permission to generate QR codes for this entity
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0/qrcode', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.blob())
 *           .then(blob => {
 *             const url = URL.createObjectURL(blob);
 *             const img = document.createElement('img');
 *             img.src = url;
 *             document.body.appendChild(img);
 *           });
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/qrcode" -H 'Authorization: Bearer YOUR_JWT_TOKEN' -o entity_qrcode.png
 * */
router.get('/entities/:entityId/qrcode', validateRestaurantId, generateEntityQRCode);

/**
 * @swagger
 * /entities/{entityId}/qrcode/download:
 *   get:
 *     summary: Download Entity QR Code
 *     tags: [Entity Management]
 *     description: Downloads the QR code for a specific entity as a PNG image.
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to download QR code for.
 *     responses:
 *       200:
 *         description: QR code image downloaded successfully.
 *         content:
 *           image/png:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: Entity not found.
 *       500:
 *         description: Internal server error.
 */
router.get('/entities/:entityId/qrcode/download', validateRestaurantId, downloadEntityQRCode);

/**
 * @swagger
 * /admin/entity/status/{entityId}:
 *   put:
 *     summary: Approve or reject entity (Admin only)
 *     tags: [Entity Management]
 *     description: Allows an admin to approve or reject an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to approve or reject.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [Approved, Rejected]
 *                 example: Approved
 *     responses:
 *       200:
 *         description: Entity status updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Restaurant A"
 *                   status: "Approved"
 *       400:
 *         description: Bad Request - Invalid status.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidStatus:
 *                 value:
 *                   success: false
 *                   message: Invalid status provided. Must be 'Approved' or 'Rejected'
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
 *                   message: Forbidden - Only administrators can change entity status
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/admin/entity/status/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               status: "Approved"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Approve)"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/entity/status/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"status": "Approved"}'
 *       - lang: "cURL (Reject)"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/entity/status/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"status": "Rejected"}'
 * */
router.put('/admin/entity/status/:entityId', validateRestaurantId, approveRejectEntity);

// ------------------- Onboarding Payment Routes ------------------- //

/**
 * @swagger
 * /entity/{entityId}/onboarding-payment/create:
 *   post:
 *     summary: Create onboarding payment order
 *     tags: [Entity Management]
 *     description: Creates a Razorpay order for the entity's onboarding fee (₹1000).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID of the entity
 *     responses:
 *       200:
 *         description: Payment order created successfully
 *       400:
 *         description: Payment already completed or waived
 *       404:
 *         description: Entity not found
 */
router.post(
  '/entity/:entityId/onboarding-payment/create',
  validateRestaurantId,
  createOnboardingPaymentOrder,
);

/**
 * @swagger
 * /entity/{entityId}/onboarding-payment/verify:
 *   post:
 *     summary: Verify onboarding payment
 *     tags: [Entity Management]
 *     description: Verifies Razorpay payment signature and updates onboarding payment status.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID of the entity
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [orderId, paymentId, signature]
 *             properties:
 *               orderId: { type: string }
 *               paymentId: { type: string }
 *               signature: { type: string }
 *     responses:
 *       200:
 *         description: Payment verified successfully
 *       400:
 *         description: Invalid payment signature or order mismatch
 *       404:
 *         description: Entity not found
 */
router.post(
  '/entity/:entityId/onboarding-payment/verify',
  validateRestaurantId,
  verifyOnboardingPayment,
);

/**
 * @swagger
 * /admin/entity/{entityId}/onboarding-payment/waive:
 *   post:
 *     summary: Waive onboarding payment (Admin only)
 *     tags: [Entity Management]
 *     description: Admin can waive the onboarding fee for an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *         description: ID of the entity
 *     responses:
 *       200:
 *         description: Payment waived successfully
 *       400:
 *         description: Payment already completed
 *       403:
 *         description: Admin only
 *       404:
 *         description: Entity not found
 */
router.post(
  '/admin/entity/:entityId/onboarding-payment/waive',
  validateRestaurantId,
  waiveOnboardingPayment,
);

/**
 * @swagger
 * /admin/entity/{entityId}/onboarding-fee:
 *   put:
 *     summary: Update onboarding fee (Admin only)
 *     tags: [Entity Management]
 *     description: Admin can update the onboarding fee amount.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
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
 *               amount: { type: number }
 *     responses:
 *       200:
 *         description: Fee updated
 */
router.put(
  '/admin/entity/:entityId/onboarding-fee',
  validateRestaurantId,
  updateOnboardingFee,
);

/**
 * @swagger
 * /admin/entity/{entityId}/onboarding-payment/link:
 *   post:
 *     summary: Generate Payment Link (Admin only)
 *     tags: [Entity Management]
 *     description: Admin can generate a payment link.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Link generated
 */
router.post(
  '/admin/entity/:entityId/onboarding-payment/link',
  validateRestaurantId,
  generateOnboardingPaymentLink,
);

/**
 * @swagger
 * /entity/{entityId}/onboarding-payment/link:
 *   post:
 *     summary: Generate a 1-time payment link for onboarding fee
 *     tags: [Entity]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Link generated
 */
router.post(
  '/entity/:entityId/onboarding-payment/link',
  validateRestaurantId,
  generateOnboardingPaymentLink,
);

/**
 * @swagger
 * /admin/entity/{entityId}:
 *   delete:
 *     summary: Delete an entity (Admin only)
 *     tags: [Entity Management]
 *     description: Deletes an entity by its ID. This is typically a soft delete.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to delete.
 *     responses:
 *       200:
 *         description: Entity deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Entity deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Entity deleted successfully"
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
 *                   message: Forbidden - Only administrators can delete entities
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/admin/entity/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/admin/entity/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.delete('/admin/entity/:entityId', validateRestaurantId, deleteEntity);

/**
 * @swagger
 * /entities/{entityId}/profile:
 *   put:
 *     summary: Update entity profile
 *     tags: [Entity Management]
 *     description: Updates the profile details of an entity, excluding amenities and space types.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Updated Restaurant Name" }
 *               email: { type: string, format: email, example: "updated@newrestaurant.com" }
 *               contact_no: { type: string, example: "+919988776655" }
 *               # Add other updatable profile fields here
 *     responses:
 *       200:
 *         description: Entity profile updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Updated Restaurant Name"
 *                   email: "updated@newrestaurant.com"
 *                   contact_no: "+919988776655"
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
 *                   message: Invalid email format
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
 *                   message: Forbidden - You do not have permission to update this entity's profile
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0/profile', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Updated Restaurant Name",
 *               email: "updated@newrestaurant.com"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/profile" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "Updated Restaurant Name", "email": "updated@newrestaurant.com"}'
 *       - lang: "cURL (Error - Forbidden)"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/profile" -H 'Content-Type: application/json' -H 'Authorization: Bearer ANOTHER_USERS_JWT_TOKEN' -d '{"name": "Updated Restaurant Name"}'
 *           # Expected 403 Forbidden: {"success":false,"message":"Forbidden - You do not have permission to update this entity's profile"}
 * */
router.put('/entities/:entityId/profile', validateRestaurantId, updateProfile);

/**
 * @swagger
 * /entities/{entityId}/profile:
 *   get:
 *     summary: Get entity profile (Protected)
 *     tags: [Entity Management]
 *     description: Retrieves full profile details of an entity, including sensitive information like bank details.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve.
 *     responses:
 *       200:
 *         description: Entity profile details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Entity not found
 */
router.get('/entities/:entityId/profile', validateRestaurantId, getEntityProfile);

/**
 * @swagger
 * /entities/{entityId}/timing:
 *   put:
 *     summary: Update entity timing
 *     tags: [Entity Management]
 *     description: Updates the opening and closing times or weekly availability of an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               opening_time: { type: string, example: "08:00" }
 *               closing_time: { type: string, example: "23:00" }
 *               weeklyAvailability:
 *                 type: object
 *                 patternProperties:
 *                   "^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$":
 *                     type: object
 *                     properties:
 *                       open: { type: string, example: "09:00" }
 *                       close: { type: string, example: "18:00" }
 *                       status: { type: string, example: "Open" }
 *     responses:
 *       200:
 *         description: Entity timing updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Restaurant A"
 *                   opening_time: "08:00"
 *                   closing_time: "23:00"
 *                   weeklyAvailability:
 *                     Monday:
 *                       open: "09:00"
 *                       close: "18:00"
 *                       status: "Open"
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
 *                   message: Invalid time format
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
 *                   message: Forbidden - You do not have permission to update this entity's timing
 *       404:
 *         description: Entity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0/timing', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               opening_time: "08:00",
 *               closing_time: "23:00",
 *               weeklyAvailability: {
 *                 Monday: { open: "09:00", close: "18:00", status: "Open" }
 *               }
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/timing" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"opening_time": "08:00", "closing_time": "23:00", "weeklyAvailability": {"Monday": {"open": "09:00", "close": "18:00", "status": "Open"}}}'
 * */
router.put('/entities/:entityId/timing', validateRestaurantId, updateEntityTiming);

/**
 * @swagger
 * /entities/{entityId}/kitchen-status:
 *   put:
 *     summary: Update kitchen status
 *     tags: [Entity Management]
 *     description: Updates the kitchen status of an entity to either normal or busy.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [normal, busy]
 *     responses:
 *       200:
 *         description: Kitchen status updated successfully.
 *       400:
 *         description: Invalid kitchen status.
 *       404:
 *         description: Entity not found.
 */
router.put('/entities/:entityId/kitchen-status', validateRestaurantId, updateKitchenStatus);

/**
 * @swagger
 * /entities/{entityId}/amenities/{amenityId}:
 *   put:
 *     summary: Add or remove an amenity from an entity
 *     tags: [Entity Management]
 *     description: Adds or removes a specific amenity from an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity.
 *       - in: path
 *         name: amenityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the amenity to add or remove.
 *     responses:
 *       200:
 *         description: Amenity updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Restaurant A"
 *                   amenities: ["60d0fe4f5311236168a109c1"]
 *       400:
 *         description: Bad Request - Invalid IDs.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidEntityId:
 *                 value:
 *                   success: false
 *                   message: Invalid Restaurant ID
 *               InvalidAmenityId:
 *                 value:
 *                   success: false
 *                   message: Invalid Amenity ID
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
 *                   message: Forbidden - You do not have permission to update amenities for this entity
 *       404:
 *         description: Entity or Amenity not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               EntityNotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
 *               AmenityNotFound:
 *                 value:
 *                   success: false
 *                   message: Amenity not found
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0/amenities/60d0fe4f5311236168a109c1', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/amenities/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.put(
  '/entities/:entityId/amenities/:amenityId',
  [
    validateObjectId('entityId', 'Invalid Restaurant ID'),
    validateObjectId('amenityId', 'Invalid Amenity ID'),
  ],
  addRemoveAmenity,
);

/**
 * @swagger
 * /entities/{entityId}/spacetypes/{spaceTypeId}:
 *   put:
 *     summary: Add or remove a space type from an entity
 *     tags: [Entity Management]
 *     description: Adds or removes a specific space type from an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity.
 *       - in: path
 *         name: spaceTypeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the space type to add or remove.
 *     responses:
 *       200:
 *         description: Space type updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Restaurant A"
 *                   space_types: ["60d0fe4f5311236168a109c1"]
 *       400:
 *         description: Bad Request - Invalid IDs.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidEntityId:
 *                 value:
 *                   success: false
 *                   message: Invalid Restaurant ID
 *               InvalidSpaceTypeId:
 *                 value:
 *                   success: false
 *                   message: Invalid Space Type ID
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
 *                   message: Forbidden - You do not have permission to update space types for this entity
 *       404:
 *         description: Entity or Space Type not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               EntityNotFound:
 *                 value:
 *                   success: false
 *                   message: Entity not found
 *               SpaceTypeNotFound:
 *                 value:
 *                   success: false
 *                   message: Space Type not found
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0/spacetypes/60d0fe4f5311236168a109c1', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/entities/60d0fe4f5311236168a109c0/spacetypes/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.put(
  '/entities/:entityId/spacetypes/:spaceTypeId',
  [
    validateObjectId('entityId', 'Invalid Restaurant ID'),
    validateObjectId('spaceTypeId', 'Invalid Space Type ID'),
  ],
  addRemoveSpaceType,
);

/**
 * @swagger
 * /entity-verification:
 *   post:
 *     summary: Upload and verify entity documents (amenities, space types, GST)
 *     tags: [Entity Management]
 *     description: Allows an entity to upload documents for amenities, space types, and GST for verification.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               entityId:
 *                 type: string
 *                 description: ID of the entity being verified.
 *                 example: 60d0fe4f5311236168a109c0
 *               amenityImages:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Array of image files for amenities.
 *               spaceTypeImages:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *                 description: Array of image files for space types.
 *               gstFile:
 *                 type: string
 *                 format: binary
 *                 description: PDF or image file for GST.
 *               gstNumber:
 *                 type: string
 *                 description: GST number associated with the gstFile.
 *                 example: 22AAAAA0000A1Z5
 *     responses:
 *       200:
 *         description: Documents uploaded and submitted for verification successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Documents submitted for verification" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Documents submitted for verification"
 *       400:
 *         description: Bad Request - Invalid input or missing files.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFiles:
 *                 value:
 *                   success: false
 *                   message: Missing required files for verification
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid entity ID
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
 *                   message: Forbidden - You do not have permission to verify this entity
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
 *           const formData = new FormData();
 *           formData.append('entityId', '60d0fe4f5311236168a109c0');
 *           // Assuming amenityImages and spaceTypeImages are File objects
 *           // formData.append('amenityImages', amenityImageFile1);
 *           // formData.append('amenityImages', amenityImageFile2);
 *           // formData.append('spaceTypeImages', spaceTypeImageFile1);
 *           // formData.append('gstFile', gstPdfFile);
 *           formData.append('gstNumber', '22AAAAA0000A1Z5');
 *
 *           fetch('/api/entity-verification', {
 *             method: 'POST',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: formData
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/entity-verification" -H 'Authorization: Bearer YOUR_JWT_TOKEN' -F 'entityId=60d0fe4f5311236168a109c0' -F 'amenityImages=@/path/to/amenity1.jpg' -F 'amenityImages=@/path/to/amenity2.jpg' -F 'spaceTypeImages=@/path/to/spacetype1.png' -F 'gstFile=@/path/to/gst.pdf' -F 'gstNumber=22AAAAA0000A1Z5'
 * */
router.post('/entity-verification', entityVerification);

// ------------------- Public Token-based Onboarding Payment Routes ------------------- //
router.get('/pay-onboarding/details', getOnboardingPaymentDetailsViaToken);
router.post('/pay-onboarding/order', createOnboardingPaymentOrderViaToken);
router.post('/pay-onboarding/verify', verifyOnboardingPaymentViaToken);

module.exports = router;
