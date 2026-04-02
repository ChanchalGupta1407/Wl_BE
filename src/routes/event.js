const express = require('express');
const router = express.Router();
const { auth } = require('../middlewares/auth');
const eventController = require('../controllers/eventController');

/**
 * @swagger
 * tags:
 *   name: Events
 *   description: Event management endpoints
 */

// =======================
//   Protected Routes (Require Login)
// =======================

// User's own events (hosted and joined)
router.get('/events/user/me', auth, eventController.getMyEvents);

// Get events pending approval for entity manager's venue
router.get('/events/venue/pending', auth, eventController.getVenuePendingEvents);

// Approve event for entity manager's venue
router.put('/events/venue/:id/approve', auth, eventController.approveVenueEvent);

// Reject event for entity manager's venue
router.put('/events/venue/:id/reject', auth, eventController.rejectVenueEvent);

// Create a new event
router.post('/events', auth, eventController.createEvent);

// Update event (Approve/Reject or host edits)
router.put('/events/:id', auth, eventController.updateEvent);

// Register for an event
router.post('/events/:id/register', auth, eventController.registerForEvent);

// =======================
//   Public or Filtered Routes
// =======================

// Get all events (can be filtered via query params like ?venueId=...&status=...)
router.get('/events', eventController.getEvents);

// Get a single event by ID
router.get('/events/:id', eventController.getEventById);


module.exports = router;
