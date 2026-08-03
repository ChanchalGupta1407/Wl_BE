const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const {
  getAllOrganisations,
  getPendingOrganisations,
  verifyOrganisation,
  deleteOrganisation,
  restoreOrganisation,
  adminCreateOrganisation,
  getOrganisationById,
} = require('../controllers/organisation');
const {
  getAllEntitiesForAdmin,
  approveRejectEntity,
  deleteEntity,
  restoreEntity,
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
const { getAllBookings, updateBookingStatus, deleteBooking } = require('../controllers/booking');
const {
  getAllUsers,
  blockUser,
  changeUserRole,
  deleteUser,
  restoreUser,
  updateUserDetails,
  generateMagicLinkToken,
  exportUsers,
} = require('../controllers/user');
const {
  createAdminLead,
  getAdminLeads,
  getAdminLeadById,
  updateAdminLead,
  addAdminLeadActivity,
  deleteAdminLead,
} = require('../controllers/leadController');
const {
  sendNotificationToUser,
  sendNotificationToAllProfessionals,
} = require('../controllers/notificationController');
const {
  getVisitorsByDate,
  getEntityGrowth,
  getActiveDeactiveEntities,
  getBookingsByTime,
  getEmailHealthData,
  invalidateGlobalCache,
} = require('../controllers/adminDashboardController');

const {
  getWebVitalsSummary,
  getWorstPerformingPaths,
  getCriticalPathsPerformance,
  getRawWebVitals,
  getPerformanceConfig,
  updatePerformanceConfig,
  deleteRawMetric,
  clearMetrics,
} = require('../controllers/adminPerformanceController');

const {
  getAllActiveSubscriptions,
  getSubscriptionById,
} = require('../controllers/subscriptionController');
const {
  getAllPaymentTransactions,
  getAllWalletTransactions,
  issueManualRefund,
  getTransactionStats,
  getAdminCreditsSummary,
  getAdminUserCreditDetail,
} = require('../controllers/adminTransactionController');

const {
  getAllConnections,
  severConnection,
  getAllConversations,
  getConversationMessages,
  deleteMessage,
  getAllCommunityPosts,
  deleteCommunityPost
} = require('../controllers/adminNetworkingController');

const {
  listRules,
  getRuleById,
  createRule,
  updateRule,
  deactivateRule,
  simulateRule,
  getPlatformRevenue,
} = require('../controllers/commissionController');

// Apply authorization middleware to all admin routes
router.use(authorize(['admin']));

// Dashboard Statistics Routes
/*
 * @swagger
 * tags:
 *   name: Admin - Dashboard Statistics
 *   description: Admin-level operations for retrieving dashboard statistics
 */

// Dashboard & Global Actions
/**
 * @swagger
 * /admin/cache/invalidate:
 *   post:
 *     summary: Invalidate global cache
 *     tags: [Admin - Dashboard Statistics]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Cache invalidated successfully.
 */
router.post('/cache/invalidate', invalidateGlobalCache);

// Performance / Web Vitals
/*
 * @swagger
 * tags:
 *   name: Admin - Performance Metrics
 *   description: Admin-level operations for retrieving Web Vitals performance metrics
 */

/*
 * @swagger
 * /admin/performance/web-vitals/summary:
 *   get:
 *     summary: Get overall Web Vitals summary (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     description: Retrieve P75 values and rating distributions for all tracked Core Web Vitals metrics.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Start date for filtering metrics
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: End date for filtering metrics
 *     responses:
 *       200:
 *         description: Web Vitals summary data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     p75:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           name: { type: string, example: LCP }
 *                           count: { type: number, example: 342 }
 *                           p75: { type: number, example: 1850 }
 *                     distribution:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           name: { type: string, example: LCP }
 *                           total: { type: number, example: 342 }
 *                           ratings:
 *                             type: array
 *                             items:
 *                               type: object
 *                               properties:
 *                                 rating: { type: string, example: good }
 *                                 count: { type: number, example: 280 }
 */
router.get('/performance/web-vitals/summary', getWebVitalsSummary);

/*
 * @swagger
 * /admin/performance/web-vitals/paths:
 *   get:
 *     summary: Get worst performing paths (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     description: Retrieve pages ranked by highest percentage of poor Web Vitals ratings.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Start date for filtering metrics
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: End date for filtering metrics
 *     responses:
 *       200:
 *         description: Worst performing paths data.
 */
router.get('/performance/web-vitals/paths', getWorstPerformingPaths);

/*
 * @swagger
 * /admin/performance/web-vitals/critical-paths:
 *   get:
 *     summary: Get critical paths performance (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     description: Retrieve P75 values specifically for predefined critical business paths.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Start date for filtering metrics
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *         description: End date for filtering metrics
 *     responses:
 *       200:
 *         description: Critical paths performance data.
 */
router.get('/performance/web-vitals/critical-paths', getCriticalPathsPerformance);

/*
 * @swagger
 * /admin/performance/web-vitals/raw:
 *   get:
 *     summary: Get raw web vitals metrics (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     description: Retrieve paginated raw web vitals metrics including device and network stats.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *     responses:
 *       200:
 *         description: Raw web vitals metrics data.
 */
router.get('/performance/web-vitals/raw', getRawWebVitals);

/*
 * @swagger
 * /admin/performance/config:
 *   get:
 *     summary: Get performance configuration (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Performance configuration data.
 */
router.get('/performance/config', getPerformanceConfig);

/*
 * @swagger
 * /admin/performance/config:
 *   put:
 *     summary: Update performance configuration (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               excludedPaths:
 *                 type: array
 *                 items:
 *                   type: string
 *     responses:
 *       200:
 *         description: Performance configuration updated.
 */
router.put('/performance/config', updatePerformanceConfig);

/*
 * @swagger
 * /admin/performance/web-vitals/raw/{id}:
 *   delete:
 *     summary: Delete a raw web vital metric (Admin only)
 *     tags: [Admin - Performance Metrics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Metric deleted.
 */
router.delete('/performance/web-vitals/raw/:id', deleteRawMetric);
router.delete('/performance/web-vitals/clear', clearMetrics);

/*
 * @swagger
 * /admin/dashboard/email-health:
 *   get:
 *     summary: Get email health statistics (Admin only)
 *     tags: [Admin - Dashboard Statistics]
 *     description: Retrieve statistics on email bounces, complaints, and unsubscribes.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Email health data.
 */
router.get('/dashboard/email-health', getEmailHealthData);

/*
 * @swagger
 * /admin/dashboard/visitors-by-date:
 *   get:
 *     summary: Get visitors by date (Admin only)
 *     tags: [Admin - Dashboard Statistics]
 *     description: Retrieve visitor statistics grouped by date for the admin dashboard.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Visitor data by date.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       date: { type: string, format: date, example: "2025-11-01" }
 *                       count: { type: number, example: 150 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     - date: "2025-11-01"
 *                       count: 150
 *                     - date: "2025-11-02"
 *                       count: 160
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
 *           fetch('/api/admin/dashboard/visitors-by-date', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/dashboard/visitors-by-date" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/dashboard/visitors-by-date', getVisitorsByDate);

/*
 * @swagger
 * /admin/dashboard/entity-growth:
 *   get:
 *     summary: Get entity growth statistics (Admin only)
 *     tags: [Admin - Dashboard Statistics]
 *     description: Retrieve statistics on the growth of entities over time for the admin dashboard.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Entity growth data.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       date: { type: string, format: date, example: "2025-11-01" }
 *                       newEntities: { type: number, example: 5 }
 *                       totalEntities: { type: number, example: 120 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     - date: "2025-11-01"
 *                       newEntities: 5
 *                       totalEntities: 120
 *                     - date: "2025-11-02"
 *                       newEntities: 3
 *                       totalEntities: 123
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
 *           fetch('/api/admin/dashboard/entity-growth', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/dashboard/entity-growth" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/dashboard/entity-growth', getEntityGrowth);

/**
 * @swagger
 * /admin/leads:
 *   post:
 *     summary: Create admin lead
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Created successfully.
 *   get:
 *     summary: Get admin leads
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Success.
 * /admin/leads/{leadId}:
 *   get:
 *     summary: Get admin lead by ID
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: leadId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success.
 *   put:
 *     summary: Update admin lead
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: leadId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success.
 *   delete:
 *     summary: Delete admin lead
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: leadId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success.
 * /admin/leads/{leadId}/activities:
 *   post:
 *     summary: Add activity to admin lead
 *     tags: [Admin - Leads]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: leadId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       201:
 *         description: Created successfully.
 */
router.post('/leads', createAdminLead);
router.get('/leads', getAdminLeads);
router.get('/leads/:leadId', getAdminLeadById);
router.put('/leads/:leadId', updateAdminLead);
router.post('/leads/:leadId/activities', addAdminLeadActivity);
router.delete('/leads/:leadId', deleteAdminLead);

/*
 * @swagger
 * /admin/dashboard/active-deactive-entities:
 *   get:
 *     summary: Get active/deactive entities count (Admin only)
 *     tags: [Admin - Dashboard Statistics]
 *     description: Retrieve the count of active and deactive entities for the admin dashboard.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active and deactive entities count.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: object
 *                   properties:
 *                     active: { type: number, example: 100 }
 *                     deactive: { type: number, example: 20 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     active: 100
 *                     deactive: 20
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
 *           fetch('/api/admin/dashboard/active-deactive-entities', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/dashboard/active-deactive-entities" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/dashboard/active-deactive-entities', getActiveDeactiveEntities);

/*
 * @swagger
 * /admin/dashboard/bookings-by-time:
 *   get:
 *     summary: Get bookings by time (Admin only)
 *     tags: [Admin - Dashboard Statistics]
 *     description: Retrieve booking statistics grouped by time for the admin dashboard.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Booking data by time.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       time: { type: string, example: "10:00-11:00" }
 *                       count: { type: number, example: 30 }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   data:
 *                     - time: "09:00-10:00"
 *                       count: 15
 *                     - time: "10:00-11:00"
 *                       count: 30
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
 *           fetch('/api/admin/dashboard/bookings-by-time', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/dashboard/bookings-by-time" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/dashboard/bookings-by-time', getBookingsByTime);

// Organisation management
/*
 * @swagger
 * tags:
 *   name: Admin - Organisation Management
 *   description: Admin-level operations for managing organisations
 */

/*
 * @swagger
 * /admin/organisations:
 *   post:
 *     summary: Create a new organisation (Admin only)
 *     tags: [Admin - Organisation Management]
 *     description: Allows an admin to create a new organisation.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - companyName
 *               - email
 *               - contact_no
 *               - owner
 *             properties:
 *               companyName: { type: string, example: "New Org Inc." }
 *               email: { type: string, format: email, example: "new.org@example.com" }
 *               contact_no: { type: string, example: "+919999999999" }
 *               owner: { type: string, example: "60d0fe4f5311236168a109c2" } # User ID of the owner
 *               companyType: { type: string, example: "Technology" }
 *               gstNumber: { type: string, example: "22AAAAA0000A1Z5" }
 *               website: { type: string, format: url, example: "https://www.neworg.com" }
 *               linkedin: { type: string, format: url, example: "https://www.linkedin.com/company/neworg" }
 *               instagram: { type: string, format: url, example: "https://www.instagram.com/neworg" }
 *               profileImage: { type: string, example: "https://example.com/neworg_profile.jpg" }
 *               address: { type: string, example: "60d0fe4f5311236168a109c1" } # Address ID
 *     responses:
 *       201:
 *         description: Organisation created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   companyName: "New Org Inc."
 *                   email: "new.org@example.com"
 *                   contact_no: "+919999999999"
 *                   owner: "60d0fe4f5311236168a109c2"
 *                   companyType: "Technology"
 *                   gstNumber: "22AAAAA0000A1Z5"
 *                   website: "https://www.neworg.com"
 *                   linkedin: "https://www.linkedin.com/company/neworg"
 *                   instagram: "https://www.instagram.com/neworg"
 *                   profileImage: "https://example.com/neworg_profile.jpg"
 *                   address: "60d0fe4f5311236168a109c1"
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
 *                   message: Missing required fields: companyName, email, contact_no, owner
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
 *         description: Forbidden (only admin can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators can create organisations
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
 *           fetch('/api/admin/organisations', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               companyName: "New Org Inc.",
 *               email: "new.org@example.com",
 *               contact_no: "+919999999999",
 *               owner: "60d0fe4f5311236168a109c2"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/admin/organisations" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"companyName": "New Org Inc.", "email": "new.org@example.com", "contact_no": "+919999999999", "owner": "60d0fe4f5311236168a109c2"}'
 *   get:
 *     summary: Get all organisations (Admin only)
 *     tags: [Admin - Organisation Management]
 *     description: Retrieve a list of all organisations.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of organisations.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     companyName: "New Org Inc."
 *                     email: "new.org@example.com"
 *                     contact_no: "+919999999999"
 *                     owner: "60d0fe4f5311236168a109c2"
 *                     companyType: "Technology"
 *                     gstNumber: "22AAAAA0000A1Z5"
 *                     website: "https://www.neworg.com"
 *                     linkedin: "https://www.linkedin.com/company/neworg"
 *                     instagram: "https://www.instagram.com/neworg"
 *                     profileImage: "https://example.com/neworg_profile.jpg"
 *                     address: "60d0fe4f5311236168a109c1"
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     companyName: "Another Org"
 *                     email: "another.org@example.com"
 *                     contact_no: "+918888888888"
 *                     owner: "60d0fe4f5311236168a109c4"
 *                     companyType: "Hospitality"
 *                     createdAt: "2025-10-20T10:00:00.000Z"
 *                     updatedAt: "2025-10-20T10:00:00.000Z"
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
 *           fetch('/api/admin/organisations', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/organisations" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.route('/organisations').post(adminCreateOrganisation).get(getAllOrganisations);

/*
 * @swagger
 * /admin/organisations/pending:
 *   get:
 *     summary: Get pending organisations (Admin only)
 *     tags: [Admin - Organisation Management]
 *     description: Retrieve a list of organisations with 'Pending' status.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of pending organisations.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     companyName: "Pending Org 1"
 *                     email: "pending1@example.com"
 *                     contact_no: "+919999999999"
 *                     status: "Pending"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     companyName: "Pending Org 2"
 *                     email: "pending2@example.com"
 *                     contact_no: "+918888888888"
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
 *           fetch('/api/admin/organisations/pending', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/organisations/pending" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/organisations/pending', getPendingOrganisations);

/*
 * @swagger
 * /admin/organisations/{organisationId}:
 *   get:
 *     summary: Get organisation by ID (Admin only) -
 *     tags: [Admin - Organisation Management]
 *     description: Retrieve details of a specific organisation by its ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation to retrieve.
 *     responses:
 *       200:
 *         description: Organisation details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   companyName: "New Org Inc."
 *                   email: "new.org@example.com"
 *                   contact_no: "+919999999999"
 *                   owner: "60d0fe4f5311236168a109c2"
 *                   companyType: "Technology"
 *                   gstNumber: "22AAAAA0000A1Z5"
 *                   website: "https://www.neworg.com"
 *                   linkedin: "https://www.linkedin.com/company/neworg"
 *                   instagram: "https://www.instagram.com/neworg"
 *                   profileImage: "https://example.com/neworg_profile.jpg"
 *                   address: "60d0fe4f5311236168a109c1"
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
 *         description: Organisation not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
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
 *           fetch('/api/admin/organisations/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X GET "http://localhost:3000/api/admin/organisations/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'

/*
 * @swagger
 * /admin/organisations/{organisationId}:
 *   delete:
 *     summary: Delete an organisation (Admin only)
 *     tags: [Admin - Organisation Management]
 *     description: Deletes an organisation by its ID. This is typically a soft delete.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation to delete.
 *     responses:
 *       200:
 *         description: Organisation deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Organisation deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Organisation deleted successfully"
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
 *                   message: Forbidden - Only administrators can delete organisations
 *       404:
 *         description: Organisation not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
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
 *           fetch('/api/admin/organisations/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X DELETE "http://localhost:3000/api/admin/organisations/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.route('/organisations/:organisationId').get(getOrganisationById).delete(deleteOrganisation);
/**
 * @swagger
 * /admin/organisations/{organisationId}/restore:
 *   patch:
 *     summary: Restore an organisation
 *     tags: [Admin - Organisation Management]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success.
 */
router.patch('/organisations/:organisationId/restore', restoreOrganisation);

/*
 * @swagger
 * /admin/organisations/{organisationId}/verify:
 *   put:
 *     summary: Verify an organisation (Admin only)
 *     tags: [Admin - Organisation Management]
 *     description: Sets the status of an organisation to 'Verified'.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: organisationId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the organisation to verify.
 *     responses:
 *       200:
 *         description: Organisation verified successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Organisation verified successfully" }
 *                 organisation:
 *                   $ref: '#/components/schemas/Organisation'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Organisation verified successfully"
 *                   organisation:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     companyName: "New Org Inc."
 *                     status: "Verified"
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
 *                   message: Forbidden - Only administrators can verify organisations
 *       404:
 *         description: Organisation not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Organisation not found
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
 *           fetch('/api/admin/organisations/60d0fe4f5311236168a109c0/verify', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/organisations/60d0fe4f5311236168a109c0/verify" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/organisations/:organisationId/verify', verifyOrganisation);

// Employee management

// Admin Entity management
/*
 * @swagger
 * tags:
 *   name: Admin - Entity Management
 *   description: Admin-level operations for managing entities (restaurants/venues)
 */

/*
 * @swagger
 * /admin/entities:
 *   get:
 *     summary: Get all entities for admin (Admin only)
 *     tags: [Admin - Entity Management]
 *     description: Retrieve a list of all entities, accessible only by administrators.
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
 *           fetch('/api/admin/admin/entities', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/admin/entities" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/admin/entities', getAllEntitiesForAdmin);

/*
 * @swagger
 * /admin/entity/status/{entityId}:
 *   put:
 *     summary: Approve or reject an entity (Admin only)
 *     tags: [Admin - Entity Management]
 *     description: Allows an admin to change the approval status of an entity.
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
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Entity status updated successfully" }
 *                 entity:
 *                   $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Entity status updated successfully"
 *                   entity:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     name: "Restaurant A"
 *                     status: "Approved"
 *       400:
 *         description: Bad Request - Invalid status provided.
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
 *         description: Entity not found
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
 *           fetch('/api/admin/admin/entity/status/60d0fe4f5311236168a109c0', {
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
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/admin/entity/status/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"status": "Approved"}'
 * */
router.put('/admin/entity/status/:entityId', approveRejectEntity);

/*
 * @swagger
 * /admin/entity/{entityId}:
 *   delete:
 *     summary: Delete an entity (Admin only)
 *     tags: [Admin - Entity Management]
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
 *         description: Entity not found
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
 *           fetch('/api/admin/admin/entity/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/admin/admin/entity/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.delete('/admin/entity/:entityId', deleteEntity);
/**
 * @swagger
 * /admin/admin/entity/{entityId}/restore:
 *   patch:
 *     summary: Restore an entity
 *     tags: [Admin - Entity Management]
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
 *         description: Success.
 */
router.patch('/admin/entity/:entityId/restore', restoreEntity);

// Audit management
/*
 * @swagger
 * tags:
 *   name: Admin - Audit Management
 *   description: Admin-level operations for managing entity audits (amenities, space types, GST)
 */

/*
 * @swagger
 * /admin/audits:
 *   get:
 *     summary: Get all audits (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Retrieve a list of all audit records across entities.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of audit records.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object # This would ideally be a more specific Audit schema if one existed
 *                 properties:
 *                   entityId: { type: string, example: "60d0fe4f5311236168a109c0" }
 *                   amenities: { type: array, items: { $ref: '#/components/schemas/AuditItem' } }
 *                   spacetypes: { type: array, items: { $ref: '#/components/schemas/AuditItem' } }
 *                   gst: { $ref: '#/components/schemas/AuditItem' }
 *             examples:
 *               success:
 *                 value:
 *                   - entityId: "60d0fe4f5311236168a109c0"
 *                     amenities:
 *                       - name: "WiFi"
 *                         status: "Pending"
 *                     spacetypes:
 *                       - name: "Cafe"
 *                         status: "Approved"
 *                     gst:
 *                       status: "Pending"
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
 *           fetch('/api/admin/audits', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/audits" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.route('/audits').get(getAllAudits);

/*
 * @swagger
 * /admin/audits/{entityId}:
 *   get:
 *     summary: Get audit details for a specific entity (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Retrieve all audit-related information for a given entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve audit details for.
 *     responses:
 *       200:
 *         description: Audit details for the entity.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 entityId: { type: string, example: "60d0fe4f5311236168a109c0" }
 *                 amenities: { type: array, items: { $ref: '#/components/schemas/AuditItem' } }
 *                 spacetypes: { type: array, items: { $ref: '#/components/schemas/AuditItem' } }
 *                 gst: { $ref: '#/components/schemas/AuditItem' }
 *             examples:
 *               success:
 *                 value:
 *                   entityId: "60d0fe4f5311236168a109c0"
 *                   amenities:
 *                     - name: "WiFi"
 *                       status: "Pending"
 *                   spacetypes:
 *                     - name: "Cafe"
 *                       status: "Approved"
 *                   gst:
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
 *       404:
 *         description: Entity not found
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
 *           fetch('/api/admin/audits/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/audits/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.route('/audits/:entityId').get(getAuditById);

/*
 * @swagger
 * /admin/audits/amenity/{entityId}/{amenityId}/approve:
 *   put:
 *     summary: Approve an amenity audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Approves a specific amenity audit for an entity.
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
 *         description: ID of the amenity to approve.
 *     responses:
 *       200:
 *         description: Amenity audit approved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Amenity audit approved successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Amenity audit approved successfully"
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
 *                   message: Forbidden - Only administrators can approve amenity audits
 *       404:
 *         description: Entity or Amenity not found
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
 *                   message: Amenity not found for this entity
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
 *           fetch('/api/admin/audits/amenity/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/approve', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/amenity/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/approve" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/amenity/:entityId/:amenityId/approve', approveAmenityAudit);

/*
 * @swagger
 * /admin/audits/amenity/{entityId}/{amenityId}/reject:
 *   put:
 *     summary: Reject an amenity audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Rejects a specific amenity audit for an entity.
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
 *         description: ID of the amenity to reject.
 *     responses:
 *       200:
 *         description: Amenity audit rejected successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Amenity audit rejected successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Amenity audit rejected successfully"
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
 *                   message: Forbidden - Only administrators can reject amenity audits
 *       404:
 *         description: Entity or Amenity not found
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
 *                   message: Amenity not found for this entity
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
 *           fetch('/api/admin/audits/amenity/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/reject', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/amenity/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/reject" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/amenity/:entityId/:amenityId/reject', rejectAmenityAudit);

/*
 * @swagger
 * /admin/audits/spacetype/{entityId}/{spacetypeId}/approve:
 *   put:
 *     summary: Approve a space type audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Approves a specific space type audit for an entity.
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
 *         name: spacetypeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the space type to approve.
 *     responses:
 *       200:
 *         description: Space type audit approved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Space type audit approved successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Space type audit approved successfully"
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
 *                   message: Forbidden - Only administrators can approve space type audits
 *       404:
 *         description: Entity or Space Type not found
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
 *                   message: Space type not found for this entity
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
 *           fetch('/api/admin/audits/spacetype/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/approve', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/spacetype/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/approve" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/spacetype/:entityId/:spacetypeId/approve', approveSpaceTypeAudit);

/*
 * @swagger
 * /admin/audits/spacetype/{entityId}/{spacetypeId}/reject:
 *   put:
 *     summary: Reject a space type audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Rejects a specific space type audit for an entity.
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
 *         name: spacetypeId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the space type to reject.
 *     responses:
 *       200:
 *         description: Space type audit rejected successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Space type audit rejected successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Space type audit rejected successfully"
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
 *                   message: Forbidden - Only administrators can reject space type audits
 *       404:
 *         description: Entity or Space Type not found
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
 *                   message: Space type not found for this entity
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
 *           fetch('/api/admin/audits/spacetype/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/reject', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/spacetype/60d0fe4f5311236168a109c0/60d0fe4f5311236168a109c1/reject" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/spacetype/:entityId/:spacetypeId/reject', rejectSpaceTypeAudit);

/*
 * @swagger
 * /admin/audits/gst/{entityId}/approve:
 *   put:
 *     summary: Approve GST audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Approves the GST audit for an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity.
 *     responses:
 *       200:
 *         description: GST audit approved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "GST audit approved successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "GST audit approved successfully"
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
 *                   message: Forbidden - Only administrators can approve GST audits
 *       404:
 *         description: Entity not found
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
 *           fetch('/api/admin/audits/gst/60d0fe4f5311236168a109c0/approve', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/gst/60d0fe4f5311236168a109c0/approve" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/gst/:entityId/approve', approveGstAudit);

/*
 * @swagger
 * /admin/audits/gst/{entityId}/reject:
 *   put:
 *     summary: Reject GST audit (Admin only)
 *     tags: [Admin - Audit Management]
 *     description: Rejects the GST audit for an entity.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity.
 *     responses:
 *       200:
 *         description: GST audit rejected successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "GST audit rejected successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "GST audit rejected successfully"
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
 *                   message: Forbidden - Only administrators can reject GST audits
 *       404:
 *         description: Entity not found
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
 *           fetch('/api/admin/audits/gst/60d0fe4f5311236168a109c0/reject', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/audits/gst/60d0fe4f5311236168a109c0/reject" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/audits/gst/:entityId/reject', rejectGstAudit);

// Booking management
/*
 * @swagger
 * tags:
 *   name: Admin - Booking Management
 *   description: Admin-level operations for managing bookings
 */

/*
 * @swagger
 * /admin/bookings:
 *   get:
 *     summary: Get all bookings (Admin & Entity Manager only)
 *     tags: [Admin - Booking Management]
 *     description: Retrieve a list of all bookings. Accessible by admins and entity managers.
 *     security:
 *       - bearerAuth: []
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
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     user_id: "60d0fe4f5311236168a109c1"
 *                     entity_id: "60d0fe4f5311236168a109c2"
 *                     booking_type: "Day"
 *                     status: "Confirmed"
 *                   - _id: "60d0fe4f5311236168a109c3"
 *                     user_id: "60d0fe4f5311236168a109c4"
 *                     entity_id: "60d0fe4f5311236168a109c5"
 *                     booking_type: "Hourly"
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
 *         description: Forbidden (only admin or entity manager can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators or entity managers can access this resource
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
 *           fetch('/api/admin/bookings', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_OR_ENTITY_MANAGER_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/bookings" -H 'Authorization: Bearer YOUR_ADMIN_OR_ENTITY_MANAGER_JWT_TOKEN'
 * */
router.get('/bookings', authorize(['admin', 'entity_manager']), getAllBookings);

/*
 * @swagger
 * /admin/bookings/{bookingId}:
 *   put:
 *     summary: Update booking status (Admin & Entity Manager only)
 *     tags: [Admin - Booking Management]
 *     description: Update the status of a specific booking. Accessible by admins and entity managers.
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
 *                 enum: [Pending, Confirmed, Cancelled, Completed]
 *                 example: Confirmed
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
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   user_id: "60d0fe4f5311236168a109c1"
 *                   entity_id: "60d0fe4f5311236168a109c2"
 *                   booking_type: "Day"
 *                   status: "Confirmed"
 *       400:
 *         description: Bad Request - Invalid status provided.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidStatus:
 *                 value:
 *                   success: false
 *                   message: Invalid status provided. Must be one of [Pending, Confirmed, Cancelled, Completed]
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
 *         description: Forbidden (only admin or entity manager can access)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Only administrators or entity managers can update booking status
 *       404:
 *         description: Booking not found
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
 *           fetch('/api/admin/bookings/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_OR_ENTITY_MANAGER_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               status: "Confirmed"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/admin/bookings/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_OR_ENTITY_MANAGER_JWT_TOKEN' -d '{"status": "Confirmed"}'

/*
 * @swagger
 * /admin/bookings/{bookingId}:
 *   delete:
 *     summary: Delete a booking (Admin only)
 *     tags: [Admin - Booking Management]
 *     description: Deletes a specific booking by its ID. Accessible only by admins.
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
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Booking deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Booking deleted successfully"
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
 *                   message: Forbidden - Only administrators can delete bookings
 *       404:
 *         description: Booking not found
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
 *           fetch('/api/admin/bookings/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X DELETE "http://localhost:3000/api/admin/bookings/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router
  .route('/bookings/:bookingId')
  .put(authorize(['admin', 'entity_manager']), updateBookingStatus)
  .delete(authorize(['admin']), deleteBooking);

// User management
/*
 * @swagger
 * tags:
 *   name: Admin - User Management
 *   description: Admin-level operations for managing users
 */

/*
 * @swagger
 * /admin/users:
 *   get:
 *     summary: Get all users (Admin only)
 *     tags: [Admin - User Management]
 *     description: Retrieve a list of all registered users.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of users.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "user"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Jane Smith"
 *                     email: "jane.smith@example.com"
 *                     role: "professional"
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
 *           fetch('/api/admin/users', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/admin/users" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.get('/users', getAllUsers);
router.get('/users/export', exportUsers);

/*
 * @swagger
 * /admin/users/{userId}:
 *   put:
 *     summary: Update user details (Admin only)
 *     tags: [Admin - User Management]
 *     description: Allows an admin to update details of a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Jane Doe" }
 *               email: { type: string, format: email, example: "jane.doe@example.com" }
 *               contact_no: { type: string, example: "+919876543210" }
 *               role: { type: string, enum: [user, professional, entity, admin, entity_manager], example: "professional" }
 *               isVerified: { type: boolean, example: true }
 *               status: { type: string, enum: [Active, Block], example: "Active" }
 *     responses:
 *       200:
 *         description: User details updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Jane Doe"
 *                   email: "jane.doe@example.com"
 *                   contact_no: "+919876543210"
 *                   role: "professional"
 *                   isVerified: true
 *                   status: "Active"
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
 *                   message: Invalid role provided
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
 *                   message: Forbidden - Only administrators can update user details
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/users/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Jane Doe",
 *               email: "jane.doe@example.com",
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
  *       - lang: "cURL"
  *         source: |
  *           curl -X PUT "http://localhost:3000/api/admin/users/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"name": "Jane Doe", "email": "jane.doe@example.com", "role": "professional"}'
/*
 * @swagger
 * /admin/users/{userId}:
 *   put:
 *     summary: Update user details (Admin only)
 *     tags: [Admin - User Management]
 *     description: Allows an admin to update details of a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string, example: "Jane Doe" }
 *               email: { type: string, format: email, example: "jane.doe@example.com" }
 *               contact_no: { type: string, example: "+919876543210" }
 *               role: { type: string, enum: [user, professional, entity, admin, entity_manager], example: "professional" }
 *               isVerified: { type: boolean, example: true }
 *               status: { type: string, enum: [Active, Block], example: "Active" }
 *     responses:
 *       200:
 *         description: User details updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Jane Doe"
 *                   email: "jane.doe@example.com"
 *                   contact_no: "+919876543210"
 *                   role: "professional"
 *                   isVerified: true
 *                   status: "Active"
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
 *                   message: Invalid role provided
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
 *                   message: Forbidden - Only administrators can update user details
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/users/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Jane Doe",
 *               email: "jane.doe@example.com",
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT
 *             http://localhost:3000/api/admin/users/60d0fe4f5311236168a109c0 \
 *             -H 'Content-Type: application/json' \
 *             -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' \
 *             -d '{ \
 *                   "name": "Jane Doe", \
 *                   "email": "jane.doe@example.com", \
 *                   "role": "professional" \
 *                 }'
 */
router.put('/users/:userId', updateUserDetails);
/*
 * @swagger
 * /admin/users/{userId}:
 *   delete:
 *     summary: Delete a user (Admin only)
 *     tags: [Admin - User Management]
 *     description: Deletes a specific user by their ID. This is typically a soft delete.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to delete.
 *     responses:
 *       200:
 *         description: User deleted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "User deleted successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "User deleted successfully"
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
 *                   message: Forbidden - Only administrators can delete users
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/users/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/admin/users/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.delete('/users/:userId', deleteUser);
/**
 * @swagger
 * /admin/users/{userId}/restore:
 *   patch:
 *     summary: Restore a user
 *     tags: [Admin - User Management]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success.
 */
router.patch('/users/:userId/restore', restoreUser);

/*
 * @swagger
 * /admin/users/{userId}/block:
 *   put:
 *     summary: Block a user (Admin only)
 *     tags: [Admin - User Management]
 *     description: Blocks a specific user by their ID, changing their status to 'Block'.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user to block.
 *     responses:
 *       200:
 *         description: User blocked successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "User blocked successfully" }
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "User blocked successfully"
 *                   user:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     status: "Block"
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
 *                   message: Forbidden - Only administrators can block users
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/users/60d0fe4f5311236168a109c0/block', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/users/60d0fe4f5311236168a109c0/block" -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
 * */
router.put('/users/:userId/block', blockUser);

/*
 * @swagger
 * /admin/users/{userId}/role:
 *   put:
 *     summary: Change user role (Admin only)
 *     tags: [Admin - User Management]
 *     description: Changes the role of a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the user whose role is to be changed.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - role
 *             properties:
 *               role:
 *                 type: string
 *                 enum: [user, professional, entity, admin, entity_manager]
 *                 example: entity_manager
 *     responses:
 *       200:
 *         description: User role updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "User role updated successfully" }
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "User role updated successfully"
 *                   user:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "entity_manager"
 *       400:
 *         description: Bad Request - Invalid role provided.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidRole:
 *                 value:
 *                   success: false
 *                   message: Invalid role provided. Must be one of [user, professional, entity, admin, entity_manager]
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
 *                   message: Forbidden - Only administrators can change user roles
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/users/60d0fe4f5311236168a109c0/role', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               role: "entity_manager"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/admin/users/60d0fe4f5311236168a109c0/role" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"role": "entity_manager"}'
 * */
router.put('/users/:userId/role', changeUserRole);

// Notification management
/*
 * @swagger
 * tags:
 *   name: Admin - Notification Management
 *   description: Admin-level operations for sending notifications
 */

/*
 * @swagger
 * /admin/notifications/send-to-user:
 *   post:
 *     summary: Send notification to a specific user (Admin only)
 *     tags: [Admin - Notification Management]
 *     description: Allows an admin to send a custom notification to a single user.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - title
 *               - message
 *             properties:
 *               userId:
 *                 type: string
 *                 description: ID of the user to receive the notification.
 *                 example: 60d0fe4f5311236168a109c0
 *               title:
 *                 type: string
 *                 description: Title of the notification.
 *                 example: Important Update
 *               message:
 *                 type: string
 *                 description: Content of the notification.
 *                 example: Your booking for tomorrow has been confirmed.
 *     responses:
 *       200:
 *         description: Notification sent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Notification sent successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Notification sent successfully"
 *       400:
 *         description: Bad Request - Missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: Missing required fields: userId, title, message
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
 *                   message: Forbidden - Only administrators can send notifications
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: User not found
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
 *           fetch('/api/admin/notifications/send-to-user', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               userId: "60d0fe4f5311236168a109c0",
 *               title: "Important Update",
 *               message: "Your booking for tomorrow has been confirmed."
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/admin/notifications/send-to-user" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"userId": "60d0fe4f5311236168a109c0", "title": "Important Update", "message": "Your booking for tomorrow has been confirmed."}'
 * */
router.post('/notifications/send-to-user', sendNotificationToUser);

/*
 * @swagger
 * /admin/notifications/send-to-all-professionals:
 *   post:
 *     summary: Send notification to all professionals (Admin only)
 *     tags: [Admin - Notification Management]
 *     description: Allows an admin to send a custom notification to all users with the 'professional' role.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - title
 *               - message
 *             properties:
 *               title:
 *                 type: string
 *                 description: Title of the notification.
 *                 example: New Opportunity
 *               message:
 *                 type: string
 *                 description: Content of the notification.
 *                 example: Exciting new projects are available for professionals.
 *     responses:
 *       200:
 *         description: Notification sent successfully to all professionals.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Notification sent to all professionals successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Notification sent to all professionals successfully"
 *       400:
 *         description: Bad Request - Missing required fields.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: Missing required fields: title, message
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
 *                   message: Forbidden - Only administrators can send notifications to all professionals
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
 *           fetch('/api/admin/notifications/send-to-all-professionals', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_ADMIN_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               title: "New Opportunity",
 *               message: "Exciting new projects are available for professionals."
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST "http://localhost:3000/api/admin/notifications/send-to-all-professionals" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN' -d '{"title": "New Opportunity", "message": "Exciting new projects are available for professionals."}'
 * */
router.post('/notifications/send-to-all-professionals', sendNotificationToAllProfessionals);

router.get('/subscriptions', getAllActiveSubscriptions);

router.get('/subscriptions/:id', getSubscriptionById);

// Support Ticket Management Routes
const {
  getAllSupportTickets,
  getSupportTicketById,
  updateTicketStatus,
  respondToTicket,
} = require('../controllers/supportTicketController');

const {
  createCampaign,
  getAllCampaigns,
  sendCampaignNow,
  getAudienceEstimate,
  getAudiencePreview,
  deleteCampaign,
} = require('../controllers/campaignController');

/**
 * @swagger
 * tags:
 *   name: Admin - Support Tickets
 *   description: Admin-level operations for managing support tickets
 */

/**
 * @swagger
 * /admin/support-tickets:
 *   get:
 *     summary: Get all support tickets (Admin only)
 *     tags: [Admin - Support Tickets]
 *     description: Retrieve all support tickets with optional filtering
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [OPEN, IN_PROGRESS, RESOLVED, CLOSED]
 *         description: Filter by status
 *       - in: query
 *         name: priority
 *         schema:
 *           type: string
 *           enum: [LOW, MEDIUM, HIGH]
 *         description: Filter by priority
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *           enum: [BOOKING_ISSUE, PAYMENT_DISPUTE, TECHNICAL_ISSUE, OTHER]
 *         description: Filter by category
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search in subject and description
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *     responses:
 *       200:
 *         description: List of support tickets
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 */
router.get('/support-tickets', getAllSupportTickets);

/**
 * @swagger
 * /admin/support-tickets/{id}:
 *   get:
 *     summary: Get support ticket by ID (Admin only)
 *     tags: [Admin - Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Support ticket details
 *       404:
 *         description: Ticket not found
 */
router.get('/support-tickets/:id', getSupportTicketById);

/**
 * @swagger
 * /admin/support-tickets/{id}/status:
 *   put:
 *     summary: Update ticket status (Admin only)
 *     tags: [Admin - Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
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
 *               status:
 *                 type: string
 *                 enum: [OPEN, IN_PROGRESS, RESOLVED, CLOSED]
 *     responses:
 *       200:
 *         description: Status updated successfully
 *       400:
 *         description: Invalid status
 *       404:
 *         description: Ticket not found
 */
router.put('/support-tickets/:id/status', updateTicketStatus);

/**
 * @swagger
 * /admin/support-tickets/{id}/respond:
 *   put:
 *     summary: Add admin response to ticket (Admin only)
 *     tags: [Admin - Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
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
 *               - adminResponse
 *             properties:
 *               adminResponse:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [OPEN, IN_PROGRESS, RESOLVED, CLOSED]
 *     responses:
 *       200:
 *         description: Response added successfully
 *       400:
 *         description: Response is required
 *       404:
 *         description: Ticket not found
 */
router.put('/support-tickets/:id/respond', respondToTicket);

// Transaction Management Routes
router.get('/transactions/payments', getAllPaymentTransactions);
router.get('/transactions/wallet', getAllWalletTransactions);
router.post('/transactions/payments/:transactionId/refund', issueManualRefund);
router.get('/transactions/stats', getTransactionStats);
// Credits Ledger: aggregate credit balances across all users + per-user drill-down
// TODO (Option B long-term): When QR/wallet Razorpay charges need to appear in PaymentTransactions tab,
//   implement dual-write in walletFinalizationService — create a PaymentTransaction(type: 'wallet_topup')
//   alongside every WalletTransaction that involves a real Razorpay paymentId.
router.get('/transactions/credits', getAdminCreditsSummary);
router.get('/transactions/credits/:userId', getAdminUserCreditDetail);

// Email Campaign Management Routes
router.post('/email-campaigns', createCampaign);
router.get('/email-campaigns', getAllCampaigns);
// NOTE: specific routes must come before parameterized /:campaignId routes
router.post('/email-campaigns/audience-estimate', getAudienceEstimate);
router.post('/email-campaigns/audience-preview', getAudiencePreview);
router.post('/email-campaigns/:campaignId/send', sendCampaignNow);
router.delete('/email-campaigns/:campaignId', deleteCampaign);

// Magic Login Route
router.post('/users/:userId/magic-link', generateMagicLinkToken);

// Networking Hub Management Routes
router.get('/networking/connections', getAllConnections);
router.put('/networking/connections/:id/sever', severConnection);
router.get('/networking/conversations', getAllConversations);
router.get('/networking/conversations/:id/messages', getConversationMessages);
router.delete('/networking/messages/:id', deleteMessage);
router.get('/networking/community-posts', getAllCommunityPosts);
router.delete('/networking/community-posts/:id', deleteCommunityPost);

// ─── Commission Rules Engine ─────────────────────────────────────────────────
router.get('/commission-rules', listRules);
router.get('/commission-rules/simulate', simulateRule); // GET also supported for quick tests
router.post('/commission-rules/simulate', simulateRule);
router.get('/commission-rules/:id', getRuleById);
router.post('/commission-rules', createRule);
router.put('/commission-rules/:id', updateRule);
router.delete('/commission-rules/:id', deactivateRule);

// Platform Revenue Ledger
router.get('/platform-revenue', getPlatformRevenue);
// ─────────────────────────────────────────────────────────────────────────────


module.exports = router;
