const express = require('express');
const {
  getNotificationPreferences,
  updateNotificationPreferences,
} = require('../controllers/notificationPreferencesController');

const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Notification Preferences
 *   description: API for managing user notification preferences
 */

/**
 * @swagger
 * /user/notification-preferences:
 *   get:
 *     summary: Get user notification preferences
 *     tags: [Notification Preferences]
 *     description: Retrieves the notification preferences for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User notification preferences.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 preferences:
 *                   $ref: '#/components/schemas/User/properties/notificationPreferences'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   preferences:
 *                     receivePushNotifications: true
 *                     receiveEmailNotifications: true
 *                     receiveSmsNotifications: false
 *                     preferredChannels: ["push", "email"]
 *                     notificationTypes:
 *                       booking: true
 *                       promotional: true
 *                       general: true
 *                       invitation: true
 *                     quietHours:
 *                       enabled: false
 *                       startTime: "22:00"
 *                       endTime: "08:00"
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
 *           fetch('/api/user/notification-preferences', {
 *             method: 'GET',
 *             headers: {
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             }
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/user/notification-preferences" -H 'Authorization: Bearer YOUR_JWT_TOKEN'
 *   put:
 *     summary: Update user notification preferences
 *     tags: [Notification Preferences]
 *     description: Updates the notification preferences for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/User/properties/notificationPreferences'
 *     responses:
 *       200:
 *         description: Notification preferences updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Notification preferences updated" }
 *                 preferences:
 *                   $ref: '#/components/schemas/User/properties/notificationPreferences'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Notification preferences updated"
 *                   preferences:
 *                     receivePushNotifications: false
 *                     receiveEmailNotifications: true
 *                     receiveSmsNotifications: true
 *                     preferredChannels: ["push", "email", "sms"]
 *                     notificationTypes:
 *                       booking: true
 *                       promotional: false
 *                       general: true
 *                       invitation: true
 *                     quietHours:
 *                       enabled: true
 *                       startTime: "23:00"
 *                       endTime: "07:00"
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
 *                   message: Invalid preference value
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
 *           fetch('/api/user/notification-preferences', {
 *             method: 'PUT',
 *             headers: {
 *               'Content-Type': 'application/json',
 *               'Authorization': 'Bearer YOUR_JWT_TOKEN'
 *             },
 *             body: JSON.stringify({
 *               email: false,
 *               push: true,
 *               sms: true
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X PUT "http://localhost:3000/api/user/notification-preferences" -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_JWT_TOKEN' -d '{"email": false, "push": true, "sms": true}'
 * */
router
  .route('/user/notification-preferences')
  .get(getNotificationPreferences)
  .put(updateNotificationPreferences);

module.exports = router;
