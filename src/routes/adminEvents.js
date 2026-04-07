const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');

const adminEventController = require('../controllers/adminEventController');

// All routes in this file are admin-only.
router.use(authorize(['admin']));

/**
 * @swagger
 * tags:
 *   name: Admin - Events
 *   description: Admin-level event moderation endpoints
 */

// List events (all statuses)
router.get('/events', adminEventController.getAdminEvents);
router.post('/events', adminEventController.createAdminEvent);

// Get a single event
router.get('/events/:id', adminEventController.getAdminEventById);

// Approve / reject / cancel
router.put('/events/:id/approve', adminEventController.approveEvent);
router.put('/events/:id/reject', adminEventController.rejectEvent);
router.put('/events/:id/cancel', adminEventController.cancelEvent);

// Manage events
router.put('/events/:id', adminEventController.adminUpdateEvent);
router.delete('/events/:id', adminEventController.deleteEvent);

module.exports = router;

