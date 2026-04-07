# Workleisure: Authentication, Registration & Login Workflow

This document details the complete end-to-end authentication flows for all users in the Workleisure ecosystem (Professionals, Entity Managers, Admins, etc.). The system utilizes a combination of JWT-based traditional authentication, Firebase OAuth (for social logins), and OTP verification.

---

## 1. Core Authentication Modules

All authentication boundaries are governed by two primary route files:
*   `src/routes/common.js`: Handles unauthenticated public entry points (Login, Register, OTP, Password Reset, Firebase Social Auth).
*   `src/routes/auth.js`: Handles authenticated session management (Logout, Refresh Token, Change Password).

---

## 2. Registration Flow

### 2.1 Standard Registration (`POST /api/register`)
Used by Workplace Professionals (WP), Entity Managers (EM), and Referral Partners.
1.  **reCAPTCHA Verification:** The payload runs through `recaptchaValidationRules` and `verifyRecaptcha` to block bots.
2.  **User Creation:** Saves the user with their `role`, `name`, `email`, encrypted `password`, and `contact_no`.
3.  **Verification Gate:** Accounts are locked (`isVerified: false`) upon creation. The backend triggers a confirmation email containing a unique verification token.

### 2.2 Email Verification (`GET /api/verify-email/:token`)
1.  User clicks the email link.
2.  The backend confirms the token validity and updates `isVerified = true`.
3.  The user is now permitted to execute the Login flow.

---

## 3. Login & Session Flow

The platform utilizes a strictly enforced dual-token JWT architecture (Access + Refresh Tokens).

### 3.1 Traditional Login (`POST /api/login`)
1.  **Validation:** Verifies email and password.
2.  **Security Checks:** 
    *   Rejects if the account is unverified (`isVerified: false`).
    *   Rejects if the account is blocked (`status: 'Block'`).
3.  **FCM Token Sync:** If `fcmToken` is provided in the payload, it is saved to the User document for Firebase Cloud Messaging push notifications.
4.  **Token Minting:** 
    *   Generates an `accessToken` (1-day expiry) loaded with `user_id`, `email`, `role`, and `entity_id`.
    *   Generates a `refreshToken` (7-day expiry) stored securely in the DB against the user record.
5.  **Return Data:** Mints the tokens and returns minimal secure user info.

### 3.2 Social Login via Firebase (`POST /api/verify_user_and_login`)
For "Continue with Google/Apple" features built into the frontend/mobile apps.
1.  **Frontend Handshake:** The client SDK authenticates with Google/Apple directly and receives a Firebase `idToken`.
2.  **Backend Verification:** The backend uses `firebase-admin` to cryptographically verify the `idToken`. 
3.  **Account Mapping:** Matches the Firebase profile to the local DB user via `contact_number`.
4.  **JWT Minting:** Follows the exact same token minting and FCM sync process as traditional login.

### 3.3 Session Persistence & Refresh (`GET /api/refresh_token`)
When the 1-day `accessToken` expires:
1.  The frontend calls `/refresh_token`, sending the 7-day `refreshToken`.
2.  Backend validates the `refreshToken` against the DB.
3.  Issues a fresh `accessToken`, keeping the user logged in silently without interrupting their session.

### 3.4 Logout (`POST /api/logout`)
1.  Requires active Bearer token.
2.  Invalidates the session in the DB by nullifying the securely stored `refreshToken`.
3.  Frontend clears its `localStorage` / `redux-persist` bindings.

---

## 4. OTP / Phone Verification Flow
For scenarios requiring strict phone validation prior to critical actions (or potentially phone-based login).
1.  **Send OTP (`POST /api/send-otp`):** Takes `contact_no`, verifies reCAPTCHA, and dispatches a 6-digit code via SMS provider.
2.  **Verify OTP (`POST /api/verify-otp`):** Validates the mathematical code against the requested number within the expiration window.

---

## 5. Password Recovery Flow
1.  **Initiation (`POST /api/forget_password`):** User submits their email. If found, a short-lived recovery token is generated and emailed.
2.  **Token Verification (`POST /api/verify_token`):** Determines if the token is valid and unexpired before presenting the "New Password" UI.
3.  **Finalize Reset (`POST /api/reset-password`):** Overrides the old password hash with the new one.
