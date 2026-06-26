const express = require('express');
const { validateMongooseId, validateEntityId } = require('../middlewares/validators');
const { auth } = require('../middlewares/auth');
const {
  getUserDetails,
  updateUserDetails,
  blockUser,
  changeUserRole,
  deleteUser,
  getUserDetailsById,
  searchUsers,
  registerDevice,
  updateTourStatus,
} = require('../controllers/user');
const {
  toggleWishlist,
  getWishlist,
  getWishlistIds,
} = require('../controllers/wishlistController');
const {
  markNotificationAsOpened,
  getUserNotifications,
  clearUserNotifications,
} = require('../controllers/notificationController');

const userRouter = express.Router();

// Reusable validators
const validateUserId = validateEntityId('userId', 'Entity');
const validateNotificationId = validateEntityId('notificationId', 'Notification');

// Apply auth middleware to all routes
userRouter.use(auth);

userRouter.post('/register-device', registerDevice);

// User profile routes
/**
 * @swagger
 * tags:
 *   name: User Management
 *   description: API for managing user profiles and actions
 */

/**
 * @swagger
 * /user/profile:
 *   get:
 *     summary: Get authenticated user's profile
 *     tags: [User Management]
 *     description: Retrieves the profile details of the currently authenticated user.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "John Doe"
 *                   email: "john.doe@example.com"
 *                   role: "professional"
 *                   contact_no: "+919876543210"
 *                   profile_img: "https://example.com/profile.jpg"
 *                   designation: "Software Engineer"
 *                   dob: "1990-01-01T00:00:00.000Z"
 *                   bio: "Passionate about coding."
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
 *           fetch('/api/user/profile', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/user/profile" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
userRouter.get('/profile', getUserDetails);
/**
 * @swagger
 * /user/profile:
 *   put:
 *     summary: Update authenticated user's profile
 *     tags: [User Management]
 *     description: Updates the profile details of the currently authenticated user.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: 'string', example: "Jane Doe" }
 *               contact_no: { type: 'string', example: "+919876543210" }
 *               profile_img: { type: 'string', example: "https://example.com/new_profile.jpg" }
 *               designation: { type: 'string', example: "Senior Developer" }
 *               dob: { type: 'string', format: date, example: "1990-01-01" }
 *               bio: { type: 'string', example: "Passionate about coding and open source." }
 *     responses:
 *       200:
 *         description: User profile updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "Jane Doe"
 *                   email: "john.doe@example.com"
 *                   role: "professional"
 *                   contact_no: "+919876543210"
 *                   profile_img: "https://example.com/new_profile.jpg"
 *                   designation: "Senior Developer"
 *                   dob: "1990-01-01T00:00:00.000Z"
 *                   bio: "Passionate about coding and open source."
 *                   createdAt: "2025-11-01T10:00:00.000Z"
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
 *                   message: Invalid contact number format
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
 *           fetch('/api/user/profile', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               name: "Jane Doe",
 *               contact_no: "+919876543210"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/user/profile" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"name": "Jane Doe", "contact_no": "+919876543210"}'
 * */
userRouter.put('/profile', updateUserDetails);

/**
 * @swagger
 * /user/tour-status:
 *   put:
 *     summary: Update tour status
 *     tags: [User Management]
 *     description: Updates the tour guide status for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               status: { type: 'string', enum: ['completed', 'skipped'], example: "completed" }
 *     responses:
 *       200:
 *         description: Tour status updated successfully.
 *       400:
 *         description: Bad Request
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 * */
userRouter.put('/tour-status', updateTourStatus);
/**
 * @swagger
 * /user/search:
 *   get:
 *     summary: Search for users
 *     tags: [User Management]
 *     description: Searches for users based on query parameters (e.g., name, email, role).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: 'string'
 *         description: Search query string (e.g., user name, email).
 *         example: "John Doe"
 *       - in: query
 *         name: role
 *         schema:
 *           type: 'string'
 *           enum: [entity_manager, admin, referral_partner, professional, organisation, employee, org_admin, archived_employee, manager]
 *         description: Filter by user role.
 *         example: "professional"
 *     responses:
 *       200:
 *         description: A list of users matching the search criteria.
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
 *                     role: "professional"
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
 *           fetch('/api/user/search?q=John&role=professional', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/user/search?q=John&role=professional" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
userRouter.get('/search', searchUsers);

// User management routes
/**
 * @swagger
 * /user/{userId}:
 *   get:
 *     summary: Get user details by ID
 *     tags: [User Management]
 *     description: Retrieves the profile details of a specific user by their ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: 'string'
 *         required: true
 *         description: ID of the user to retrieve.
 *     responses:
 *       200:
 *         description: User profile details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "John Doe"
 *                   email: "john.doe@example.com"
 *                   role: "professional"
 *                   contact_no: "+919876543210"
 *                   profile_img: "https://example.com/profile.jpg"
 *                   designation: "Software Engineer"
 *                   dob: "1990-01-01T00:00:00.000Z"
 *                   bio: "Passionate about coding."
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Access denied
 *       404:
 *         description: User not found.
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
 *           fetch('/api/user/60d0fe4f5311236168a109c0', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/user/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 *   delete:
 *     summary: Delete a user
 *     tags: [User Management]
 *     description: Deletes a specific user by their ID. This is typically a soft delete.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: 'string'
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Access denied
 *       404:
 *         description: User not found.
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
 *           fetch('/api/user/60d0fe4f5311236168a109c0', {
 *             method: 'DELETE',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X DELETE "http://localhost:3000/api/user/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 */
userRouter
  .route('/:userId')
  .get(validateUserId, getUserDetailsById)
  .delete(validateUserId, deleteUser);

/**
 * @swagger
 * /user/block/{userId}:
 *   put:
 *     summary: Block a user
 *     tags: [User Management]
 *     description: Blocks a specific user by their ID.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: 'string'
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
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "User blocked successfully"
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: User not found.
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
 *           fetch('/api/user/block/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/user/block/60d0fe4f5311236168a109c0" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
userRouter.put('/block/:userId', validateUserId, blockUser);
/**
 * @swagger
 * /user/role/{userId}:
 *   put:
 *     summary: Change user role
 *     tags: [User Management]
 *     description: Changes the role of a specific user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         schema:
 *           type: 'string'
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
 *                 type: 'string'
 *                 enum: [entity_manager, admin, referral_partner, professional, organisation, employee, org_admin, archived_employee, manager]
 *                 example: professional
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
 *                     role: "professional"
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
 *         description: Forbidden
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               Forbidden:
 *                 value:
 *                   success: false
 *                   message: Forbidden - Access denied
 *       404:
 *         description: User not found.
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
 *           fetch('/api/user/role/60d0fe4f5311236168a109c0', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               role: "professional"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/user/role/60d0fe4f5311236168a109c0" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"role": "professional"}'
 * */
userRouter.put('/role/:userId', validateUserId, changeUserRole);

// User notifications
/**
 * @swagger
 * /user/profile/notifications:
 *   get:
 *     summary: Get user notifications
 *     tags: [User Management]
 *     description: Retrieves a list of notifications for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: A list of user notifications.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Notification'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     type: "booking_confirmation"
 *                     message: "Your booking has been confirmed."
 *                     read: false
 *                     createdAt: "2025-11-01T10:00:00.000Z"
 *                     updatedAt: "2025-11-01T10:00:00.000Z"
 *                   - _id: "60d0fe4f5311236168a109c2"
 *                     userId: "60d0fe4f5311236168a109c1"
 *                     type: "promotional"
 *                     message: "New offer available!"
 *                     read: true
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
 *           fetch('/api/user/profile/notifications', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/user/profile/notifications" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
userRouter.get('/profile/notifications', getUserNotifications);
/**
 * @swagger
 * /user/profile/notifications/{notificationId}/open:
 *   put:
 *     summary: Mark notification as opened
 *     tags: [User Management]
 *     description: Marks a specific notification as opened for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: notificationId
 *         schema:
 *           type: 'string'
 *         required: true
 *         description: ID of the notification to mark as opened.
 *     responses:
 *       200:
 *         description: Notification marked as opened successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Notification marked as opened" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Notification marked as opened"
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
 *                   message: Forbidden - Access denied
 *       404:
 *         description: Notification not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Notification not found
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
 *           fetch('/api/user/profile/notifications/60d0fe4f5311236168a109c0/open', {
 *             method: 'PUT',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/user/profile/notifications/60d0fe4f5311236168a109c0/open" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 * */
userRouter.put(
  '/profile/notifications/:notificationId/open',
  validateNotificationId,
  markNotificationAsOpened,
);
userRouter.delete('/profile/notifications/clear', clearUserNotifications);

// Wishlist routes
userRouter.post('/wishlist/:entityId', toggleWishlist);
userRouter.get('/wishlist', getWishlist);
userRouter.get('/wishlist/ids', getWishlistIds);

module.exports = userRouter;
