const express = require('express');
const router = express.Router();
const { auth } = require('../middlewares/auth');
const { optionalAuth } = require('../middlewares/optionalAuth');
const {
  eventRegistrationLimiter,
  eventPaymentOrderLimiter,
  eventPaymentVerificationLimiter,
} = require('../middlewares/rateLimit');
const { gateByTierOrBooking } = require('../middlewares/subscriptionAuth');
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
router.post('/events/:id/request-change', auth, eventController.requestEventChange);

// Register for an event (free events only without checkout)
router.post(
  '/events/:id/register',
  auth,
  // gateByTierOrBooking(2),
  // eventRegistrationLimiter,
  eventController.registerForEvent,
);

// =======================
//   Event Payment Routes (Razorpay Integration)
// =======================

// Calculate event pricing preview for checkout
router.post('/events/payment/calculate-price', auth, eventController.calculateEventPrice);

// Create payment order for event registration
router.post(
  '/events/payment/create-order',
  auth,
  eventPaymentOrderLimiter,
  eventController.createEventPaymentOrder,
);

// Verify payment and finalize event registration
router.post(
  '/events/payment/verify-and-register',
  auth,
  eventPaymentVerificationLimiter,
  eventController.verifyEventPaymentAndRegister,
);

// =======================
//   Public or Filtered Routes
// =======================

// Get all events (can be filtered via query params like ?venueId=...&status=...)
router.get('/events', eventController.getEvents);

// Get a single event by ID (optional auth: host / venue manager / admin may view non-public pending events)
router.get('/events/:id', optionalAuth, eventController.getEventById);

// Add highlights to a past event (host or admin only)
router.patch('/events/:id/highlights', auth, eventController.addEventHighlights);

// Export event registrations (host or admin only)
router.get('/events/:id/registrations/export', auth, eventController.exportRegistrations);

// Broadcast an event to past attendees (host or admin only)
router.post('/events/:id/broadcast', auth, eventController.broadcastEvent);

// =======================
//   Invite-Only Event Routes
// =======================

// Public user requests an invite for an invite-only event
router.post('/events/:id/request-invite', auth, eventController.requestEventInvite);

// Reject an invite request (host or admin only)
router.put('/events/:id/invites/:inviteId/reject', auth, eventController.rejectEventInviteRequest);

// Send invitations for an invite-only event (host or admin only)
router.post('/events/:id/invites', auth, eventController.sendEventInvites);

// Accept an invitation via token (public — token-based)
router.post('/events/:id/invites/accept', eventController.acceptEventInvite);

// List invitations for an event (host or admin only)
router.get('/events/:id/invites', auth, eventController.getEventInvites);

// Revoke an invitation (host or admin only)
router.delete('/events/:id/invites/:inviteId', auth, eventController.revokeEventInvite);

// =======================
//   QR Scan / Check-In
// =======================

// Scan attendee QR pass for check-in (host, admin, or entity manager)
router.post('/events/:id/scan', auth, eventController.scanAttendeePass);

module.exports = router;
