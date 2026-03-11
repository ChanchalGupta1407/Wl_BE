# Workleisure: Subscriptions & Plans Workflow Documentation (Part 5)

This section maps the lifecycle of Subscriptions on the platform. Subscriptions (Day, Week, Month, Year Passes) waive booking fees for Professionals and offer different tiers of access for Entities.

## 1. Plan Management (Admin Workflow)

The `Plan` model serves as the template for all subscriptions on the platform.
* **Creation (`POST /api/admin/plans`):** When an Admin creates a new plan, they define the `userType` (individual vs. entity), price, and `billingType` (recurring vs. one_time).
* **Payment Gateway Sync:** If the plan is `recurring`, the backend intercepts the creation request and first creates a master **Razorpay Plan** via the Razorpay API. The resulting `razorpay_plan_id` is then permanently attached to the Workleisure Plan document.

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

## 3. Automated Lifecycle & Recovery (System Crons)

Workleisure utilizes background Cron jobs to handle the volatile nature of time and network dropouts.

### 3.1 Expiry Handling (`subscriptionExpiry`)
Runs exactly every Hour (`0 * * * *`). It scans the `ActiveSubscription` collection for any plan where `status: 'active'` but `endDate < new Date()`. It transitions these to `expired`, automatically revoking the user's free-booking privileges.

### 3.2 Payment & Subscription Recovery System
Network failures between Razorpay and Workleisure are inevitable. Two specific crons exist to heal the database:
* **`subscriptionRecovery` (Every 10 Mins):** Sweeps for subscriptions stuck in `pending_payment`. It asks Razorpay for the true status of that ID. If Razorpay says "Captured/Authenticated" but Workleisure says "Pending" (meaning the webhook/frontend dropped the connection), the cron forces the `verifySubscriptionPayment` logic, activating the pass and dispensing the missed Credit Points behind the scenes.
* **`paymentRecovery` (Every 5 Mins):** Operates on standard one-off payments (like immediate Food Orders or Bookings) that were charged but orphaned in the DB.

### 3.3 Plan Cancellation
If a WP cancels an active recurring plan, the benefits will not be revoked immediately. The benefits will last until the end of the current billing cycle (the next billing date) as they have already paid for this period. Once the `endDate` is reached, it will be marked expired by the handler.
