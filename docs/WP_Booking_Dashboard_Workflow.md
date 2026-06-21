# Workleisure: WP, Entity, and Admin Workflow Documentation (Part 2)

This section details the core transactional workflow: Workplace Professionals (WP) finding and booking workspaces, as well as how WPs, Entity Managers, and Admins view their data.

## 3. The Professional (WP) Booking Workflow

The Booking flow is the primary revenue-generating action in the platform, connecting WPs ('professional' role) with physical workspaces ('entity_manager' role). 

### 3.0 Pre-Booking & Onboarding (WP)
1. **Discovery & Registration:** A WP can explore workspaces from the landing page. They can view entity details and food items without logging in. However, they cannot book an entity or order food without an account.
2. **Authentication Flow:** If they attempt to book or order, they are redirected to the Signin page, which includes a Signup option. Upon registering, a confirmation email is sent. The WP must verify their email by clicking the link before they are allowed to log in.
3. **Google Login:** If a WP logs in directly via Google, they bypass the normal registration flow. In this scenario, they are forced to complete their profile (e.g., providing a phone number) before proceeding.
4. **My Bookings Page:** After verification and login, users can navigate to the "My Bookings" page to start creating bookings. This page features advanced filters (nearby, open now, available amenities, space types) and a search box.

### 3.1 Booking Initiation (`POST /api/bookings`)
When a WP initiates a booking by clicking "Book Now" on the workspace details page, they are presented with a two-stage booking modal:
1. **Stage 1 (Details):** The WP chooses timings, number of persons, and the reason for booking.
2. **Stage 2 (Checkout):** The WP can apply promo codes and claim credit points to waive off the amount. *Note: A WP cannot use credits if the amount is already 0 due to a promo code or a covered subscription.*

The system performs a sequence of rigorous validations to ensure data integrity, prevent double-booking, and calculate correct pricing:

3. **Validation & Checks:**
   * **Role Check:** Only users with the `professional` role can create bookings.
   * **Advance Notice:** WPs are required to book at least 15 minutes in advance.
   * **Entity Policy Check:** Checks if the target entity allows 'Individual' bookings (if applicable).
   * **Time Validation:** Validates `starts_at` and `ends_at` against the entity's `weeklyAvailability` schedule.
4. **Pricing and Subscriptions (`pricingService`):**
   * The system calls `calculateFinalBookingPrice`. This service determines the base price based on duration (Hourly, Daily, Weekly, Monthly) and applies any active subscriptions the WP holds.
   * If the WP has an active subscription, the system calculates hours to be deducted from their quota.
5. **Concurrency & Double-Booking Prevention:**
   * **Pessimistic Locking:** The system opens a Mongoose Transaction. It sorts the requested `table_no` array and applies a write-lock (`$set: { updatedAt: new Date() }`) on the affected tables. This prevents race conditions where two WPs try to book the same desk at the exact same millisecond. The system will not let a table be booked for 2 WPs if their timings conflict.
   * **Overlap Check:** Queries existing 'CONFIRMED' or 'ACTIVE' bookings for the selected table(s) within the requested time frame. If an overlap exists, the transaction aborts.
6. **Promo Codes & Credits:**
   * If a promo code is applied, its `current_uses` is atomically incremented inside the transaction.
   * `CreditPoint` rewards are calculated based on the *actual money paid* (via Razorpay) and awarded to the WP.
7. **Finalization & Notification:**
   * Upon successful Razorpay payment, we verify and create the booking. The booking is saved with `booking_status: 'CONFIRMED'`.
   * Real-time Socket.io events (`created`) are emitted to the Entity Manager.
   * A confirmation email is sent to the WP and Entity, as well as push/app notifications.

### 3.2 Booking Lifecycle Management
Bookings progress through several states (`CONFIRMED` -> `ACTIVE` -> `COMPLETED`, or `CANCELLED`).
* **Pre-Booking Adjustments:** After booking, a WP can cancel the booking before it starts, or reschedule it to another time or date without changing the original duration.
* **Reminders:** Exactly 15 minutes before a booking starts, an injected Agenda job (`booking_reminder`) executes and sends a reminder to both the WP and the Entity.
* **Active Sessions:** Once a booking has started (is `ACTIVE`), the WP can finish early or extend the booking (and be charged accordingly).
* **Extension Reminders:** 15 minutes before the booking ends, an Agenda job sends a notification and reminder to the WP asking if they want to extend.
* **Auto-Completion & Feedback:** An exact Agenda job (`complete_booking`) executes at the precise `ends_at` timestamp to transition `CONFIRMED` or `ACTIVE` bookings to `COMPLETED`. Once completed, the backend detects pending feedbacks and an automatic feedback popup is initiated for the WP. If skipped, it will be asked later upon refresh.
* **Entity Manager Override:** Entity Managers can manually update booking statuses.

---

## 4. Dashboards & Data Visibility

Workleisure provides tailored dashboards serving distinct metrics based on the user's role.

### 4.1 Professional Dashboard
* **Endpoint:** `GET /api/dashboard/professional`
* **Purpose:** Allows the WP to track their usage and available resources.
* **Key Metrics:**
   * Booking counts categorized by status (Upcoming, Completed, Cancelled).
   * Total Credit Points available for redemption.
   * Total money spent on the platform.
   * "Favorite Workspace" (the entity they have booked the most `COMPLETED` sessions with).

### 4.2 Entity Manager Dashboard
* **Endpoint:** `GET /api/dashboard/entity-manager`
* **Purpose:** Provides operational and financial insights for the specific physical location.
* **Key Metrics:**
   * Aggregated booking statuses (Total, Approved, Rejected, Cancelled).
   * **Sales Over Time:** A 30-day trailing graph of daily sales revenue.
   * **Monthly Revenue:** A 12-month trailing graph of monthly revenue.
   * **Peak Heatmap:** Groups completed bookings by Day of Week and Hour of Day to show the busiest times.
   * **Customer Retention:** Calculates the percentage of unique customers who have booked more than once.

### 4.3 Admin Dashboard
* **Endpoint:** `GET /api/dashboard/admin`
* **Purpose:** A macroscopic view of platform health, user growth, and total GMV (Gross Merchandise Value).
* **Key Metrics:**
   * Total users across all roles (Professionals, Entity Managers, Organisations).
   * Entity statuses (Active, Pending Audit, Rejected).
   * Global Revenue breakdown (Booking Revenue, Subscription Revenue, Expired Credit Revenue).
   * **Active Subscriptions Breakdown:** Counts of active subscriptions split by subscriber type.
   * **Subscription Churn Rate:** Percentage of subscriptions cancelled or expired in the last 30 days.
   * **GMV Trend:** 6-month trailing monthly Gross Merchandise Value.
   * Top 5 workspaces by booking volume.

*Note: The Admin dashboard relies heavily on a caching mechanism (`dashboardCache`) to prevent excessive database load from complex aggregations. A manual `forceRefresh` flag can bypass this.*
