const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const {
  getAllOrganisations,
  getPendingOrganisations,
  verifyOrganisation,
  deleteOrganisation,
  adminCreateOrganisation,
  getOrganisationById,
} = require('../controllers/organisation');
const {
  getAllEntitiesForAdmin,
  approveRejectEntity,
  deleteEntity,
} = require('../controllers/entity');
const {
  getAllAudits,
  getAuditById,
  approveAmenityAudit,
  rejectAmenityAudit,
  approveSpaceTypeAudit,
  rejectSpaceTypeAudit,
  approveGstAudit,
  rejectGstAudit,
} = require('../controllers/adminAuditController');
const {
  getAllBookings,
  updateBookingStatus,
  deleteBooking,
} = require('../controllers/booking');
const { getAllUsers, blockUser, changeUserRole, deleteUser, updateUserDetails } = require('../controllers/user');
const {
  sendNotificationToUser,
  sendNotificationToAllProfessionals,
} = require('../controllers/notificationController');
const {
  getAdminDashboardData,
  getVisitorsByDate,
  getEntityGrowth,
  getActiveDeactiveEntities,
  getBookingsByTime,
} = require('../controllers/adminDashboardController');

// Apply authorization middleware to all admin routes
router.use(authorize(['admin']));

// Dashboard Statistics Routes
router.get('/dashboard/visitors-by-date', getVisitorsByDate);
router.get('/dashboard/entity-growth', getEntityGrowth);
router.get('/dashboard/active-deactive-entities', getActiveDeactiveEntities);
router.get('/dashboard/bookings-by-time', getBookingsByTime);

// Organisation management
router
  .route('/organisations')
  .post(adminCreateOrganisation)
  .get(getAllOrganisations);

router.get('/organisations/pending', getPendingOrganisations);

router
  .route('/organisations/:organisationId')
  .get(getOrganisationById)
  .delete(deleteOrganisation);

router.put('/organisations/:organisationId/verify', verifyOrganisation);

// Employee management

// Admin Entity management
router.get('/admin/entities', getAllEntitiesForAdmin);
router.put('/admin/entity/status/:entityId', approveRejectEntity);
router.delete('/admin/entity/:entityId', deleteEntity);


// Audit management
router.route('/audits').get(getAllAudits);
router.route('/audits/:entityId').get(getAuditById);
router.put('/audits/amenity/:entityId/:amenityId/approve', approveAmenityAudit);
router.put('/audits/amenity/:entityId/:amenityId/reject', rejectAmenityAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/approve', approveSpaceTypeAudit);
router.put('/audits/spacetype/:entityId/:spacetypeId/reject', rejectSpaceTypeAudit);
router.put('/audits/gst/:entityId/approve', approveGstAudit);
router.put('/audits/gst/:entityId/reject', rejectGstAudit);

// Booking management
router.get('/bookings', authorize(['admin', 'entity_manager']), getAllBookings);
router
  .route('/bookings/:bookingId')
  .put(authorize(['admin', 'entity_manager']), updateBookingStatus)
  .delete(authorize(['admin']), deleteBooking);

// User management
router.get('/users', getAllUsers);
router.put('/users/:userId', updateUserDetails); // New route for admin to update user details
router.put('/users/:userId/block', blockUser);
router.put('/users/:userId/role', changeUserRole);
router.delete('/users/:userId', deleteUser);

// Notification management
router.post('/notifications/send-to-user', sendNotificationToUser);
router.post('/notifications/send-to-all-professionals', sendNotificationToAllProfessionals);

module.exports = router;
