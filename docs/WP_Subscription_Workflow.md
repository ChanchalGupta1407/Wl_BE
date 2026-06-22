# Workleisure: Subscriptions & Plans Workflow Documentation (Part 5)

This section maps the lifecycle of Subscriptions on the platform. Subscriptions (Day, Week, Month, Year Passes) waive booking fees for Professionals and offer different tiers of access for Entities.

## 1. Plan Management (Admin Workflow)

The `Plan` model serves as the template for all subscriptions on the platform.
* **Creation (`POST /api/admin/plans`):** When an Admin creates a new plan, they define the `userType` (individual vs. entity), price, and `billingType` (recurring vs. one_time).
* **Payment Gateway Sync (`recurring`):** If the plan is `recurring`, the backend creates a master **Razorpay Plan** via the Razorpay API. The resulting `razorpay_plan_id` is permanently attached to the Workleisure Plan document for auto-renewing charges.
* **Payment Gateway Sync (`one_time`):** `one_time` plans bypass Razorpay Plan creation entirely. They utilize standard Razorpay Orders at checkout for a non-renewing, finite access period.

## 2. Purchasing a Subscription (Professional/Entity Workflow)

When a user decides to buy a pass, a multi-step transaction process begins. WPs can make use of subscription plans to avail benefits with specific limits:
* **Day Pass (one time):** Limits include max 6 hours and max 2 covered guests.
* **Weekly Plan (recurring):** Limits include max 30 hours and max 2 covered guests.
* **Monthly Plan (recurring):** Limits include max 120 hours and max 2 covered guests.

### 2.1 Initiation (`POST /api/subscriptions/subscribe`)
1. The user requests to subscribe to a specific `Plan`.
2. The `subscriptionService` contacts Razorpay to generate a unique **Subscription Identifier** (or an Order ID for one-time plans) for that specific user.
3. An `ActiveSubscription` document is created in a `pending_payment` state.

### 2.2 Payment & Verification (`POST /api/subscriptions/verify-payment`)
After the user completes the Razorpay frontend checkout, the backend must verify the payload.
1. **Signature Validation:** The Razorpay signature is mathematically verified to prevent spoofing.
2. **State Transition:** 
   * Inside a Mongoose transaction, the `ActiveSubscription` is found and changed to `status: 'active'`.
   * Start and End dates are calculated exactly from the moment of capture, based on the Plan's `period` (e.g., `Date.now() + 30 days`).
   * The `activeSubscription` reference ID is bolted onto the `User` or `Entity` document for rapid lookup during bookings.
3. **Credit Point Dispensation:** If the subscriber is a Professional (WP), the transaction securely mints `CreditPoint`s instantly. For example, a monthly pass credits 1250 points, which they can immediately spend on Food Orders.
4. **Dynamic Pricing (Waived Fees):** While the subscription is `active`, dynamic pricing logic in the `bookingService` automatically waives base booking fees for matching duration limits.

## 3. Automated Lifecycle & Recovery (Agenda.js)

Workleisure utilizes background Agenda.js jobs to handle the volatile nature of time and network dropouts.

### 3.1 Expiry Handling (`subscriptionExpiry`)
Runs exactly every Hour (`0 * * * *`) as a recurring Agenda job. It scans the `ActiveSubscription` collection for any plan where `status: 'active'` but `endDate < new Date()`. It transitions these to `expired`, automatically revoking the user's free-booking privileges.

### 3.2 Payment & Subscription Recovery System
Network failures between Razorpay and Workleisure are inevitable. Two specific recovery mechanisms exist to heal the database:
* **`subscriptionRecovery`:** Sweeps for subscriptions stuck in `pending_payment`. It asks Razorpay for the true status of that ID. If Razorpay says "Captured/Authenticated" but Workleisure says "Pending" (meaning the webhook/frontend dropped the connection), it forces the `verifySubscriptionPayment` logic, activating the pass.
* **`recover_payment` (Precision Hook):** Operates on standard one-off payments. Rather than polling every 5 minutes, an exact Agenda job is injected into the queue the moment a user initiates a checkout, set to execute precisely 15 minutes later as a safety net.

### 3.3 Plan Cancellation
If a WP cancels an active recurring plan, the benefits will not be revoked immediately. The benefits will last until the end of the current billing cycle (the next billing date) as they have already paid for this period. Once the `endDate` is reached, it will be marked expired by the handler.
