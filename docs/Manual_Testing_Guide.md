# Workleisure: Comprehensive Testing Guide

This document outlines the step-by-step manual test cases required to verify the core business logic and user flows across the Workleisure platform. It covers the three primary roles: Workplace Professional (WP), Entity Manager (EM), and Administrator (Admin). 

*Note: This guide includes critical frontend-specific edge cases, such as optimistic UI updates, hybrid mobile bridge interactions, and complex client-side validations.*

---

## 1. Environment & Pre-requisites

Before beginning manual testing, ensure the following environment states are met:
* **Testing Environment:** Local development (`localhost`) or Staging environment.
* **Database:** Connected to a clean test database or a staging database with seeded Master Data (Categories, Amenities, Space Types).
* **Payment Gateway:** Razorpay is configured with **Test Mode** API keys.
* **Email/Push Notifications:** Use a service like Mailtrap or check backend logs to verify email dispatches if real email is not configured.

---

## 2. Workplace Professional (WP) Workflows

The WP is the primary consumer. These tests verify onboarding, booking, loyalty features, and real-time connectivity.

### 2.1 Onboarding & Authentication
**Context:** WPs can browse without an account, but must register/verify to book.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-AUTH-01** | Unauthenticated Browsing | 1. Go to landing page.<br>2. Click on a workspace to view details.<br>3. Attempt to click "Book Now" or "Order Food". | User can view details but is redirected to the Signin/Signup page upon attempting to book or order. |
| **WP-AUTH-02** | Standard Registration | 1. Navigate to Signin -> Signup.<br>2. Enter Email, Password, Name, and Role (`professional`).<br>3. Submit. | 1. Success message appears.<br>2. Verification email is dispatched.<br>3. User cannot log in yet. |
| **WP-AUTH-03** | Email Verification | 1. Click the verification link in the test email.<br>2. Attempt to log in with the credentials. | 1. Link confirms successfully.<br>2. User logs in and is navigated to the WP Dashboard/My Bookings. |
| **WP-AUTH-04** | Google OAuth Profile Completion | 1. Click "Continue with Google".<br>2. Authenticate via Google popup. | User is redirected to a "Complete Profile" screen to enter a mandatory phone number before accessing the dashboard. |
| **WP-AUTH-05** | Session Timeout Cleanup <br>*(Frontend Edge Case)* | 1. Trigger a simulated JWT expiry/401 response (e.g., delete cookie via dev tools and fire an API request). | A toast notification appears. The frontend manually clears 5 `localStorage` keys (`User_Data`, `auth`, `role`, `access_token`, `refresh_token`), bypassing `redux-persist` logic for a hard reset. |


### 2.2 Booking Workspaces
**Context:** Booking involves a two-stage modal, 15-minute advance rules, complex time normalization, and concurrency protection.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-BOOK-01** | 15-Minute Advance Rule | 1. Go to an entity and select "Book Now".<br>2. Try to select a start time 5 minutes from the current time. | The UI/Backend rejects the selection, stating bookings must be at least 15 minutes in advance. The frontend time picker strictly disables these close-in slots. |
| **WP-BOOK-02** | Valid Checkout Stage 1 & 2 | 1. Select a start time 30 mins away, end time 2 hours away, and 1 person.<br>2. Proceed to Stage 2 (Checkout).<br>3. Do not apply promos or credits. Click "Pay". | Razorpay test modal opens with the correct base price calculated (e.g., 2 hours * hourly rate). |
| **WP-BOOK-03** | Concurrency Prevention | **Requires 2 Users/Tabs:**<br>1. In Tab A, initiate booking for Table X at 2:00 PM.<br>2. In Tab B, initiate booking for Table X at 2:00 PM.<br>3. Proceed to payment simultaneously. | One user succeeds. The other receives an error ("Table no longer available") due to pessimistic transaction locks. |
| **WP-BOOK-04** | Promo Code Application | 1. In Stage 2 of checkout, enter a valid global promo code.<br>2. Click Apply. | Total amount recalculates correctly. If ₹0, the Razorpay modal is skipped, and booking confirms instantly. |
| **WP-BOOK-05** | Credit Points & Restrictions | 1. Apply a promo code that drops the price to ₹0.<br>2. Attempt to toggle "Use Credit Points". | The UI/Backend prevents using credits if the payable amount is already ₹0. |
| **WP-BOOK-06** | Credit Points Earnings | 1. Complete a paid booking. | WP earns flat 50 pts (if < 3 hrs) or 1 pt per real rupee (if >= 3 hrs). |
| **WP-BOOK-07** | Overnight Scheduling <br>*(Frontend Edge Case)* | 1. Select an entity open from 6 PM to 2 AM.<br>2. Pick a start time at 11:00 PM and end time at 1:00 AM. | The UI allows the selection and correctly calculates duration. The frontend handles this via modulo math (`timeMin % 1440`), proving it accommodates non-UTC daily crossovers. |
| **WP-BOOK-08** | Table Auto-Selection <br>*(Frontend Edge Case)* | 1. In the booking modal, select 4 guests.<br>2. Rapidly switch to 2 guests. | The UI automatically re-selects an available table that best fits the new occupancy. State management silently updates without explicit user error. |
| **WP-BOOK-09** | Subscription Razorpay Bypass <br>*(Frontend Edge Case)* | 1. Login with an active Monthly Pass.<br>2. Check out a covered workspace. | The calculated total is ₹0. The frontend completely skips Razorpay initialization and submits `paid_amount: 0` directly. |


### 2.3 Booking Lifecycle
**Context:** Handling active sessions, extensions, reschedules, and native device interactions.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-LIFE-01** | Refund Tiers via Cancellation | Cancel `CONFIRMED` bookings at different intervals (25hrs vs 10hrs vs 1hr before start). | Refunds match SLA: 100% (>24h), 50% (6-12h), 0% (<2h). |
| **WP-LIFE-02** | Reschedule (Pre-Booking) | 1. View a `CONFIRMED` booking that hasn't started.<br>2. Click "Reschedule" and shift times. | Start/End times shift successfully. Duration and price remain unchanged. |
| **WP-LIFE-03** | Extension (Active Booking) | 1. View an `ACTIVE` booking.<br>2. Click "Extend Booking", add 1 hr, and pay. | `ends_at` strictly extends by 1 hour. Razorpay captures the delta. |
| **WP-LIFE-04** | Flutter Native Download Hook <br>*(Frontend Edge Case)* | 1. Simulate a Flutter WebView (`window.FlutterDownload` is mapped in console).<br>2. Click "Download Receipt". | The standard browser `<a>` download bypasses. Instead, the UI bridges a base64 PDF string directly to the native iOS/Android shell via `postMessage`. |


### 2.4 Subscriptions & Plans
**Context:** Testing the hybrid payment methodologies for recurring vs. one-time passes.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-SUB-01** | Purchase Plans | Purchase a "Day Pass" (One-Time) vs a "Monthly Plan" (Recurring). | Day Pass triggers a Razorpay **Order** (`razorpayOrder`). Monthly Plan triggers a Razorpay **Subscription** mandate (`razorpaySubscription`). Both instantly award upfront credits. |
| **WP-SUB-02** | Cancel Recurring Plan | 1. Go to My Subscriptions.<br>2. Cancel the Monthly Plan. | The plan does *not* expire immediately. It remains active until billing cycle end. |
| **WP-SUB-03** | Cancelled Plan Display <br>*(Frontend Edge Case)* | 1. View the Subscriptions page after cancelling a plan. | The UI continues rendering it under "Current Plan" but dynamically attaches a "Cancelled" badge until the expiry timestamp passes. |
| **WP-SUB-04** | Dynamic SDK Cleanup <br>*(Frontend Edge Case)* | 1. Open a Subscription checkout modal.<br>2. Close the modal *without* paying. | The DOM is inspected: The injected Razorpay `checkout.js` script tag is safely removed on unmount, preventing memory leaks. |


### 2.5 Food Ordering
**Context:** Menu selection is highly coupled with active/future booking states.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-FOOD-01** | Scheduled Orders <br>*(Frontend Edge Case)* | 1. Navigate to a booking starting tomorrow.<br>2. Open Food Order modal. | UI displays a "Scheduled for [Time], [Date]" banner, flagging the order for future preparation. |
| **WP-FOOD-02** | Hybrid Payment (Credits + Cash) <br>*(Frontend Edge Case)* | 1. Add ₹500 of food.<br>2. Apply ₹200 Wallet Credits.<br>3. Pay. | Razorpay initializes strictly for ₹300. The backend logs the rest as wallet deduction. |
| **WP-FOOD-03** | Booking Multi-Select <br>*(Frontend Edge Case)* | 1. Hold *two* active bookings at the exact same entity concurrently.<br>2. Click "Order Food". | The frontend intercepts the flow, forcing the user to explicitly select *which* booking the food is attached to before rendering the menu. |


### 2.6 Real-Time Communication
**Context:** Socket.io synchronization for chat and system notifications.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **WP-SYNC-01** | Optimistic Chat Update <br>*(Frontend Edge Case)* | 1. Send a chat message.<br>2. Observe message state immediately. | Message injects into UI instantly via a client-generated ID (`clientId`) turning gray/pending. A split second later, the server `receiveMessage` event confirms it, flipping status to sent/solid. |
| **WP-SYNC-02** | Global Unread Sync <br>*(Frontend Edge Case)* | 1. Sit on the WP Dashboard.<br>2. Have an Entity Manager send a chat message. | The global header Bell/Chat icon instantly ticks up its unread counter without any page reload. |


---

## 3. Entity Manager (EM) Workflows

The EM manages the venue, approves bookings, and tracks revenue.

### 3.1 Onboarding & Auditing
**Context:** Entities must complete stringent profiles before going public.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **EM-ONB-01** | Profile Completion | 1. Login as new EM.<br>2. Add Tables, Amenities, Space Types, and GST doc. | Forms save successfully. Items are marked `Pending` verification. Entity remains `Closed`. |
| **EM-ONB-02** | Onboarding Guard Bypass <br>*(Frontend Edge Case)* | 1. As an incomplete EM, navigate to the `/entity/onboarding` payment URL manually. | `ProfileCompletionGuard` explicitly permits this path route, allowing the user to pay. All other dashboard routes heavily redirect back to profile setup. |
| **EM-ONB-03** | Onboarding Fee Payment | 1. Pay the Onboarding Fee via Razorpay on the final step. | Payment confirms. Entity is queued for Admin Approval. |


### 3.2 Dashboard & Operations

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **EM-OPS-01** | Dashboard Metrics | 1. View EM Dashboard after several test bookings. | 30-day sales graph, Booking counts, Peak Heatmap, and Retention percentage render accurately over test data. |
| **EM-OPS-02** | Receive Food Order | 1. WP places food order.<br>2. View EM Order Management tab. | Order appears in real-time. EM transitions status: PREPARING -> READY -> DELIVERED. |
| **EM-OPS-03** | Wallet Cashout Request | 1. Ensure Entity Wallet > ₹0.<br>2. Click "Request Payout". | Request queues as a `Pending` WalletTransaction awaiting Admin approval. |


---

## 4. Administrator Workflows

Admins oversee platform health, audit entities, and manage master configurations.

### 4.1 Auditing Entities
**Context:** Admins review granular details, not just a single "Approve" button.

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **AD-AUD-01** | Approve / Waive Fee | 1. Go to Pending Audits.<br>2. Approve items.<br>3. Click "Waive Onboarding Fee". | Items become `Approved`. System bypasses the fee requirement for that entity. |
| **AD-AUD-02** | Reject with Reason | 1. Reject a pending Space Type image, cite "blurry". | Status updates to `Rejected`. EM receives notification with exact reason. |
| **AD-AUD-03** | Finalize Entity Approval | 1. Change Entity Status to `Approved` globally. | Entity activity status becomes `Active` and public on WP search engines. |


### 4.2 Platform Management

| Test ID | Scenario | Steps to Execute | Expected Result |
| :--- | :--- | :--- | :--- |
| **AD-MGT-01** | Global Dashboard & Cache | 1. View Admin Dashboard.<br>2. Refresh after WP makes a booking. | Due to `dashboardCache`, data may be stale. Clicking "Force Refresh" bypasses cache to show live GMV. |
| **AD-MGT-02** | Create Master Data | 1. Create a new Amenity "Podcast Mic". | Amenity instantly becomes available globally in EM profile dropdowns. |
| **AD-MGT-03** | Manual Cron Trigger | 1. Go to System Health/Cron view.<br>2. Trigger `subscriptionRecovery` cron. | System forces a sweep of `pending_payment` subscriptions, healing stuck Razorpay transactions. |
| **AD-MGT-04** | Process Cashout | 1. View Pending Wallet Cashouts.<br>2. Approve an EM's cashout request. | Deducts balance from Entity's DB wallet and triggers RazorpayX IMPS payout API. |
