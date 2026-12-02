const express = require('express');
const {
  register,
  login,
  forgetPassword,
  verifyResetToken,
  resetPassword,
  verifyEmail,
  resendVerification,
  googleLogin,
  refresh_token,
  requestEventMagicLink,
  verifyEventMagicLink,
  magicLogin,
} = require('../controllers/auth');
const { verifyRecaptcha, recaptchaValidationRules } = require('../middlewares/captcha');
const {
  registrationLimiter,
  loginLimiter,
  otpSendLimiter,
  passwordResetLimiter,
  resendVerificationLimiter,
} = require('../middlewares/rateLimit');
const { getEntity, getEntityById, getWorkspaceCategories } = require('../controllers/entity');
const {
  sendOtp,
  verifyOtp,
  sendEmailOtp,
  verifyEmailOtpAndLogin,
} = require('../controllers/otpController');
const { verifyIdTokenAndLogin } = require('./firebaseAuth');
const { getRecommendedEntity, searchEntity } = require('../controllers/Recommendation');
const { getAvailablePlans } = require('../controllers/subscriptionController');
const { getMasterData } = require('../controllers/masterData');
const { respondToInvitation } = require('../controllers/organisation');
const { addEnquiry, unsubscribe } = require('../controllers/commonController');
const { applyReferralCode } = require('../controllers/referralController');
const { getPromoCodes, getPromoCodesByEntity } = require('../controllers/promoCodesController');
const router = express.Router();

/**
 * @swagger
 * tags:
 *   name: Common - Authentication & Public Access
 *   description: Publicly accessible routes for user authentication, entity lookup, and general information.
 */

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Register a new user
 *     tags: [Common - Authentication & Public Access]
 *     description: Registers a new user with the provided details.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - password
 *               - contact_no
 *               - role
 *             properties:
 *               name: { type: string, example: "John Doe" }
 *               email: { type: string, format: email, example: "john.doe@example.com" }
 *               password: { type: string, format: password, example: "Password123" }
 *               contact_no: { type: string, example: "+919876543210" }
 *               role: { type: string, enum: [user, professional, entity, admin, entity_manager], example: "user" }
 *     responses:
 *       201:
 *         description: User registered successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "User registered successfully" }
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "User registered successfully"
 *                   user:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "user"
 *       400:
 *         description: Bad Request - Invalid input or user already exists.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
 *               UserExists:
 *                 value:
 *                   success: false
 *                   message: User with this email already exists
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
 *           fetch('/api/register', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               name: "John Doe",
 *               email: "john.doe@example.com",
 *               password: "Password123",
 *               contact_no: "+919876543210",
 *               role: "user"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/register -H 'Content-Type: application/json' -d '{"name": "John Doe", "email": "john.doe@example.com", "password": "Password123", "contact_no": "+919876543210", "role": "user"}'
 * */
router.post('/register', registrationLimiter, recaptchaValidationRules, verifyRecaptcha, register);

/**
 * @swagger
 * /login:
 *   post:
 *     summary: Log in a user
 *     tags: [Common - Authentication & Public Access]
 *     description: Authenticates a user and returns access and refresh tokens.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email: { type: string, format: email, example: "john.doe@example.com" }
 *               password: { type: string, format: password, example: "Password123" }
 *               fcmToken: { type: string, description: "Firebase Cloud Messaging token for push notifications", example: "some_fcm_token_string" }
 *     responses:
 *       200:
 *         description: Login successful.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Login successful" }
 *                 accessToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 refreshToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 user:
 *                   type: object
 *                   properties:
 *                     id: { type: string, example: "60d0fe4f5311236168a109c0" }
 *                     name: { type: string, example: "John Doe" }
 *                     email: { type: string, example: "john.doe@example.com" }
 *                     role: { type: string, example: "user" }
 *                     entity_id: { type: string, example: "60d0fe4f5311236168a109c1" }
 *                     isNewUser: { type: boolean, example: false }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Login successful"
 *                   accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   refreshToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   user:
 *                     id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "user"
 *                     entity_id: "60d0fe4f5311236168a109c1"
 *                     isNewUser: false
 *       401:
 *         description: Unauthorized - Invalid credentials.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidCredentials:
 *                 value:
 *                   success: false
 *                   message: Invalid email or password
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
 *           fetch('/api/login', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               email: "john.doe@example.com",
 *               password: "Password123",
 *               fcmToken: "some_fcm_token_string"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/login -H 'Content-Type: application/json' -d '{"email": "john.doe@example.com", "password": "Password123", "fcmToken": "some_fcm_token_string"}'
 * */
router.post('/login', loginLimiter, recaptchaValidationRules, verifyRecaptcha, login);

/**
 * @swagger
 * /forget_password:
 *   post:
 *     summary: Request password reset
 *     tags: [Common - Authentication & Public Access]
 *     description: Sends a password reset link to the user's email.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *             properties:
 *               email: { type: string, format: email, example: "john.doe@example.com" }
 *     responses:
 *       200:
 *         description: Password reset email sent.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Password reset email sent" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Password reset email sent"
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
 *                   message: User with this email not found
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
 *           fetch('/api/forget_password', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               email: "john.doe@example.com"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/forget_password -H 'Content-Type: application/json' -d '{"email": "john.doe@example.com"}'
 * */
router.post(
  '/forget_password',
  passwordResetLimiter,
  recaptchaValidationRules,
  verifyRecaptcha,
  forgetPassword,
);

/**
 * @swagger
 * /verify_token:
 *   post:
 *     summary: Verify password reset token
 *     tags: [Common - Authentication & Public Access]
 *     description: Verifies a password reset token and allows setting a new password.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *               - newPassword
 *             properties:
 *               token: { type: string, description: "Password reset token", example: "some_long_reset_token" }
 *               newPassword: { type: string, format: password, example: "NewSecurePassword123" }
 *     responses:
 *       200:
 *         description: Password reset successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Password reset successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Password reset successfully"
 *       400:
 *         description: Bad Request - Invalid or expired token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired token
 *               MissingFields:
 *                 value:
 *                   success: false
 *                   message: 'Missing required fields: token, newPassword'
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
 *           fetch('/api/verify_token', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               token: "some_long_reset_token",
 *               newPassword: "NewSecurePassword123"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/verify_token -H 'Content-Type: application/json' -d '{"token": "some_long_reset_token", "newPassword": "NewSecurePassword123"}'
 * */
router.post('/verify_token', verifyResetToken);

/**
 * @swagger
 * /reset-password:
 *   post:
 *     summary: Reset password
 *     tags: [Common - Authentication & Public Access]
 *     description: Resets the user's password using a valid reset token.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *               - newPassword
 *             properties:
 *               token: { type: string, description: "Password reset token" }
 *               newPassword: { type: string, format: password, example: "NewSecurePassword123" }
 *     responses:
 *       200:
 *         description: Password reset successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Password reset successfully" }
 *       400:
 *         description: Bad Request - Invalid or expired token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired token
 *       404:
 *         description: User not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               UserNotFound:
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
 * */
router.post('/reset-password', resetPassword);

/**
 * @swagger
 * /verify-email/{token}:
 *   get:
 *     summary: Verify user email
 *     tags: [Common - Authentication & Public Access]
 *     description: Verifies a user's email address using a provided token.
 *     parameters:
 *       - in: path
 *         name: token
 *         schema:
 *           type: string
 *         required: true
 *         description: Email verification token.
 *     responses:
 *       200:
 *         description: Email verified successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Email verified successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Email verified successfully"
 *       400:
 *         description: Bad Request - Invalid or expired token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired email verification token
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
 *           fetch('/api/verify-email/some_email_verification_token', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/verify-email/some_email_verification_token
 * */
router.get('/verify-email/:token', verifyEmail);
router.post(
  '/resend-verification',
  resendVerificationLimiter,
  recaptchaValidationRules,
  verifyRecaptcha,
  resendVerification,
);

/**
 * @swagger
 * /send-otp:
 *   post:
 *     summary: Send OTP
 *     tags: [Common - Authentication & Public Access]
 *     description: Sends a One-Time Password (OTP) to the provided contact number.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - contact_no
 *             properties:
 *               contact_no: { type: string, example: "+919876543210" }
 *     responses:
 *       200:
 *         description: OTP sent successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "OTP sent successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "OTP sent successfully"
 *       400:
 *         description: Bad Request - Invalid contact number.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidContactNumber:
 *                 value:
 *                   success: false
 *                   message: Invalid contact number format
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
 *           fetch('/api/send-otp', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               contact_no: "+919876543210"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/send-otp -H 'Content-Type: application/json' -d '{"contact_no": "+919876543210"}'
 * */
router.post('/send-otp', otpSendLimiter, recaptchaValidationRules, verifyRecaptcha, sendOtp);

/**
 * @swagger
 * /verify-otp:
 *   post:
 *     summary: Verify OTP
 *     tags: [Common - Authentication & Public Access]
 *     description: Verifies the provided OTP against the contact number.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - contact_no
 *               - otp
 *             properties:
 *               contact_no: { type: string, example: "+919876543210" }
 *               otp: { type: string, example: "123456" }
 *     responses:
 *       200:
 *         description: OTP verified successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "OTP verified successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "OTP verified successfully"
 *       400:
 *         description: Bad Request - Invalid or expired OTP.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidOTP:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired OTP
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
 *           fetch('/api/verify-otp', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               contact_no: "+919876543210",
 *               otp: "123456"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/verify-otp -H 'Content-Type: application/json' -d '{"contact_no": "+919876543210", "otp": "123456"}'
 * */
router.post('/verify-otp', verifyOtp);
router.post(
  '/send-email-otp',
  otpSendLimiter,
  recaptchaValidationRules,
  verifyRecaptcha,
  sendEmailOtp,
);
router.post('/verify-email-otp-login', verifyEmailOtpAndLogin);

/**
 * @swagger
 * /verify_user_and_login:
 *   post:
 *     summary: Verify Firebase ID token and log in
 *     tags: [Common - Authentication & Public Access]
 *     description: Verifies a Firebase ID token and logs in the user, returning JWT tokens.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - idToken
 *               - contact_number
 *             properties:
 *               idToken: { type: string, description: "Firebase ID token", example: "firebase_id_token_string" }
 *               contact_number: { type: string, example: "+919876543210" }
 *               fcmToken: { type: string, description: "Firebase Cloud Messaging token for push notifications", example: "some_fcm_token_string" }
 *     responses:
 *       200:
 *         description: Login successful.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Login successful" }
 *                 accessToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 refreshToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 user:
 *                   type: object
 *                   properties:
 *                     id: { type: string, example: "60d0fe4f5311236168a109c0" }
 *                     name: { type: string, example: "John Doe" }
 *                     email: { type: string, example: "john.doe@example.com" }
 *                     role: { type: string, example: "user" }
 *                     entity_id: { type: string, example: "60d0fe4f5311236168a109c1" }
 *                     isNewUser: { type: boolean, example: false }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Login successful"
 *                   accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   refreshToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   user:
 *                     id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "user"
 *                     entity_id: "60d0fe4f5311236168a109c1"
 *                     isNewUser: false
 *       401:
 *         description: Unauthorized - Invalid token or contact number.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid Firebase ID token
 *               InvalidContactNumber:
 *                 value:
 *                   success: false
 *                   message: Invalid contact number
 *       404:
 *         description: User not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               UserNotFound:
 *                 value:
 *                   success: false
 *                   message: User not found with the provided contact number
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
 *           fetch('/api/verify_user_and_login', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               idToken: "firebase_id_token_string",
 *               contact_number: "+919876543210",
 *               fcmToken: "some_fcm_token_string"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/verify_user_and_login -H 'Content-Type: application/json' -d '{"idToken": "firebase_id_token_string", "contact_number": "+919876543210", "fcmToken": "some_fcm_token_string"}'
 * */
router.post('/verify_user_and_login', verifyIdTokenAndLogin);

/**
 * @swagger
 * /entities:
 *   post:
 *     summary: Get entities (Public access, used by Flutter app)
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves a list of entities. This endpoint uses POST due to Flutter app compatibility.
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               # Define any optional request body parameters here if applicable
 *               # For example, filters or search criteria
 *               search: { type: string, example: "cafe" }
 *               location: { type: string, example: "Delhi" }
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
 *                     name: "The Grand Restaurant"
 *                     address: "123 Main St, City"
 *                     type: "Restaurant"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Cozy Cafe"
 *                     address: "456 Oak Ave, Town"
 *                     type: "Cafe"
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
 *           fetch('/api/entities', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               search: "cafe",
 *               location: "Delhi"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/entities -H 'Content-Type: application/json' -d '{"search": "cafe", "location": "Delhi"}'
 * */
router.route('/entities').post(getEntity); // POST is used for Flutter app compatibility to fetch entities
// .get(getEntity);

/**
 * @swagger
 * /entities/workspace-categories:
 *   get:
 *     summary: Get workspace browse categories (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Returns VIP, Premium, and Economical categories for workspace filtering.
 *     responses:
 *       200:
 *         description: Workspace categories fetched successfully.
 */
router.get('/entities/workspace-categories', getWorkspaceCategories);

/**
 * @swagger
 * /entities/recommended:
 *   get:
 *     summary: Get recommended entities (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves a list of recommended entities.
 *     responses:
 *       200:
 *         description: A list of recommended entities.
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
 *                     name: "The Grand Restaurant"
 *                     address: "123 Main St, City"
 *                     type: "Restaurant"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Cozy Cafe"
 *                     address: "456 Oak Ave, Town"
 *                     type: "Cafe"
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
 *           fetch('/api/entities/recommended', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/entities/recommended
 * */
router.get('/entities/recommended', getRecommendedEntity);

/**
 * @swagger
 * /entities/{entityId}:
 *   get:
 *     summary: Get entity by ID (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves details of a specific entity by its ID.
 *     parameters:
 *       - in: path
 *         name: entityId
 *         schema:
 *           type: string
 *         required: true
 *         description: ID of the entity to retrieve.
 *     responses:
 *       200:
 *         description: Entity details.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Entity'
 *             examples:
 *               success:
 *                 value:
 *                   _id: "60d0fe4f5311236168a109c0"
 *                   name: "The Grand Restaurant"
 *                   address: "123 Main St, City"
 *                   type: "Restaurant"
 *                   description: "A fine dining experience."
 *       404:
 *         description: Entity not found.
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
 *           fetch('/api/entities/60d0fe4f5311236168a109c0', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/entities/60d0fe4f5311236168a109c0
 * */
router.get('/entities/:entityId', getEntityById);

/**
 * @swagger
 * /entities/search:
 *   get:
 *     summary: Search entities (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Searches for entities based on query parameters.
 *     parameters:
 *       - in: query
 *         name: q
 *         schema:
 *           type: string
 *         description: Search query string (e.g., entity name, location).
 *         example: "coffee shop"
 *     responses:
 *       200:
 *         description: A list of entities matching the search criteria.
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
 *                     name: "The Grand Restaurant"
 *                     address: "123 Main St, City"
 *                     type: "Restaurant"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Cozy Cafe"
 *                     address: "456 Oak Ave, Town"
 *                     type: "Cafe"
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
 *           fetch('/api/entities/search?q=cafe&location=Delhi', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET "http://localhost:3000/api/entities/search?q=cafe&location=Delhi"
 * */
router.get('/entities/search', searchEntity);

/**
 * @swagger
 * /plans:
 *   get:
 *     summary: Get available subscription plans (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves a list of all available subscription plans.
 *     responses:
 *       200:
 *         description: A list of subscription plans.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Plan'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     name: "Basic Plan"
 *                     price: 9.99
 *                     duration: "Monthly"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     name: "Premium Plan"
 *                     price: 99.99
 *                     duration: "Annually"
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
 *           fetch('/api/plans', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/plans
 * */
router.get('/plans', getAvailablePlans);

/**
 * @swagger
 * /masterdata:
 *   get:
 *     summary: Get master data (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves various master data categories (e.g., amenities, space types, cuisines).
 *     responses:
 *       200:
 *         description: A list of master data entries.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/MasterData'
 *             examples:
 *               success:
 *                 value:
 *                   - _id: "60d0fe4f5311236168a109c0"
 *                     type: "Amenity"
 *                     value: "WiFi"
 *                   - _id: "60d0fe4f5311236168a109c1"
 *                     type: "Cuisine"
 *                     value: "Italian"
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
 *           fetch('/api/masterdata', {
 *             method: 'GET'
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X GET http://localhost:3000/api/masterdata
 * */
router.get('/masterdata', getMasterData);

/**
 * @swagger
 * /employees/invitations/{token}/respond:
 *   post:
 *     summary: Respond to employee invitation (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Allows a user to respond to an invitation to join an organisation as an employee.
 *     parameters:
 *       - in: path
 *         name: token
 *         schema:
 *           type: string
 *         required: true
 *         description: Invitation token received by the employee.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - action
 *             properties:
 *               action:
 *                 type: string
 *                 enum: [accept, reject]
 *                 description: Action to take on the invitation.
 *                 example: accept
 *     responses:
 *       200:
 *         description: Invitation responded to successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Invitation accepted/rejected successfully" }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Invitation accepted successfully"
 *       400:
 *         description: Bad Request - Invalid action or token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidAction:
 *                 value:
 *                   success: false
 *                   message: Invalid action provided. Must be 'accept' or 'reject'
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired invitation token
 *       404:
 *         description: Invitation not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               NotFound:
 *                 value:
 *                   success: false
 *                   message: Invitation not found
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
 *           fetch('/api/employees/invitations/some_invitation_token/respond', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               action: "accept"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/employees/invitations/some_invitation_token/respond -H 'Content-Type: application/json' -d '{"action": "accept"}'
 * */
router.post('/employees/invitations/:token/respond', respondToInvitation);

/**
 * @swagger
 * /add-enquiry:
 *   post:
 *     summary: Submit a general enquiry (Public access)
 *     tags: [Common - Authentication & Public Access]
 *     description: Allows users to submit a general enquiry or contact message.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Enquiry'
 *     responses:
 *       201:
 *         description: Enquiry submitted successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Enquiry submitted successfully" }
 *                 enquiry:
 *                   $ref: '#/components/schemas/Enquiry'
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Enquiry submitted successfully"
 *                   enquiry:
 *                     _id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     subject: "General Inquiry"
 *                     message: "I have a question about your services."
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
 *                   message: 'Missing required fields: name, email, subject, message'
 *               InvalidInput:
 *                 value:
 *                   success: false
 *                   message: Invalid email format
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
 *           fetch('/api/add-enquiry', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               name: "John Doe",
 *               email: "john.doe@example.com",
 *               subject: "General Inquiry",
 *               message: "I have a question about your services."
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/add-enquiry -H 'Content-Type: application/json' -d '{"name": "John Doe", "email": "john.doe@example.com", "subject": "General Inquiry", "message": "I have a question about your services."}'
 * */
router.post('/add-enquiry', addEnquiry);

/**
 * @swagger
 * /referral/apply-code:
 *   post:
 *     summary: Apply a referral code
 *     tags: [Common - Authentication & Public Access]
 *     description: Applies a referral code during user registration or profile update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - referralCode
 *             properties:
 *               referralCode: { type: string, example: "REFERRAL123" }
 *     responses:
 *       200:
 *         description: Referral code applied successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Referral code applied successfully" }
 *       400:
 *         description: Bad Request - Invalid or expired referral code.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidCode:
 *                 value:
 *                   success: false
 *                   message: Invalid or expired referral code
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
 *           fetch('/api/referral/apply-code', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               referralCode: "REFERRAL123"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/referral/apply-code -H 'Content-Type: application/json' -d '{"referralCode": "REFERRAL123"}'
 * */
router.post('/referral/apply-code', applyReferralCode);

/**
 * @swagger
 * /google-login:
 *   post:
 *     summary: Log in with Google
 *     tags: [Common - Authentication & Public Access]
 *     description: Authenticates a user using Google OAuth and returns access and refresh tokens.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - idToken
 *             properties:
 *               idToken: { type: string, description: "Google ID token", example: "google_id_token_string" }
 *               fcmToken: { type: string, description: "Firebase Cloud Messaging token for push notifications", example: "some_fcm_token_string" }
 *     responses:
 *       200:
 *         description: Login successful.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: "Login successful" }
 *                 accessToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 refreshToken: { type: string, example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
 *                 user:
 *                   type: object
 *                   properties:
 *                     id: { type: string, example: "60d0fe4f5311236168a109c0" }
 *                     name: { type: string, example: "John Doe" }
 *                     email: { type: string, example: "john.doe@example.com" }
 *                     role: { type: string, example: "user" }
 *                     entity_id: { type: string, example: "60d0fe4f5311236168a109c1" }
 *                     isNewUser: { type: boolean, example: false }
 *             examples:
 *               success:
 *                 value:
 *                   success: true
 *                   message: "Login successful"
 *                   accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   refreshToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *                   user:
 *                     id: "60d0fe4f5311236168a109c0"
 *                     name: "John Doe"
 *                     email: "john.doe@example.com"
 *                     role: "user"
 *                     entity_id: "60d0fe4f5311236168a109c1"
 *                     isNewUser: false
 *       401:
 *         description: Unauthorized - Invalid token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               InvalidToken:
 *                 value:
 *                   success: false
 *                   message: Invalid Google ID token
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
 *           fetch('/api/google-login', {
 *             method: 'POST',
 *             headers: {
 *               'Content-Type': 'application/json'
 *             },
 *             body: JSON.stringify({
 *               idToken: "google_id_token_string",
 *               fcmToken: "some_fcm_token_string"
 *             })
 *           })
 *           .then(response => response.json())
 *           .then(data => console.log(data));
 *       - lang: "cURL"
 *         source: |
 *           curl -X POST http://localhost:3000/api/google-login -H 'Content-Type: application/json' -d '{"idToken": "google_id_token_string", "fcmToken": "some_fcm_token_string"}'
 * */
router.post('/google-login', googleLogin);

/**
 * @swagger
 * /getPromoCodes:
 *   get:
 *     summary: Get promo codes (filterable)
 *     tags: [Common - Authentication & Public Access]
 *     parameters:
 *       - in: query
 *         name: entity_id
 *         schema:
 *           type: string
 *       - in: query
 *         name: is_active
 *         schema:
 *           type: boolean
 *     responses:
 *       200:
 *         description: OK
 */
router.get('/getPromoCodes', getPromoCodes);

/**
 * @swagger
 * /promo-codes/entity/{entityId}:
 *   get:
 *     summary: Get promo codes for a specific entity
 *     tags: [Common - Authentication & Public Access]
 *     description: Retrieves all active promo codes applicable to a specific entity.
 *     parameters:
 *       - in: path
 *         name: entityId
 *         required: true
 *         schema:
 *           type: string
 *         description: The ID of the entity.
 *     responses:
 *       200:
 *         description: A list of promo codes for the entity.
 *       500:
 *         description: Internal server error.
 */
router.get('/promo-codes/entity/:entityId', getPromoCodesByEntity);

/**
 * @swagger
 * /unsubscribe:
 *   get:
 *     summary: Unsubscribe from emails
 *     tags: [Common - Authentication & Public Access]
 *     description: One-click unsubscribe from email notifications for SES compliance.
 *     parameters:
 *       - in: query
 *         name: email
 *         required: true
 *         schema:
 *           type: string
 *           format: email
 *         description: The email address to unsubscribe.
 *     responses:
 *       200:
 *         description: HTML page confirming unsubscription.
 *         content:
 *           text/html:
 *             schema:
 *               type: string
 *       400:
 *         description: Bad Request - Email is required.
 *       404:
 *         description: User not found.
 */
router.get('/unsubscribe', unsubscribe);

/**
 * @swagger
 * /refresh_token:
 *   get:
 *     summary: Refresh access token
 *     tags: [Common - Authentication & Public Access]
 *     description: Uses a refresh token in headers to get a new access token.
 *     parameters:
 *       - in: header
 *         name: refresh-token
 *         required: true
 *         schema:
 *           type: string
 *         description: The refresh token.
 *     responses:
 *       200:
 *         description: New access token generated.
 *       401:
 *         description: No refresh token provided.
 *       403:
 *         description: Invalid refresh token.
 */
router.get('/refresh_token', refresh_token);

/**
 * @swagger
 * /event-magic-link:
 *   post:
 *     summary: Request an event magic link
 *     tags: [Common - Authentication & Public Access]
 *     description: Generates and sends a magic link to the user's email for event access/login.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - name
 *             properties:
 *               email: { type: string, format: email }
 *               name: { type: string }
 *               phone: { type: string }
 *               eventId: { type: string }
 *     responses:
 *       200:
 *         description: Verification link sent successfully.
 *       400:
 *         description: Bad Request - Missing fields or invalid eventId.
 *       404:
 *         description: Event not found.
 */
router.post('/event-magic-link', requestEventMagicLink);

/**
 * @swagger
 * /verify-magic-link:
 *   post:
 *     summary: Verify an event magic link
 *     tags: [Common - Authentication & Public Access]
 *     description: Verifies a magic link token and authenticates the user, potentially creating a new user and event invite request.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *             properties:
 *               token: { type: string }
 *     responses:
 *       200:
 *         description: Verification link verified successfully, returns tokens and user data.
 *       400:
 *         description: Bad Request - Token is required or invalid/expired.
 */
router.post('/verify-magic-link', verifyEventMagicLink);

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
