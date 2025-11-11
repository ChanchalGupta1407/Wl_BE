const express = require('express');
const router = express.Router();
const {
  getAvailablePlans,
  createSubscription,
  getSubscriptionStatus,
  cancelSubscription,
  manuallyActivateSubscription,
  changeSubscription,
  verifySubscriptionPayment,
  getPaymentHistory,
} = require('../controllers/subscriptionController');
const { auth, authorize } = require('../middlewares/auth');
const { isAdmin } = require('../middlewares/adminAuth');

// @route   POST /api/v1/subscriptions/subscribe
// @desc    Initiate a new subscription
// @access  Private
/**
 * @swagger
 * tags:
 *   name: Subscription
 *   description: API for managing user subscriptions
 */

/**
 * @swagger
 * /subscriptions/subscribe:
 *   post:
 *     summary: Initiate a new subscription
 *     tags: [Subscription]
 *     description: Allows a user to initiate a new subscription to a plan.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - planId
 *               - subscriberId
 *               - subscriberType
 *             properties:
 *               planId:
 *                 type: string
 *                 description: ID of the plan to subscribe to.
 *                 example: 60d0fe4f5311236168a109c0
 *               subscriberId:
 *                 type: string
 *                 description: ID of the subscriber (User, Entity, or Organisation).
 *                 example: 60d0fe4f5311236168a109c1
 *               subscriberType:
 *                 type: string
 *                 enum: [User, Entity, Organisation]
 *                 description: Type of the subscriber.
 *                 example: User
 *     responses:
 *       201:
 *         description: Subscription initiated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Subscription initiated successfully" }
 *                 subscription:
 *                   $ref: '#/components/schemas/ActiveSubscription'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Subscription initiated successfully"
 *                   subscription:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     planId: "60d0fe4f5311236168a109c1"
 *                     subscriberId: "60d0fe4f5311236168a109c2"
 *                     subscriberType: "User"
 *                     status: "pending"
 *                     startDate: "2025-11-01T10:00:00.000Z"
 *                     endDate: "2026-11-01T10:00:00.000Z"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid input or already subscribed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid plan ID
 *               AlreadySubscribed:
 *                 value:
 *                   success: false
 *                   message: User is already subscribed to a plan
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
 *           fetch('/api/subscriptions/subscribe', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               planId: "60d0fe4f5311236168a109c0",
 *               subscriberId: "60d0fe4f5311236168a109c1",
 *               subscriberType: "User"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X POST \
 *             http://localhost:3000/api/subscriptions/subscribe \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN' \
 *             -d '{ \
 *                   "planId": "60d0fe4f5311236168a109c0", \
 *                   "subscriberId": "60d0fe4f5311236168a109c1", \
 *                   "subscriberType": "User" \
 *                 }'
 *       - lang: "cURL (Error - Already Subscribed)"
 *         source: |
 *           curl -X POST \
 *             http://localhost:3000/api/subscriptions/subscribe \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN' \
 *             -d '{ \
 *                   "planId": "60d0fe4f5311236168a109c0", \
 *                   "subscriberId": "60d0fe4f5311236168a109c1", \
 *                   "subscriberType": "User" \
 *                 }'
 *           # Expected 400 Bad Request: {"success":false,"message":"User is already subscribed to a plan"}
 * */
router.post('/subscribe', auth, createSubscription);

/**
 * @swagger
 * /subscriptions/verify-payment:
 *   post:
 *     summary: Verify subscription payment and activate subscription
 *     tags: [Subscription]
 *     description: Verifies the payment for a pending subscription and activates it upon success.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - subscriptionId
 *               - paymentDetails
 *             properties:
 *               subscriptionId:
 *                 type: string
 *                 description: ID of the subscription to verify payment for.
 *                 example: 60d0fe4f5311236168a109c0
 *               paymentDetails:
 *                 type: object
 *                 properties:
 *                   razorpay_order_id: { type: string, example: "order_abcdef123456" }
 *                   razorpay_payment_id: { type: string, example: "pay_ghijkl789012" }
 *                   razorpay_signature: { type: string, example: "some_razorpay_signature_string" }
 *                 description: Payment gateway specific details for verification.
 *     responses:
 *       200:
 *         description: Payment verified and subscription activated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Subscription activated successfully" }
 *                 subscription:
 *                   $ref: '#/components/schemas/ActiveSubscription'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Subscription activated successfully"
 *                   subscription:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     planId: "60d0fe4f5311236168a109c1"
 *                     subscriberId: "60d0fe4f5311236168a109c2"
 *                     subscriberType: "User"
 *                     status: "active"
 *                     startDate: "2025-11-01T10:00:00.000Z"
 *                     endDate: "2026-11-01T10:00:00.000Z"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Payment verification failed or invalid subscription.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               PaymentFailed:
 *                 value:
 *                   success: false
 *                   message: Payment verification failed
 *               InvalidSubscription:
 *                 value:
 *                   success: false
 *                   message: Invalid subscription ID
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
 *           fetch('/api/subscriptions/verify-payment', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               subscriptionId: "60d0fe4f5311236168a109c0",
 *               paymentDetails: {
 *                 razorpay_order_id: "order_abcdef123456",
 *                 razorpay_payment_id: "pay_ghijkl789012",
 *                 razorpay_signature: "some_razorpay_signature_string"
 *               }
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL (Success)"
 *         source: |
 *           curl -X POST \
 *             http://localhost:3000/api/subscriptions/verify-payment \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN' \
 *             -d '{ \
 *                   "subscriptionId": "60d0fe4f5311236168a109c0", \
 *                   "paymentDetails": { \
 *                     "razorpay_order_id": "order_abcdef123456", \
 *                     "razorpay_payment_id": "pay_ghijkl789012", \
 *                     "razorpay_signature": "some_razorpay_signature_string" \
 *                   } \
 *                 }'
 *       - lang: "cURL (Error - Payment Failed)"
 *         source: |
 *           curl -X POST \
 *             http://localhost:3000/api/subscriptions/verify-payment \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN' \
 *             -d '{ \
 *                   "subscriptionId": "60d0fe4f5311236168a109c0", \
 *                   "paymentDetails": { \
 *                     "razorpay_order_id": "order_abcdef123456", \
 *                     "razorpay_payment_id": "pay_ghijkl789012", \
 *                     "razorpay_signature": "invalid_signature" \
 *                   } \
 *                 }'
 *           # Expected 400 Bad Request: {"success":false,"message":"Payment verification failed"}
 * */
router.post('/verify-payment', auth, verifySubscriptionPayment);

/**
 * @swagger
 * /subscriptions/status:
 *   get:
 *     summary: Get current user/entity/org's subscription status
 *     tags: [Subscription]
 *     description: Retrieves the active subscription status for the authenticated user, entity, or organisation.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current subscription status.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 subscription:
 *                   $ref: '#/components/schemas/ActiveSubscription'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   subscription:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     planId: "60d0fe4f5311236168a109c1"
 *                     subscriberId: "60d0fe4f5311236168a109c2"
 *                     subscriberType: "User"
 *                     status: "active"
 *                     startDate: "2025-11-01T10:00:00.000Z"
 *                     endDate: "2026-11-01T10:00:00.000Z"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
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
 *       404:
 *         description: No active subscription found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: No active subscription found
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
 *           fetch('/api/subscriptions/status', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET \
 *             http://localhost:3000/api/subscriptions/status \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/status', auth, getSubscriptionStatus);

/**
 * @swagger
 * /subscriptions/payments/history:
 *   get:
 *     summary: Get payment history for the authenticated user/entity/org
 *     tags: [Subscription]
 *     description: Retrieves the payment history related to subscriptions for the authenticated user, entity, or organisation.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of payment transactions.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/PaymentTransaction'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     subscriptionId: "60d0fe4f5311236168a109c2"
 *                     amount: 1000.00
 *                     currency: "INR"
 *                     status: "completed"
 *                     paymentGateway: "Razorpay"
 *                     transactionId: "pay_abcdef123456"
 *                     createdAt: "2025-10-01T10:00:00.000Z"
 *                     updatedAt: "2025-10-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     subscriptionId: "60d0fe4f5311236168a109c4"
 *                     amount: 500.00
 *                     currency: "INR"
 *                     status: "completed"
 *                     paymentGateway: "Razorpay"
 *                     transactionId: "pay_ghijkl789012"
 *                     createdAt: "2025-09-01T10:00:00.000Z"
 *                     updatedAt: "2025-09-01T10:00:00.000Z"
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
 *           fetch('/api/subscriptions/payments/history', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET \
 *             http://localhost:3000/api/subscriptions/payments/history \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/payments/history', auth, getPaymentHistory);

/**
 * @swagger
 * /subscriptions/{subscriptionId}/cancel:
 *   delete:
 *     summary: Cancel an active subscription
 *     tags: [Subscription]
 *     description: Allows a user to cancel their active subscription.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: subscriptionId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the subscription to cancel.
 *     responses:
 *       200:
 *         description: Subscription cancelled successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Subscription cancelled successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Subscription cancelled successfully"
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
 *                   message: Forbidden - You do not have permission to cancel this subscription
 *       404:
 *         description: Subscription not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Subscription not found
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
 *           fetch('/api/subscriptions/60d0fe4f5311236168a109c0/cancel', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE \
 *             http://localhost:3000/api/subscriptions/60d0fe4f5311236168a109c0/cancel \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.delete('/:subscriptionId/cancel', auth, cancelSubscription);

/**
 * @swagger
 * /subscriptions/manual-activate:
 *   post:
 *     summary: Manually activate a subscription (Admin only)
 *     tags: [Subscription]
 *     description: Allows an admin to manually activate a subscription.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - subscriptionId
 *             properties:
 *               subscriptionId:
 *                 type: string
 *                 description: ID of the subscription to manually activate.
 *                 example: 60d0fe4f5311236168a109c0
 *     responses:
 *       200:
 *         description: Subscription manually activated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Subscription manually activated" }
 *                 subscription:
 *                   $ref: '#/components/schemas/ActiveSubscription'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Subscription manually activated"
 *                   subscription:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     planId: "60d0fe4f5311236168a109c1"
 *                     subscriberId: "60d0fe4f5311236168a109c2"
 *                     subscriberType: "User"
 *                     status: "active"
 *                     startDate: "2025-11-01T10:00:00.000Z"
 *                     endDate: "2026-11-01T10:00:00.000Z"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid subscription ID or already active.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidSubscriptionId:
 *                 value:
 *                   success: false
 *                   message: Invalid subscription ID
 *               AlreadyActive:
 *                 value:
 *                   success: false
 *                   message: Subscription is already active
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
 *         description: Subscription not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Subscription not found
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
 *           fetch('/api/subscriptions/manual-activate', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               subscriptionId: "60d0fe4f5311236168a109c0"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST \
 *             http://localhost:3000/api/subscriptions/manual-activate \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' \
 *             -d '{ \
 *                   "subscriptionId": "60d0fe4f5311236168a109c0" \
 *                 }'
 * */
router.post('/manual-activate', auth, isAdmin, manuallyActivateSubscription);

/**
 * @swagger
 * /subscriptions/{subscriptionId}/change:
 *   put:
 *     summary: Change an active subscription
 *     tags: [Subscription]
 *     description: Allows a user to change their active subscription to a different plan.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: subscriptionId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the subscription to change.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - newPlanId
 *             properties:
 *               newPlanId:
 *                 type: string
 *                 description: ID of the new plan to switch to.
 *                 example: 60d0fe4f5311236168a109c1
 *     responses:
 *       200:
 *         description: Subscription changed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Subscription changed successfully" }
 *                 subscription:
 *                   $ref: '#/components/schemas/ActiveSubscription'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Subscription changed successfully"
 *                   subscription:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     planId: "60d0fe4f5311236168a109c1"
 *                     subscriberId: "60d0fe4f5311236168a109c2"
 *                     subscriberType: "User"
 *                     status: "active"
 *                     startDate: "2025-11-01T10:00:00.000Z"
 *                     endDate: "2026-11-01T10:00:00.000Z"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid new plan or subscription.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidPlan:
 *                 value:
 *                   success: false
 *                   message: Invalid new plan ID
 *               SubscriptionNotActive:
 *                 value:
 *                   success: false
 *                   message: Subscription is not active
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
 *                   message: Forbidden - You do not have permission to change this subscription
 *       404:
 *         description: Subscription or new plan not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               SubscriptionNotFound:
 *                 value:
 *                   success: false
 *                   message: Subscription not found
 *               PlanNotFound:
 *                 value:
 *                   success: false
 *                   message: New plan not found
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
 *           fetch('/api/subscriptions/60d0fe4f5311236168a109c0/change', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               newPlanId: "60d0fe4f5311236168a109c1"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT \
 *             http://localhost:3000/api/subscriptions/60d0fe4f5311236168a109c0/change \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_JWT_TOKEN' \
 *             -d '{ \
 *                   "newPlanId": "60d0fe4f5311236168a109c1" \
 *                 }'
 * */
router.put('/:subscriptionId/change', auth, changeSubscription);

module.exports = router;
