# Workleisure: Comprehensive Testing Guide

This document outlines the step-by-step manual test cases required to verify the core business logic and user flows across the Workleisure platform. It covers the three primary roles: Workplace Professional (WP), Entity Manager (EM), and Administrator (Admin).

---

## 1. Environment & Pre-requisites

Before beginning manual testing, ensure the following environment states are met:
* **Testing Environment:** Local development (`localhost`) or Staging environment.
* **Database:** Connected to a clean test database or a staging database with seeded Master Data (Categories, Amenities, Space Types).
* **Payment Gateway:** Razorpay is configured with **Test Mode** API keys.
* **Email/Push Notifications:** Use a service like Mailtrap or check backend logs to verify email dispatches if real email is not configured.

---

## 2. Workplace Professional (WP) Workflows

The WP is the primary consumer. These tests verify onboarding, booking, and loyalty features.

### 2.1 Onboarding & Authentication
**Context:** WPs can browse without an account, but must register/verify to book.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-AUTH-01** | Unauthenticated Browsing | 1. Go to landing page.<br>2. Click on a workspace to view details.<br>3. Attempt to click "Book Now" or "Order Food". | User can view details but is redirected to the Signin/Signup page upon attempting to book or order. |
| **WP-AUTH-02** | Standard Registration | 1. Navigate to Signin -> Signup.<br>2. Enter Email, Password, Name, and Role (`professional`).<br>3. Submit. | 1. Success message appears.<br>2. Verification email is dispatched.<br>3. User cannot log in yet. |
| **WP-AUTH-03** | Email Verification | 1. Click the verification link in the test email.<br>2. Attempt to log in with the credentials. | 1. Link confirms successfully.<br>2. User logs in and is navigated to the WP Dashboard/My Bookings. |
| **WP-AUTH-04** | Google OAuth Profile Completion | 1. Click "Continue with Google".<br>2. Authenticate via Google popup. | User is redirected to a "Complete Profile" screen to enter a mandatory phone number before accessing the dashboard. |


### 2.2 Booking Workspaces
**Context:** Booking involves a two-stage modal, 15-minute advance rules, and concurrency protection.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-BOOK-01** | 15-Minute Advance Rule | 1. Go to an entity and select "Book Now".<br>2. Try to select a start time 5 minutes from the current time. | The UI/Backend rejects the selection, stating bookings must be at least 15 minutes in advance. |
| **WP-BOOK-02** | Valid Checkout Stage 1 & 2 | 1. Select a start time 30 mins away, end time 2 hours away, and 1 person.<br>2. Proceed to Stage 2 (Checkout).<br>3. Do not apply promos or credits. Click "Pay". | Razorpay test modal opens with the correct base price calculated (e.g., 2 hours * hourly rate). |
| **WP-BOOK-03** | Concurrency Prevention (Double Booking) | **Requires 2 Users/Tabs:**<br>1. In Tab A, initiate booking for Table X at 2:00 PM.<br>2. In Tab B, initiate booking for Table X at 2:00 PM.<br>3. Proceed to payment simultaneously. | One user succeeds. The other user receives an error (e.g., "Table no longer available") due to the pessimistic transaction lock and transaction aborts. |
| **WP-BOOK-04** | Promo Code Application | 1. In Stage 2 of checkout, enter a valid global promo code.<br>2. Click Apply. | Total amount recalculates correctly. If the amount hits ₹0, the Razorpay modal is skipped, and booking confirms instantly. |
| **WP-BOOK-05** | Credit Points & Restrictions | 1. Apply a promo code that drops the price to ₹0.<br>2. Attempt to toggle "Use Credit Points". | The UI/Backend prevents using credits if the payable amount is already ₹0. |
| **WP-BOOK-06** | Credit Points Calculation (< 3 hours) | 1. Complete a paid booking for 1 hour at ₹149.<br>2. Check WP Dashboard. | WP earns exactly 50 Credit Points (Fallback flat rate per hour). |
| **WP-BOOK-07** | Credit Points Calculation (>= 3 hours) | 1. Complete a paid booking for 4 hours at ₹196.<br>2. Check WP Dashboard. | WP earns exactly 196 Credit Points (1 point per 1 real rupee paid). |
| **WP-BOOK-08** | Credit Points Deduction (FIFO Logic) | 1. Earn 2 separate batches of points (e.g., 100 expiring tomorrow, 150 expiring next week).<br>2. Make a booking and apply 200 points. | The backend consumes the oldest 100 points entirely, and deducts the remaining 100 from the newer batch. |
| **WP-BOOK-09** | Payment Capture & Confirmation | 1. Complete a paid booking via Razorpay test credentials.<br>2. Check WP Dashboard and Entity Dashboard. | 1. Booking appears as `CONFIRMED`.<br>2. Real-time notification appears on Entity dashboard. |


### 2.3 Booking Lifecycle
**Context:** Handling active sessions, extensions, and rescheduling.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-LIFE-01** | Cancel Booking (> 24 Hrs) | 1. View a `CONFIRMED` booking starting in 25 hours.<br>2. Select "Cancel". | Booking cancels. Refund processed for 100% of the amount. |
| **WP-LIFE-02** | Cancel Booking (6-12 Hrs) | 1. Alter DB so a `CONFIRMED` booking starts in 10 hours.<br>2. Select "Cancel". | Booking cancels. Refund processed for exactly 50% of the amount. |
| **WP-LIFE-03** | Cancel Booking (< 2 Hrs) | 1. Alter DB so a `CONFIRMED` booking starts in 1 hour.<br>2. Select "Cancel". | Booking cancels. Refund processed for 0% of the amount (No refund). |
| **WP-LIFE-04** | Reschedule (Pre-Booking) | 1. View a `CONFIRMED` booking that hasn't started.<br>2. Select "Reschedule".<br>3. Change the date/time (keeping duration same). | Booking time shifts successfully without requiring extra payment or changing the original duration. |
| **WP-LIFE-05** | Extension (Active Booking) | 1. Wait for a booking to become `ACTIVE` (or alter DB time).<br>2. Click "Extend Booking".<br>3. Add 1 hour and pay the difference. | Ends_at time shifts by 1 hour. Razorpay captures the delta amount. |
| **WP-LIFE-06** | Auto-Completion & Feedback | 1. Alter DB so a `CONFIRMED` booking's `ends_at` is 5 minutes in the past.<br>2. Refresh the WP Dashboard. | 1. Booking transitions to `COMPLETED`.<br>2. A feedback/rating popup appears automatically. |


### 2.4 Subscriptions & Plans
**Context:** Recurring and one-time plans override booking costs.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-SUB-01** | Purchase Monthly Plan | 1. Navigate to Plans.<br>2. Purchase a "Monthly Plan" (120 hrs, 2 guests) via Razorpay. | 1. Subscription activates.<br>2. WP instantly receives the plan's upfront Credit Points (e.g., 1250). |
| **WP-SUB-02** | Booking with Active Plan | 1. Initiate a booking for 2 hours while holding the Monthly Plan.<br>2. Proceed to checkout. | The base booking cost is waived (₹0). The Razorpay modal is skipped. The plan's hourly quota is deducted by 2. |
| **WP-SUB-03** | Cancel Recurring Plan | 1. Go to My Subscriptions.<br>2. Cancel the recurring Monthly Plan. | The plan does *not* expire immediately. It remains active until the end of the current billing cycle (visible on UI). |
| **WP-SUB-04** | Role-Based Credit Expiry | 1. Alter DB so a WP credit and an EM wallet credit are both past their `expiryDate`.<br>2. Trigger the `creditExpiryCron.js`. | Only the WP's credits transition to `EXPIRED`. The EM's wallet revenue remains untouched (`ACTIVE`). |


---

## 3. Entity Manager (EM) Workflows

The EM manages the venue, approves bookings, and tracks revenue.

### 3.1 Onboarding & Auditing
**Context:** Entities must complete stringent profiles before going public.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **EM-ONB-01** | Registration & Default State | 1. Register as EM and verify email.<br>2. Check DB status. | Entity is created but status is `Closed`, activity is `Deactive`, audit is `Pending`. |
| **EM-ONB-02** | Profile Completion | 1. Log in.<br>2. Navigate to Profile settings.<br>3. Add Tables, 2 Amenities, 1 Space Type, and upload a dummy GST doc. | Forms save successfully. Items are marked `Pending` verification. |
| **EM-ONB-03** | Onboarding Fee Payment | 1. After completing profile, navigate to the final onboarding step.<br>2. Pay the Onboarding Fee via Razorpay. | Payment confirms. The Entity is now fully queued for Admin Approval. (Cannot go live yet). |


### 3.2 Dashboard & Operations

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **EM-OPS-01** | Dashboard Metrics | 1. View EM Dashboard after several test bookings. | 30-day sales graph, Booking counts, Peak Heatmap, and Retention percentage render accurately over test data. |
| **EM-OPS-02** | Receive Food Order | 1. Have a WP place a food order during an active booking.<br>2. View EM Order Management tab. | 1. Order appears instantly (real-time).<br>2. EM can transition status: PREPARING -> READY -> DELIVERED. |
| **EM-OPS-03** | Wallet Cashout Request | 1. Ensure Entity Wallet has a balance > ₹0.<br>2. Click "Request Payout". | Request is queued. Backend registers a `Pending` WalletTransaction awaiting Admin approval. |


---

## 4. Administrator Workflows

Admins oversee platform health, audit entities, and manage master configurations.

### 4.1 Auditing Entities
**Context:** Admins review granular details, not just a single "Approve" button.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **AD-AUD-01** | Approve / Waive Fee | 1. Log in as Admin.<br>2. Go to Pending Audits.<br>3. Approve a pending Amenity and the GST doc.<br>4. Click "Waive Onboarding Fee" (if not paid by EM). | 1. Items become `Approved` and `isVerified: true`.<br>2. System bypasses the fee requirement for that entity. |
| **AD-AUD-02** | Reject with Reason | 1. View a pending Space Type image.<br>2. Reject it, providing reason: "Image is blurry". | Status updates to `Rejected`. EM receives notification with the exact rejection reason to fix. |
| **AD-AUD-03** | Finalize Entity Approval | 1. Once profile is complete, fee paid/waived, and all items audited, Change Entity Status to `Approved`. | Entity activity status becomes `Active`. Entity now appears in the public WP search/recommendation APIs. |


### 4.2 Platform Management

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **AD-MGT-01** | Global Dashboard & Cache | 1. View Admin Dashboard.<br>2. Create a test booking as WP.<br>3. Refresh Admin Dashboard immediately. | Dashboard might *not* update instantly due to `dashboardCache`. Clicking "Force Refresh" bypasses cache and shows updated GMV/Revenue. |
| **AD-MGT-02** | Create Master Data | 1. Go to Master Data Management.<br>2. Create a new Amenity "Podcast Mic" with an icon. | This amenity instantly becomes available in the dropdown for EMs to add to their profiles. |
| **AD-MGT-03** | Manual Cron Trigger | 1. Go to System Health/Cron view.<br>2. Manually trigger the `subscriptionRecovery` cron. | System forces a sweep of `pending_payment` subscriptions, healing any stuck Razorpay transactions in the background logs. |
| **AD-MGT-04** | Process Cashout | 1. View Pending Wallet Cashouts.<br>2. Approve the EM's cashout request. | Deducts balance from Entity's DB wallet and triggers RazorpayX IMPS payout API. |
