const express = require('express');
const {
  createPaymentOrder,
  verifyPaymentAndCreateBooking,
  getTransactionHistory,
  handleRazorpayCallback,
  createEventCreationOrder,
} = require('../controllers/paymentController');
const { auth } = require('../middlewares/auth');

const router = express.Router();

// Create payment order (first step)
/**
 * @swagger
 * tags:
 *   name: Payment
 *   description: API for handling payment orders and transactions
 */

/**
 * @swagger
 * /payment/create-payment-order:
 *   post:
 *     summary: Create a new payment order
 *     tags: [Payment]
 *     description: Initiates a new payment order with the specified amount and details.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - amount
 *               - currency
 *               - receipt
 *             properties:
 *               amount:
 *                 type: number
 *                 description: The amount to be paid (in smallest currency unit, e.g., paise for INR).
 *                 example: 50000 # 500 INR
 *               currency:
 *                 type: string
 *                 description: The currency of the payment.
 *                 example: INR
 *               receipt:
 *                 type: string
 *                 description: A unique receipt ID for the order.
 *                 example: receipt_order_123
 *               bookingId:
 *                 type: string
 *                 description: Optional. ID of the booking associated with this payment.
 *                 example: 60d0fe4f5311236168a109c0
 *               notes:
 *                 type: object
 *                 description: Optional. Additional notes for the payment.
 *                 example: { purpose: "Booking payment" }
 *     responses:
 *       200:
 *         description: Payment order created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 order:
 *                   type: object
 *                   properties:
 *                     id: { type: string, example: "order_abcdef123456" }
 *                     amount: { type: number, example: 50000 }
 *                     currency: { type: string, example: "INR" }
 *                     receipt: { type: string, example: "receipt_order_123" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   order:
 *                     id: "order_abcdef123456"
 *                     amount: 50000
 *                     currency: "INR"
 *                     receipt: "receipt_order_123"
 *       400:
 *         description: Bad Request - Invalid input or payment gateway error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid amount for payment order
 *               PaymentGatewayError:
 *                 value:
 *                   success: false
 *                   message: Failed to create payment order with Razorpay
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
 *           fetch('/api/payment/create-payment-order', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               amount: 50000,
 *               currency: "INR",
 *               receipt: "receipt_order_123",
 *               bookingId: "60d0fe4f5311236168a109c0"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/payment/create-payment-order" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"amount": 50000, "currency": "INR", "receipt": "receipt_order_123", "bookingId": "60d0fe4f5311236168a109c0"}'
 * */
router.post('/create-payment-order', auth, createPaymentOrder);

router.post('/create-event-creation-order', auth, createEventCreationOrder);

/**
 * @swagger
 * /payment/verify-and-create-booking:
 *   post:
 *     summary: Verify payment and create booking
 *     tags: [Payment]
 *     description: Verifies the payment signature and creates a booking if the payment is successful.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - razorpay_order_id
 *               - razorpay_payment_id
 *               - razorpay_signature
 *               - bookingDetails
 *             properties:
 *               razorpay_order_id:
 *                 type: string
 *                 description: The order ID received from Razorpay.
 *                 example: order_abcdef123456
 *               razorpay_payment_id:
 *                 type: string
 *                 description: The payment ID received from Razorpay.
 *                 example: pay_ghijkl789012
 *               razorpay_signature:
 *                 type: string
 *                 description: The payment signature received from Razorpay.
 *                 example: some_razorpay_signature_string
 *               bookingDetails:
 *                 type: object
 *                 description: Details of the booking to be created.
 *                 $ref: '#/components/schemas/Booking'
 *     responses:
 *       200:
 *         description: Payment verified and booking created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Payment verified and booking created successfully" }
 *                 booking:
 *                   $ref: '#/components/schemas/Booking'
 *                 paymentTransaction:
 *                   $ref: '#/components/schemas/PaymentTransaction'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Payment verified and booking created successfully"
 *                   booking:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     user_id: "60d0fe4f5311236168a109c1"
 *                     entity_id: "60d0fe4f5311236168a109c2"
 *                     booking_type: "Day"
 *                     booking_name: "Individual"
 *                     durationType: "hourly"
 *                     booking_start_date: "2025-12-01T00:00:00.000Z"
 *                     booking_end_date: "2025-12-01T00:00:00.000Z"
 *                     booking_start_time: "10:00"
 *                     booking_end_time: "12:00"
 *                     table_no: ["60d0fe4f5311236168a109c3"]
 *                     no_of_guests: 2
 *                     total_price: 150
 *                     payment_id: "pay_abcdef123456"
 *                     status: "CONFIRMED"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   paymentTransaction:
 *                     _id: "60d0fe4f5311236168a109c4"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     bookingId: "60d0fe4f5311236168a109c0"
 *                     amount: 150
 *                     currency: "INR"
 *                     status: "completed"
 *                     paymentGateway: "Razorpay"
 *                     transactionId: "pay_abcdef123456"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Payment verification failed or invalid booking details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               PaymentFailed:
 *                 value:
 *                   success: false
 *                   message: Payment verification failed
 *               InvalidBookingDetails:
 *                 value:
 *                   success: false
 *                   message: Invalid booking details provided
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
 *           fetch('/api/payment/verify-and-create-booking', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               razorpay_order_id: "order_abcdef123456",
 *               razorpay_payment_id: "pay_ghijkl789012",
 *               razorpay_signature: "some_razorpay_signature_string",
 *               bookingDetails: {
 *                 user_id: "60d0fe4f5311236168a109c1",
 *                 entity_id: "60d0fe4f5311236168a109c2",
 *                 booking_type: "Day",
 *                 booking_name: "Individual",
 *                 durationType: "hourly",
 *                 booking_start_date: "2025-12-01",
 *                 booking_end_date: "2025-12-01",
 *                 booking_start_time: "10:00",
 *                 booking_end_time: "12:00",
 *                 table_no: ["60d0fe4f5311236168a109c3"],
 *                 no_of_guests: 2,
 *                 total_price: 150
 *               }
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/payment/verify-and-create-booking" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"razorpay_order_id": "order_abcdef123456", "razorpay_payment_id": "pay_ghijkl789012", "razorpay_signature": "some_razorpay_signature_string", "bookingDetails": {"user_id": "60d0fe4f5311236168a109c1", "entity_id": "60d0fe4f5311236168a109c2", "booking_type": "Daily", "booking_name": "Individual", "durationType": "hourly", "booking_start_date": "2025-12-01", "booking_end_date": "2025-12-01", "booking_start_time": "10:00", "booking_end_time": "12:00", "table_no": ["60d0fe4f5311236168a109c3"], "no_of_guests": 2, "total_price": 150}}'
 * */
router.post('/verify-and-create-booking', auth, verifyPaymentAndCreateBooking);

/**
 * @swagger
 * /payment/transactions:
 *   get:
 *     summary: Get transaction history
 *     tags: [Payment]
 *     description: Retrieves the payment transaction history for the authenticated user.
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
 *                     bookingId: "60d0fe4f5311236168a109c2"
 *                     amount: 150
 *                     currency: "INR"
 *                     status: "completed"
 *                     paymentGateway: "Razorpay"
 *                     transactionId: "pay_abcdef123456"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     bookingId: "60d0fe4f5311236168a109c4"
 *                     amount: 200
 *                     currency: "INR"
 *                     status: "completed"
 *                     paymentGateway: "Razorpay"
 *                     transactionId: "pay_ghijkl789012"
 *                     createdAt: "2025-10-25T10:00:00.000Z"
 *                     updatedAt: "2025-10-25T10:00:00.000Z"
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
 *           fetch('/api/payment/transactions', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/payment/transactions" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/transactions', auth, getTransactionHistory);
/**
 * @swagger
 * /payment/razorpay-callback:
 *   post:
 *     summary: Handle Razorpay callback redirect
 *     tags: [Payment]
 *     description: Handles form POST redirect from Razorpay after payment completion.
 *     responses:
 *       302:
 *         description: Redirects back to the frontend
 */
router.post('/razorpay-callback', express.urlencoded({ extended: true }), handleRazorpayCallback);

module.exports = router;
