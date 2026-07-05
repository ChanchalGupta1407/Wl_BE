const express = require('express');
const router = express.Router();
const { logout, changePassword, setPassword, magicLogin } = require('../controllers/auth');

/**
 * @swagger
 * tags:
 *   name: Authentication
 *   description: User authentication and session management
 */

/**
 * @swagger
 * /logout:
 *   post:
 *     summary: Logs out a user
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     x-code-samples:
 *       - lang: "JavaScript"
 *         source: "fetch('/api/logout', { method: 'POST', headers: { 'Authorization': 'Bearer YOUR_JWT_TOKEN' } }).then(response => response.json()).then(data => console.log(data));"
 *       - lang: "cURL"
 *         source: "curl -X POST \"http://localhost:3000/api/logout\" -H 'Authorization: Bearer YOUR_JWT_TOKEN'"
 *     responses:
 *       200:
 *         description: Successfully logged out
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
 *                   example: Logged out successfully
 *       401:
 *         description: Unauthorized - No token provided or token is invalid
 *       500:
 *         description: Internal server error
 */
router.post('/logout', logout);

/**
 * @swagger
 * /refresh_token:
 *   get:
 *     summary: Refreshes access token
 *     tags: [Authentication]
 *     description: Uses a refresh token to obtain a new access token.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Access token refreshed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 accessToken:
 *                   type: string
 *                   example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *       401:
 *         description: Unauthorized - Invalid or expired refresh token
 *       500:
 *         description: Internal server error
 */

/**
 * @swagger
 * /change_password:
 *   post:
 *     summary: Changes user password
 *     tags: [Authentication]
 *     description: Allows a logged-in user to change their password.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - oldPassword
 *               - newPassword
 *             properties:
 *               oldPassword:
 *                 type: string
 *                 format: password
 *               newPassword:
 *                 type: string
 *                 format: password
 *             example:
 *               oldPassword: "OldPassword123"
 *               newPassword: "NewPassword456"
 *     responses:
 *       200:
 *         description: Password changed successfully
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
 *                   example: Password changed successfully
 *       400:
 *         description: Bad Request - Old password incorrect or new password invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               OldPasswordIncorrect:
 *                 value:
 *                   success: false
 *                   message: Old password is incorrect
 *               NewPasswordInvalid:
 *                 value:
 *                   success: false
 *                   message: New password does not meet requirements
 *       401:
 *         description: Unauthorized - No token provided or token is invalid
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NoTokenProvided:
 *                 value:
 *                   success: false
 *                   message: No authentication token provided
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired authentication token
 *       500:
 *         description: Internal server error
 */
router.post('/change_password', changePassword);
/**
 * @swagger
 * /set_password:
 *   post:
 *     summary: Sets a new password for an authenticated user
 *     tags: [Authentication]
 *     description: Allows a logged-in user who hasn't set a password yet (e.g., registered via Google or OTP) to set their password.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - newPassword
 *               - confirmPassword
 *             properties:
 *               newPassword:
 *                 type: string
 *                 format: password
 *                 minLength: 8
 *               confirmPassword:
 *                 type: string
 *                 format: password
 *             example:
 *               newPassword: "NewSecurePassword123"
 *               confirmPassword: "NewSecurePassword123"
 *     responses:
 *       200:
 *         description: Password set successfully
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
 *                   example: Password set successfully
 *       400:
 *         description: Bad Request - Missing parameters, passwords do not match, or password already set
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: User not found
 */
router.post('/set_password', setPassword);
/**
 * @swagger
 * /magic-login:
 *   post:
 *     summary: Log in using a magic link token
 *     tags: [Authentication]
 *     description: Authenticates a user using a magic link token and returns access and refresh tokens.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *             properties:
 *               token:
 *                 type: string
 *             example:
 *               token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 accessToken:
 *                   type: string
 *                 refreshToken:
 *                   type: string
 *                 user:
 *                   type: object
 *       400:
 *         description: Bad Request - Token is required
 *       401:
 *         description: Unauthorized - Invalid or expired token
 *       403:
 *         description: Forbidden - User is blocked
 *       404:
 *         description: User not found
 */
router.post('/magic-login', magicLogin);

module.exports = router;
