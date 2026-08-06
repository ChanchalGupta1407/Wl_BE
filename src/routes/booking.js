const express = require('express');
const {
  getBookingByUser,
  addBooking,
  getBookingsByType,
  getBookingById,
  filterBookings,
  cancelBooking,
  updateBookingStatus,
  deleteBooking,
  getAllBookings,
  extendBookingHours,
  rescheduleBooking,
  getConfirmedBookingsForEntity,
  callWaiter,
} = require('../controllers/booking');
const { calculateBookingPrice } = require('../controllers/priceController');

const { validateUserId } = require('../middlewares/validators');
const { validateRequiredFields } = require('../utils/validationHelpers');

const Booking = require('../models/booking');

const router = express.Router();

/**
 * @swagger
 * /bookings/calculate-price:
 *   post:
 *     summary: Calculate booking price
 *     tags: [Booking]
 *     description: Calculates the final booking price, considering subscriptions, promo codes, and extensions.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - entityId
 *               - bookingType
 *               - duration
 *               - userId
 *             properties:
 *               entityId: { type: string }
 *               bookingType: { type: string }
 *               duration: { type: number }
 *               userId: { type: string }
 *               isExtension: { type: boolean }
 *               starts_at: { type: string, format: date-time }
 *               ends_at: { type: string, format: date-time }
 *               promo_code: { type: string }
 *               no_of_guests: { type: integer }
 *     responses:
 *       200:
 *         description: Price calculated successfully.
 *       400:
 *         description: Bad Request - Missing required fields.
 *       404:
 *         description: Entity or User not found.
 */
router.post('/bookings/calculate-price', calculateBookingPrice);

//for validating user access
const validateUserAccess = async (req, res, next) => {
  const { userId } = req.params;

  const reqUserId = String(req.user.user_id);
  if (['user', 'professional'].includes(req.user.role)) {
    if (userId && reqUserId !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: "Access denied to other user's data",
      });
    }
  }
  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({
      user_id: userId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Entity can only view bookings made for itself',
      });
    }
  }

  next();
};

const validateBookingAccess = async (req, res, next) => {
  const { bookingId } = req.params;

  if (req.user.role === 'entity') {
    const booking = await Booking.findOne({
      _id: bookingId,
      entity_id: req.user.entity_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Entity can only view bookings made for itself',
      });
    }
  }

  if (req.user.role === 'professional') {
    const booking = await Booking.findOne({
      _id: bookingId,
      user_id: req.user.user_id,
    });
    if (!booking) {
      return res.status(403).json({
        success: false,
        message: 'Professional can only view their own bookings',
      });
    }
  }

  next();
};
// Restricting entities from creating or modifying bookings
const restrictEntities = (req, res, next) => {
  if (req.user?.role === 'entity') {
    return res.status(403).json({
      success: false,
      message: 'Entities can only view bookings, not modify them',
    });
  }
  next();
};
/**
 * @swagger
 * tags:
 *   name: Booking
 *   description: API for managing bookings
 */

/**
 * @swagger
 * /users/{userId}/all:
 *   get:
 *     summary: Get all bookings by user ID
 *     tags: [Booking]
 *     description: Retrieve a list of all bookings associated with a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to retrieve bookings for.
 *     responses:
 *       200:
 *         description: A list of bookings.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     user_id: "60d0fe4f5311236168a109c2"
 *                     entity_id: "60d0fe4f5311236168a109c3"
 *                     booking_type: "Day"
 *                     booking_name: "Individual"
 *                     durationType: "hourly"
 *                     booking_start_date: "2025-12-01T00:00:00.000Z"
 *                     booking_end_date: "2025-12-01T00:00:00.000Z"
 *                     booking_start_time: "10:00"
 *                     booking_end_time: "12:00"
 *                     table_no: ["60d0fe4f5311236168a109c4"]
 *                     no_of_guests: 2
 *                     total_price: 150
 *                     payment_id: "pay_abcdef123456"
 *                     status: "CONFIRMED"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied to other user's data or entity access restriction.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied to other user's data
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/users/60d0fe4f5311236168a109c2/all', {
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
 *           curl -X GET "http://localhost:3000/api/users/60d0fe4f5311236168a109c2/all" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/users/:userId/all', validateUserId('userId'), validateUserAccess, getBookingByUser);
/**
 * @swagger
 * /users/{userId}/type:
 *   get:
 *     summary: Get user bookings by type (upcoming/previous)
 *     tags: [Booking]
 *     description: Retrieves bookings for a user, categorized as 'upcoming' or 'previous', with pagination and role-based access control.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to retrieve bookings for.
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [upcoming, previous]
 *           default: upcoming
 *         description: Type of bookings to retrieve (upcoming or previous).
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Number of bookings per page.
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Page number for pagination.
 *     responses:
 *       200:
 *         description: A list of categorized bookings.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Booking'
 *                 totalPages:
 *                   type: integer
 *                   example: 5
 *                 currentPage:
 *                   type: integer
 *                   example: 1
 *             examples:
 *               success:
 *                 value:
 *                   data:
 *                     - _id: "60d0fe4f5311236168a109c1"
 *                       user_id: "60d0fe4f5311236168a109c2"
 *                       entity_id: "60d0fe4f5311236168a109c3"
 *                       booking_type: "Day"
 *                       booking_name: "Individual"
 *                       durationType: "hourly"
 *                       booking_start_date: "2025-12-01T00:00:00.000Z"
 *                       booking_end_date: "2025-12-01T00:00:00.000Z"
 *                       booking_start_time: "10:00"
 *                       booking_end_time: "12:00"
 *                       table_no: ["60d0fe4f5311236168a109c4"]
 *                       no_of_guests: 2
 *                       total_price: 150
 *                       payment_id: "pay_abcdef123456"
 *                       status: "CONFIRMED"
 *                       createdAt: "2025-11-01T10:00:00.000Z"
 *                       updatedAt: "2025-11-01T10:00:00.000Z"
 *                   totalPages: 5
 *                   currentPage: 1
 *       400:
 *         description: Bad Request - Invalid type provided.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidType:
 *                 value:
 *                   success: false
 *                   message: Invalid booking type provided. Must be 'upcoming' or 'previous'.
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/users/60d0fe4f5311236168a109c2/type?type=upcoming&limit=10&page=1', {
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
 *           curl -X GET "http://localhost:3000/api/users/60d0fe4f5311236168a109c2/type?type=upcoming&limit=10&page=1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/users/:userId/type', validateUserId('userId'), validateUserAccess, getBookingsByType);

/**
 * @swagger
 * /bookings:
 *   post:
 *     summary: Create a new booking
 *     tags: [Booking]
 *     description: Allows a user to create a new booking. Entities are restricted from creating bookings.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Booking'
 *           examples:
 *             newBooking:
 *               value:
 *                 user_id: "60d0fe4f5311236168a109c1"
 *                 entity_id: "60d0fe4f5311236168a109c2"
 *                 booking_type: "Day"
 *                 booking_name: "Individual"
 *                 durationType: "hourly"
 *                 booking_start_date: "2025-12-01"
 *                 booking_end_date: "2025-12-01"
 *                 booking_start_time: "10:00"
 *                 booking_end_time: "12:00"
 *                 table_no: ["60d0fe4f5311236168a109c3"]
 *                 no_of_guests: 2
 *                 total_price: 150
 *                 payment_id: "pay_abcdef123456"
 *     responses:
 *       201:
 *         description: Booking created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c1"
 *                   user_id: "60d0fe4f5311236168a109c2"
 *                   entity_id: "60d0fe4f5311236168a109c3"
 *                   booking_type: "Day"
 *                   booking_name: "Individual"
 *                   durationType: "hourly"
 *                   booking_start_date: "2025-12-01T00:00:00.000Z"
 *                   booking_end_date: "2025-12-01T00:00:00.000Z"
 *                   booking_start_time: "10:00"
 *                   booking_end_time: "12:00"
 *                   table_no: ["60d0fe4f5311236168a109c4"]
 *                   no_of_guests: 2
 *                   total_price: 150
 *                   payment_id: "pay_abcdef123456"
 *                   status: "PENDING"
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
 *                   message: 'Missing required fields: user_id, entity_id'
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid input for booking_start_date
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Entities are not allowed to create bookings.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Entities are not allowed to create bookings
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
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
 *                 total_price: 150,
 *                 payment_id: "pay_abcdef123456"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/bookings" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"user_id": "60d0fe4f5311236168a109c1", "entity_id": "60d0fe4f5311236168a109c2", "booking_type": "Day", "booking_name": "Individual", "durationType": "hourly", "booking_start_date": "2025-12-01", "booking_end_date": "2025-12-01", "booking_start_time": "10:00", "booking_end_time": "12:00", "table_no": ["60d0fe4f5311236168a109c3"], "no_of_guests": 2, "total_price": 150, "payment_id": "pay_abcdef123456"}'
 */
/**
 * @swagger
 * /bookings:
 *   get:
 *     summary: Filter and retrieve bookings
 *     tags: [Booking]
 *     description: Retrieve a list of bookings, with optional filtering by entity, user, type, status, and date range.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entity_id
 *         schema:
 *           type: string
 *         description: Filter bookings by entity ID.
 *       - in: query
 *         name: user_id
 *         schema:
 *           type: string
 *         description: Filter bookings by user ID.
 *       - in: query
 *         name: booking_type
 *         schema:
 *           type: string
 *           enum: [Day, Hourly, Event]
 *         description: Filter bookings by type (Day, Hourly, Event).
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [Pending, Confirmed, Cancelled, Completed]
 *         description: Filter bookings by status (Pending, Confirmed, Cancelled, Completed).
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings starting from this date (YYYY-MM-DD).
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings up to this date (YYYY-MM-DD).
 *     responses:
 *       200:
 *         description: A list of filtered bookings.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     user_id: "60d0fe4f5311236168a109c2"
 *                     entity_id: "60d0fe4f5311236168a109c3"
 *                     booking_type: "Day"
 *                     booking_name: "Individual"
 *                     durationType: "hourly"
 *                     booking_start_date: "2025-12-01T00:00:00.000Z"
 *                     booking_end_date: "2025-12-01T00:00:00.000Z"
 *                     booking_start_time: "10:00"
 *                     booking_end_time: "12:00"
 *                     table_no: ["60d0fe4f5311236168a109c4"]
 *                     no_of_guests: 2
 *                     total_price: 150
 *                     payment_id: "pay_abcdef123456"
 *                     status: "CONFIRMED"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Internal server error.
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
 *           fetch('/api/bookings?entity_id=60d0fe4f5311236168a109c3&status=CONFIRMED', {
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
 *           curl -X GET "http://localhost:3000/api/bookings?entity_id=60d0fe4f5311236168a109c3&status=CONFIRMED" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.post('/bookings', addBooking); // Added missing route
router.get('/bookings', filterBookings);

/**
 * @swagger
 * /{bookingId}:
 *   get:
 *     summary: Get booking by ID
 *     tags: [Booking]
 *     description: Retrieve details of a specific booking by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to retrieve.
 *     responses:
 *       200:
 *         description: Booking details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c1"
 *                   user_id: "60d0fe4f5311236168a109c2"
 *                   entity_id: "60d0fe4f5311236168a109c3"
 *                   booking_type: "Day"
 *                   booking_name: "Individual"
 *                   durationType: "hourly"
 *                   booking_start_date: "2025-12-01T00:00:00.000Z"
 *                   booking_end_date: "2025-12-01T00:00:00.000Z"
 *                   booking_start_time: "10:00"
 *                   booking_end_time: "12:00"
 *                   table_no: ["60d0fe4f5311236168a109c4"]
 *                   no_of_guests: 2
 *                   total_price: 150
 *                   payment_id: "pay_abcdef123456"
 *                   status: "CONFIRMED"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied to booking (e.g., entity trying to view another entity's booking).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied to booking
 *       404:
 *         description: Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Booking not found
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/60d0fe4f5311236168a109c1', {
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
 *           curl -X GET "http://localhost:3000/api/bookings/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/bookings/:bookingId', validateBookingAccess, getBookingById);
router.post('/bookings/:bookingId/call-waiter', callWaiter);

/**
 * @swagger
 * /bookings/{bookingId}/extend:
 *   put:
 *     summary: Extend booking hours
 *     tags: [Booking]
 *     description: Allows a professional to extend an active or confirmed booking.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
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
 *               - extendedHours
 *               - newEndDate
 *               - newEndTime
 *             properties:
 *               extendedHours: { type: number }
 *               newEndDate: { type: string, format: date }
 *               newEndTime: { type: string, format: time }
 *               paid_amount: { type: number }
 *               payment_method: { type: string }
 *               paymentId: { type: string }
 *               points_redeemed: { type: number }
 *     responses:
 *       200:
 *         description: Booking extended successfully.
 *       400:
 *         description: Bad Request.
 *       403:
 *         description: Forbidden.
 *       404:
 *         description: Booking not found.
 *       409:
 *         description: Table conflict.
 */
router.put('/bookings/:bookingId/extend', extendBookingHours);

/**
 * @swagger
 * /bookings/{bookingId}/reschedule:
 *   put:
 *     summary: Reschedule a booking
 *     tags: [Booking]
 *     description: Reschedules a booking to a new time slot while maintaining the same duration.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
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
 *               - starts_at
 *               - ends_at
 *             properties:
 *               starts_at: { type: string, format: date-time }
 *               ends_at: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Booking rescheduled successfully.
 *       400:
 *         description: Bad Request.
 *       403:
 *         description: Forbidden.
 *       404:
 *         description: Booking not found.
 *       409:
 *         description: Table conflict.
 */
router.put('/bookings/:bookingId/reschedule', rescheduleBooking);
/**
 * @swagger
 * /bookings/cancel/{bookingId}:
 *   put:
 *     summary: Cancel a booking
 *     tags: [Booking]
 *     description: Allows a professional user to cancel their own booking. Upon cancellation, associated credit points are removed, and the entity owner is notified.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to cancel.
 *     responses:
 *       200:
 *         description: Booking canceled successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c1"
 *                   user_id: "60d0fe4f5311236168a109c2"
 *                   entity_id: "60d0fe4f5311236168a109c3"
 *                   booking_type: "Day"
 *                   booking_name: "Individual"
 *                   durationType: "hourly"
 *                   booking_start_date: "2025-12-01T00:00:00.000Z"
 *                   booking_end_date: "2025-12-01T00:00:00.000Z"
 *                   booking_start_time: "10:00"
 *                   booking_end_time: "12:00"
 *                   table_no: ["60d0fe4f5311236168a109c4"]
 *                   no_of_guests: 2
 *                   total_price: 150
 *                   payment_id: "pay_abcdef123456"
 *                   status: "CANCELLED"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Only professional users can cancel bookings.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Only professional users can cancel bookings
 *       404:
 *         description: Booking not found or not owned by this user.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Booking not found or not owned by this user
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/cancel/60d0fe4f5311236168a109c1', {
 *             method: 'PUT',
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
 *           curl -X PUT "http://localhost:3000/api/bookings/cancel/60d0fe4f5311236168a109c1" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.put('/cancel/:bookingId', restrictEntities, cancelBooking);

/**
 * @swagger
 * /bookings/{bookingId}/update-status:
 *   put:
 *     summary: Update booking status and optionally extend hours
 *     tags: [Booking]
 *     description: Updates the status of a booking (e.g., 'Pending', 'Confirmed', 'Cancelled', 'Completed') and can also handle extending booking hours and calculating extra charges. This is typically used for real-time updates by entity managers.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to update.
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
 *                 enum: [PENDING, CONFIRMED, CANCELLED, COMPLETED, ACCEPTED]
 *                 description: The new status of the booking.
 *               extendedHours:
 *                 type: number
 *                 description: Optional. Number of hours to extend the booking by. Only applicable if status is ACCEPTED.
 *             example:
 *               status: CONFIRMED
 *               extendedHours: 2
 *     responses:
 *       200:
 *         description: Booking status updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c1"
 *                   user_id: "60d0fe4f5311236168a109c2"
 *                   entity_id: "60d0fe4f5311236168a109c3"
 *                   booking_type: "Day"
 *                   booking_name: "Individual"
 *                   durationType: "hourly"
 *                   booking_start_date: "2025-12-01T00:00:00.000Z"
 *                   booking_end_date: "2025-12-01T00:00:00.000Z"
 *                   booking_start_time: "10:00"
 *                   booking_end_time: "12:00"
 *                   table_no: ["60d0fe4f5311236168a109c4"]
 *                   no_of_guests: 2
 *                   total_price: 150
 *                   payment_id: "pay_abcdef123456"
 *                   status: "CONFIRMED"
 *                   createdAt: "2025-11-01T10:00:00.000Z"
 *                   updatedAt: "2025-11-01T10:00:00.000Z"
 *       400:
 *         description: Bad Request - Invalid status or input.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidStatus:
 *                 value:
 *                   success: false
 *                   message: Invalid status provided
 *               MissingExtendedHours:
 *                 value:
 *                   success: false
 *                   message: extendedHours is required when status is ACCEPTED
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied
 *       404:
 *         description: Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Booking not found
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/60d0fe4f5311236168a109c1/update-status', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               status: 'CONFIRMED'
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/bookings/60d0fe4f5311236168a109c1/update-status" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"status": "CONFIRMED"}'
 * */
router.put('/bookings/:bookingId/update-status', updateBookingStatus);

/**
 * @swagger
 * /bookings/{bookingId}/delete:
 *   delete:
 *     summary: Delete a booking (hard delete)
 *     tags: [Booking]
 *     description: Deletes a booking by its ID. This is a hard delete and should be used with caution.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: bookingId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the booking to delete.
 *     responses:
 *       200:
 *         description: Booking deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Booking deleted successfully
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied
 *       404:
 *         description: Booking not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Booking not found
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/60d0fe4f5311236168a109c1/delete', {
 *             method: 'DELETE',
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
 *           curl -X DELETE "http://localhost:3000/api/bookings/60d0fe4f5311236168a109c1/delete" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.delete('/bookings/:bookingId/delete', deleteBooking);

/**
 * @swagger
 * /bookings/all:
 *   get:
 *     summary: Get all bookings (admin)
 *     tags: [Booking]
 *     description: Retrieves all bookings with filtering and pagination options. This API is typically for administrative use.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Page number for pagination.
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Number of bookings per page.
 *       - in: query
 *         name: userId
 *         schema:
 *           type: string
 *         description: Filter bookings by user ID.
 *       - in: query
 *         name: entityId
 *         schema:
 *           type: string
 *         description: Filter bookings by entity ID.
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, CONFIRMED, CANCELLED, COMPLETED]
 *         description: Filter bookings by status.
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings starting from this date (YYYY-MM-DD).
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings up to this date (YYYY-MM-DD).
 *     responses:
 *       200:
 *         description: A list of all bookings.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 currentPage:
 *                   type: integer
 *                   example: 1
 *                 totalPages:
 *                   type: integer
 *                   example: 5
 *                 totalBookings:
 *                   type: integer
 *                   example: 50
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Booking'
 *             examples:
 *               success:
 *                 value:
 *                   currentPage: 1
 *                   totalPages: 5
 *                   totalBookings: 50
 *                   data:
 *                     - _id: "60d0fe4f5311236168a109c1"
 *                       user_id: "60d0fe4f5311236168a109c2"
 *                       entity_id: "60d0fe4f5311236168a109c3"
 *                       booking_type: "Day"
 *                       booking_name: "Individual"
 *                       durationType: "hourly"
 *                       booking_start_date: "2025-12-01T00:00:00.000Z"
 *                       booking_end_date: "2025-12-01T00:00:00.000Z"
 *                       booking_start_time: "10:00"
 *                       booking_end_time: "12:00"
 *                       table_no: ["60d0fe4f5311236168a109c4"]
 *                       no_of_guests: 2
 *                       total_price: 150
 *                       payment_id: "pay_abcdef123456"
 *                       status: "CONFIRMED"
 *                       createdAt: "2025-11-01T10:00:00.000Z"
 *                       updatedAt: "2025-11-01T10:00:00.000Z"
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Access denied
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/all?page=1&limit=10&status=CONFIRMED', {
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
 *           curl -X GET "http://localhost:3000/api/bookings/all?page=1&limit=10&status=CONFIRMED" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/bookings/all', getAllBookings);

/**
 * @swagger
 * /bookings/filter:
 *   get:
 *     summary: Filter bookings for an entity
 *     tags: [Booking]
 *     description: Filters bookings for an entity based on a specified date range, time range, and status. This API is accessible only by entity managers or roles associated with an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: booking_start_date
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings starting from this date (YYYY-MM-DD).
 *       - in: query
 *         name: booking_end_date
 *         schema:
 *           type: string
 *           format: date
 *         description: Filter bookings up to this date (YYYY-MM-DD).
 *       - in: query
 *         name: fromTime
 *         schema:
 *           type: string
 *           format: time
 *         description: Filter bookings starting from this time (HH:MM).
 *       - in: query
 *         name: toTime
 *         schema:
 *           type: string
 *           format: time
 *         description: Filter bookings up to this time (HH:MM).
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, CONFIRMED, CANCELLED, COMPLETED]
 *         description: Filter bookings by status.
 *     responses:
 *       200:
 *         description: A list of filtered bookings.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Booking'
 *                 count:
 *                   type: integer
 *                   example: 10
 *             examples:
 *               success:
 *                 value:
 *                   data:
 *                     - _id: "60d0fe4f5311236168a109c1"
 *                       user_id: "60d0fe4f5311236168a109c2"
 *                       entity_id: "60d0fe4f5311236168a109c3"
 *                       booking_type: "Day"
 *                       booking_name: "Individual"
 *                       durationType: "hourly"
 *                       booking_start_date: "2025-12-01T00:00:00.000Z"
 *                       booking_end_date: "2025-12-01T00:00:00.000Z"
 *                       booking_start_time: "10:00"
 *                       booking_end_time: "12:00"
 *                       table_no: ["60d0fe4f5311236168a109c4"]
 *                       no_of_guests: 2
 *                       total_price: 150
 *                       payment_id: "pay_abcdef123456"
 *                       status: "CONFIRMED"
 *                       createdAt: "2025-11-01T10:00:00.000Z"
 *                       updatedAt: "2025-11-01T10:00:00.000Z"
 *                   count: 1
 *       401:
 *         description: Unauthorized - User not authenticated or token invalid.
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
 *         description: Forbidden - Access denied (only entity managers can access).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Access denied (only entity managers can access)
 *       400:
 *         description: Bad Request - Invalid date or time format.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidDateFormat:
 *                 value:
 *                   success: false
 *                   message: Invalid date format for booking_start_date
 *       500:
 *         description: Internal server error.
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
 *           fetch('/api/bookings/filter?booking_start_date=2025-12-01&status=CONFIRMED', {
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
 *           curl -X GET "http://localhost:3000/api/bookings/filter?booking_start_date=2025-12-01&status=CONFIRMED" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
router.get('/bookings/filter', filterBookings);

// ─── Confirmed bookings for food ordering ─────────────────────────────────────
/**
 * @swagger
 * /bookings/confirmed-for-entity/{entityId}:
 *   get:
 *     summary: Get confirmed bookings for entity
 *     tags: [Booking]
 *     description: Retrieves confirmed bookings for the authenticated user at a specific entity, primarily for food order integration.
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
 *         description: Confirmed bookings fetched.
 */
router.get('/bookings/confirmed-for-entity/:entityId', getConfirmedBookingsForEntity);

module.exports = router;
