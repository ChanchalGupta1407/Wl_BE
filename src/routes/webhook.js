const express = require('express');
const router = express.Router();
const paymentWebhookController = require('../controllers/paymentWebhookController');

// @route   POST /api/v1/webhooks/razorpay
// @desc    Handle incoming webhooks from Razorpay
// @access  Public (Signature is verified in the controller)
/**
 * @swagger
 * tags:
 *   name: Webhooks
 *   description: API for handling incoming webhook notifications from third-party services
 */

/**
 * @swagger
 * /webhooks/razorpay:
 *   post:
 *     summary: Handle Razorpay webhook notifications
 *     tags: [Webhooks]
 *     description: Receives and processes webhook notifications from Razorpay for payment events.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Razorpay webhook payload. Structure depends on the event type.
 *             example:
 *               entity: "event"
 *               account_id: "acc_xxxxxxxxxxxxxx"
 *               event: "payment.captured"
 *               contains: ["payment"]
 *               payload:
 *                 payment:
 *                   entity:
 *                     id: "pay_xxxxxxxxxxxxxx"
 *                     entity: "payment"
 *                     amount: 100
 *                     currency: "INR"
 *                     status: "captured"
 *     responses:
 *       200:
 *         description: Webhook received and processed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 received: { type: boolean, example: true }
 *             examples:
 *               success:
 *                 value:
 *                   received: true
 *       400:
 *         description: Bad Request - Invalid payload or signature.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidPayload:
 *                 value:
 *                   success: false
 *                   message: Invalid Razorpay webhook payload
 *               InvalidSignature:
 *                 value:
 *                   success: false
 *                   message: Invalid Razorpay webhook signature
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
 *           fetch('/api/webhooks/razorpay', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'X-Razorpay-Signature': 'YOUR_RAZORPAY_SIGNATURE'
 *             },
 *             body: JSON.stringify({
 *               entity: "event",
 *               account_id: "acc_xxxxxxxxxxxxxx",
 *               event: "payment.captured",
 *               payload: {
 *                 payment: {
 *                   entity: {
 *                     id: "pay_xxxxxxxxxxxxxx",
 *                     entity: "payment",
 *                     amount: 100,
 *                     currency: "INR",
 *                     status: "captured"
 *                   }
 *                 }
 *               }
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/webhooks/razorpay" -H 'Content-Type: application/json' -H 'X-Razorpay-Signature: YOUR_RAZORPAY_SIGNATURE' -d '{"entity": "event", "account_id": "acc_xxxxxxxxxxxxxx", "event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_xxxxxxxxxxxxxx", "entity": "payment", "amount": 100, "currency": "INR", "status": "captured"}}}}'
 * */
router.post('/razorpay', paymentWebhookController.handleRazorpayWebhook);

// ─── SES Bounce & Complaint Webhook (via Amazon SNS) ────────────────────────
const { handleSESNotification } = require('../controllers/sesWebhookController');

/**
 * @swagger
 * /webhooks/ses-notifications:
 *   post:
 *     summary: Handle SES bounce/complaint notifications via SNS
 *     tags: [Webhooks]
 *     description: |
 *       Receives SNS messages for SES bounce and complaint events.
 *       Auto-confirms SNS subscription and suppresses bounced/complained emails.
 *     responses:
 *       200:
 *         description: Notification processed
 */
router.post(
  '/ses-notifications',
  express.text({ type: ['text/plain', 'application/json'] }),
  handleSESNotification,
);

module.exports = router;
