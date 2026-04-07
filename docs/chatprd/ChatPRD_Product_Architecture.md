# WorkLeisure - Product Architecture

## Purpose

WorkLeisure addresses the underutilization of hospitality spaces during off-peak hours by transforming cafes, restaurants, and hotels into bookable coworking venues. The platform enables professionals to access high-quality, productive environments without the long-term commitment of leases, venues to generate secondary revenue streams, and organizations to support distributed workforces with centralized oversight.

**User scenarios:**

- A freelancer books a two-hour slot at a nearby cafe with reliable WiFi, pays per use, and redeems loyalty credits.
- A corporate employee utilizes the company's WorkLeisure subscription to book a space, with costs tracked to the organization's dashboard.
- A restaurant manager lists available workspace during the morning hours, digitizes their menu for easy ordering, and receives payouts automatically at week's end.

## Target Audience

**Core Personas & Their Needs:**

1. **Workplace Professional**: Seamless booking, check-in via QR, ordering, credit earning, networking, and rapid access to support.
2. **Entity Manager**: Efficient table/space management, menu updates (leveraging AI), sales analytics, payout controls, audit compliance, streamlined onboarding.
3. **Corporate Admin**: Ability to onboard employees, set workspace budgets, monitor workspace utilization analytics, and manage organization subscriptions.
4. **Platform Admin**: Tools for moderating entities, managing transactions/payouts, analytics, campaign and cron job management, robust lead/referral administration.
5. **Referral Partner**: Transparent referral tracking via dashboards, registration management, and subscription/wallet oversight.
6. **Employee**: Access to company benefits, booking through organization, personal usage dashboard.

By designing targeted interfaces and flows, each group’s unique needs — from quick bookings and streamlined venue setup to enterprise-level tracking and partner referrals — are directly addressed.

## Expected Outcomes

**Tangible Benefits:**

- Monetizing idle venue capacity (measured in INR/month/venue).
- Increased choice of workspaces for professionals and employees (tracked by bookings per active user per month).
- Improved organization HR analytics regarding distributed workplace utilization.

**Intangible Benefits:**

- Increased brand loyalty via credit rewards and networking features.
- Strengthened hospitality-business relationships.
- More flexible, modern work culture.

**Key Metrics & KPIs:**

- Monthly active users (MAU) per persona.
- Booking conversion rates on workspace searches.
- Table occupancy rates for venues.
- Subscription revenue growth and renewal rates.
- Credit Points redemption percentage.
- Uptime of critical booking/checkout/payment flows.

**Impact Timeline:**

- **Short term:** Rapid venue onboarding, early adopter bookings, referral growth.
- **Long term:** Broad hospitality adoption, normalized hybrid working patterns, significant contribution to venue revenues.

## Architecture

### High-Level Architecture

**Components:**

- **Frontend**: React.js (Next.js SPA/SSR) with five feature portals under `src/features/`
- **Backend**: Node.js/Express RESTful APIs, supported by TypeScript for maintainability
- **Database**: PostgreSQL (primary relational data), Redis (session/cache), S3-compatible storage for images/assets
- **Message Queue**: RabbitMQ for event-driven processes (credit expiry, payouts, notifications)
- **External Services**:
  - Razorpay (payments, subscriptions, payouts)
  - FCM (push notifications)
  - AWS SNS (SMS)
  - Socket.IO (realtime chat)
- **APIs**: REST for most operations, WebSocket (Socket.IO) for chat, webhook endpoints for payment and notification events.
- **Patterns**: MVC for backend, Event-Driven pattern for transaction/notification flows, CQRS for bookings and payouts.

**Diagram:**

```
[Client Portals] <--REST/WS--> [API Gateway]
         |                    |         |
        SSR                 [Queue]   [Admin Portal]
         |                    |
   [PostgresDB] <--> [NodeJS API] <--> [External APIs]
         |                             |
        [Redis]                      [Cloud Storage]
```

### Data Structures & Algorithms

- **Core Data Structures:**
  - **Booking, Venue, User, Subscription, Event, CreditTransaction, PayoutRequest, CommunityPost**
  - All data entities are schema-validated with Zod or Joi at API boundaries.
- **Algorithms:**
  - **Dynamic Pricing**: Pricing logic (150/hr, 250/day, with waivers for active subscription) is enforced atomically in the Booking API.
  - **Credit Points**: Atomic increment/decrement with Redis-backed queueing for rewards/expiry cron jobs (O(1) operations per point transaction).
  - **Promo Codes**: Atomic usage updates via database transactions to prevent double application.
- **Performance:**
  - Indexed search on geolocation (lat/lng) and entity status for Discovery.
  - Redis for active booking/session cache.
  - All transactional updates (credits, payouts, bookings) are handled inside database transactions.

### System Interfaces

- **API Endpoints (samples):**

  - `POST /api/bookings` — Create a booking
    - Request: `{ userId, venueId, slotTime, paymentMethod, promoCode? }`
    - Response: `{ bookingId, qrCodeUrl, amount, creditsEarned }`
  - `PATCH /api/entity/menu` — Update venue menu via AI/manual
  - `GET /api/events/public` — List upcoming public events
  - `POST /api/credits/redeem` — Redeem credits
  - `POST /api/payments/webhook` — Razorpay event handler (Charged, Captured, Failed)
  - `POST /api/support/ticket` — Open support case for a booking

- **Third-Party Integrations:**

  - **Razorpay** — REST API and webhook endpoints for both one_time and recurring products, payouts
  - **FCM/SNS** — For push notifications and SMS
  - **Socket.IO** — For chat WebSocket delivery

- **Internal Modules:**

  - Booking engine to Audit, Wallet, and Notification services via event queues
  - Cron modules for credit expiry, subscription recovery, and payouts

### User Interface

- **Main UI Components:**

  - **BookingOverview:** Workspace map, BookingModal (dynamic pricing, checkout), QR check-in, credit balance, active subscriptions, networking links
  - **EntityManager:** AI-powered MenuManagement, Spaces/Table admin, FoodOrdersDashboard, Audit log, digital wallet
  - **AdminPortal:** Analytics dashboards, moderation consoles, subscription and referral management, audit workflow, batch operations
  - **Organisation:** Profile, subscription/billing, employee controls, org page
  - **Community:** Networking dashboard, post/feed UI, event integration

- **UX Approach:**

  - Modular, responsive grids; accessible by WCAG 2.1 AA standards
  - All critical flows are mobile-first with touch optimization
  - Each portal uses distinct color schemes with consistent navigation components

- **Accessibility:** Keyboard navigation, ARIA tags, high-contrast modes, focus indicators

## Data Model

### Entities

```
User
  - id: UUID (PK)
  - role: ENUM (professional, entity_manager, corporate_admin, platform_admin, referral_partner, employee)
  - org_id: UUID (FK, nullable)
  - email: string (unique)
  - phone: string (unique)
  - credits: int (>=0)
  - created_at: timestamp
```

`Venue`

- `id: UUID (PK)`
- `entity_manager_id: UUID (FK)`
- `location: GEOGRAPHY POINT (lat, lng)`
- `name: string`
- `verified: boolean`
- `menu_data: JSONB`
- `table_count: int`
- `open_hours: JSONB`
- `wallet_balance_paise: bigint (>=0)`
- `active: boolean`

`Booking`

- `id: UUID (PK)`
- `user_id: UUID (FK)`
- `venue_id: UUID (FK)`
- `timeslot: TSTZRANGE`
- `price_paise: int`
- `credits_earned: int`
- `payment_method: ENUM (razorpay, subscription, credits)`
- `status: ENUM (pending, confirmed, cancelled, completed)`
- `qr_code: string`
- `created_at: timestamp`

`Subscription`

- `id: UUID (PK)`
- `user_id: UUID (FK)`
- `type: ENUM (one_time, recurring)`
- `duration: ENUM (day, week, month, year)`
- `razorpay_id: string`
- `active: boolean`
- `start_date: date`
- `end_date: date`
- `recovery_attempts: int`

`Event`

- `id: UUID (PK)`
- `creator_id: UUID (FK)`
- `venue_id: UUID (FK)`
- `title: string`
- `description: text`
- `start_time: timestamp`
- `end_time: timestamp`
- `is_paid: boolean`
- `price_paise: int`
- `status: ENUM (pending, approved, rejected)`

`CommunityPost`

- `id: UUID (PK)`
- `user_id: UUID (FK)`
- `content: text`
- `created_at: timestamp`
- `status: ENUM (active, flagged, removed)`

`CreditTransaction`

- `id: UUID (PK)`
- `user_id: UUID (FK)`
- `amount: int`
- `type: ENUM (earn, redeem, expire)`
- `booking_id: UUID (FK, nullable)`
- `created_at: timestamp`

`PayoutRequest`

- `id: UUID (PK)`
- `venue_id: UUID (FK)`
- `amount_paise: bigint`
- `status: ENUM (requested, processing, completed, failed)`
- `initiated_at: timestamp`

`SupportTicket`

- `id: UUID (PK)`
- `user_id: UUID (FK)`
- `booking_id: UUID (FK, nullable)`
- `subject: string`
- `message: text`
- `status: ENUM (open, resolved, closed)`
- `created_at: timestamp`

### Relationships

- **User ↔ Booking:** One-to-many (User has many Bookings)
- **Venue ↔ Booking:** One-to-many (Venue has many Bookings)
- **Venue ↔ PayoutRequest:** One-to-many (each request linked to one Venue)
- **User ↔ CommunityPost:** One-to-many
- **User/Employee ↔ Organisation:** Many-to-one via org_id
- **Event ↔ Venue:** Many-to-one
- **Booking ↔ CreditTransaction:** One-to-one for earn/redeem events (nullable for expired)
- **PromoCodes (not shown above):** Many-to-many linkage to Bookings via join table

### Storage

- **Database:** PostgreSQL hosted on managed cloud (AWS RDS/Azure SQL)
- **Caching:** Redis for sessions, rate-limiting, and transient booking/invoice states
- **Files/Blobs:** AWS S3 (or compatible, e.g., MinIO) for venue images, menus, QR codes

### Data Flow

- **Booking Example:**
  1. User searches workspace → geolocated filtered list from Postgres
  2. On booking, frontend sends request to API; price/availability validated, slot locked via DB transaction
  3. User pays via Razorpay (if not active subscription)
  4. On payment webhook, booking status is updated, credits issued (via event queue), confirmation pushed to user
  5. Venue manager sees updated dashboard, wallet balance incremented
  6. If cashout requested, payout created and processed asynchronously; results updated via webhook

## Detailed Product Workflows

### The Professional (WP) Booking Journey
1. **Discovery & Validation:** Users select timings and guests via `/booking/workspace`. The system checks `weeklyAvailability` and 15-minute advance notice rules.
2. **Pricing Rules:** Dynamic pricing applies (₹150/hr or ₹250/day). If the user holds an `ActiveSubscription` (Day/Week/Month/Year), booking fees are waived.
3. **Pessimistic Locking:** The core `POST /api/bookings/:id/verify-payment` flow utilizes a Mongoose Transaction to write-lock the specific `table_no`. This strict overlap validation prevents double-booking race conditions during high-traffic intervals.
4. **Lifecycle:** `CONFIRMED` upon payment → `ACTIVE` during slot → `COMPLETED` continuously managed via `updateExpiredBookings` CRON job.

### Entity Onboarding & AI Audit
1. **The Stepper:** Managers create a 'Pending' Entity by providing Photos (Tables, Amenities), Hours, and GST documents.
2. **AI Verification:** The **AI Audit System** runs a YOLOv8 (ONNX) child process to score amenity photos. Proxy rules determine Auto-Approval, Flag for Review, or Auto-Rejection.
3. **Admin Audit:** Platform admins review flagged items, requiring specific `rejectionReason` strings for failed assets, before setting the venue to `Approved`.

### Food & Beverage (F&B) Ecosystem
1. **Menu Governance:** Managers upload physical menu photos. AWS Bedrock extracts structured JSON (items, prices, diets). Token-overlap checks prevent duplicates.
2. **Ordering Rules:** F&B orders are strictly gated; WPs can **only** order if they possess a `CONFIRMED` booking at that specific `entityId`.
3. **Price Snapshotting:** Menu prices are snapshotted into the order document at checkout to protect users from mid-order price changes.

### Subscriptions & Pass Management
- **Tiers:** Razorpay-integrated Day, Weekly (30hrs), Monthly (120hrs), and Yearly passes.
- **Benefits:** Waives standard booking fees and immediately grants **Credit Points** (e.g., 1250 pts on Monthly) for use on F&B or future visits.
- **Recovery:** `subscriptionRecovery` (10m) and `paymentRecovery` (5m) CRON jobs sweep for stuck webhooks and uncaptured payments.

### Wallet, Cashout & Payouts
1. **Atomic Accumulation:** Entity `walletBalance` increments via MongoDB `$inc` on Bookings, Food Orders, and direct "Send Money" QR scans.
2. **Payout Execution:** EMs request cashouts respecting KYC and frequency limits. Admins trigger final dispersal via **RazorpayX (IMPS)** following a "Deduct-then-Pay" transactional boundary.

### Community & Networking
- **Venue Presence:** Users opt-in to "Here Now" (`VenuePresence`) at checked-in locations.
- **Regulars:** Status granted to users with ≥3 check-ins in 30 days.
- **Connections & Chat:** WPs can send up to 20 connection requests/day. Accepted requests auto-create 1-on-1 Socket.IO chat rooms. Entities feature automatic 'Checked-In' group chats.

## Testing Plan

### Testing Strategy

- **Unit tests:** All business logic, utilities, pricing, and critical validation (using Jest). Target 85% line/function coverage.
- **Integration tests:** API endpoints and service interaction, including payment flows (using Supertest/Jest).
- **E2E tests:** Simulates user flows (booking, event creation, cashout) using Playwright with mocked payment gateways.
- **Performance tests:** Load testing of high-throughput APIs (booking, search, chat), using k6.

### Testing Tools

- **Frameworks:** Jest (unit/integration), Supertest (API), Playwright (E2E), k6 (performance)
- **CI Integration:** GitHub Actions for running all suites on PRs; master branch builds run full regression + code coverage.
- **Code Coverage:** 85% minimum enforced; PRs blocked if coverage drops.

### Key Test Cases

- Booking/checkout happy path (web/payments, QR check-in, credits earned/used)
- Entity onboarding via EntityOnboardingStepper
- AI Menu update (field extraction, manual overrides)
- Subscription acquisition, renewal, and recovery (all Razorpay webhook states)
- Payout/cashout flow for venues (multi-stage verification)
- Event creation, booking, and admin moderation
- Chat message delivery and notification preferences
- Edge cases: double-booking, invalid promo use, expired/invalid credits, payment failures

### Reporting

- Test dashboards powered by Allure and GitHub Actions
- Daily email notifications for test failures
- Real-time status visible in platform admin portal’s DevOps module

## Deployment Plan

### Environment Setup

- **Development:** Docker Compose local stack (Postgres, Redis, MinIO, MockRazorpay); seed scripts for venues and users; hot reload via nodemon/Next.js dev server
- **Staging:** Pre-production environment with real payment gateway sandbox; feature flags enabled for beta features; restricted access via VPN
- **Production:** Deployed on managed cloud (AWS ECS/Elastic Beanstalk); auto-scaling enabled, encrypted database, monitored with CloudWatch

### CI/CD Pipeline

- **Build steps:** Lint, type check, test suites, artifact build
- **Deployment trigger:** Merge to main branch (auto to staging), manual approval required for production
- **Preview deployments:** PR-based ephemeral environments with per-branch URLs

### Deploy Process

1. Build and tag new Docker image (verify successful CI suite)
2. Deploy container to staging; run automated smoke tests (verify endpoints and key flows)
3. Upon manual approval, promote image to production; migrate DB schema if necessary (verify with health/liveness checks)

### Rollback Strategy

- Immediate rollback to previous container version via one-click ECS task revert
- Database migrations reversible via migration tool (e.g., Knex.js rollback scripts)
- Feature flags allow granular rollout and rapid disabling of new features

### Post-Deploy Verification

- Run post-deploy smoke tests: booking, payment, chat, and admin flows
- Monitor key dashboards (APM, errors, bookings/minute, payment failures)
- Alerting: notify engineering if error rate &gt;2% or booking success dips below 98%

## Security & Performance

### Security

- JWT-based authentication; role-based access via RBAC middleware
- Input validation/sanitization at API boundary (Zod/Joi)
- All secrets (Razorpay keys, DB credentials) managed in AWS Secrets Manager
- Automated dependency scanning (Dependabot, Snyk)
- Audit logs for sensitive actions (payouts, audits, admin ops)
- Protection against common OWASP Top 10 threats (SQLi, XSS, CSRF, rate limiting, etc.)

### Performance

- **Targets:**

  - Page load &lt; 2.0s for 95th percentile users
  - API responses &lt; 150ms median, &lt; 350ms P95
  - Real-time chat delivery &lt; 100ms latency
  - System supports 2,000+ concurrent bookings/searches per minute

- **Optimization:**

  - Lazy load maps and images
  - Redis cache for geolocated search
  - CDN offload for static, menu, and venue images
  - Code splitting for React bundles

- **Monitoring:**

  - APM via DataDog/NewRelic
  - Error/tracing via Sentry
  - Custom event metrics posted to CloudWatch

- **Scaling:**

  - Horizontal scaling via ECS tasks; stateless APIs
  - Auto-scaling groups defined at 60% CPU threshold

### Observability

- Structured, JSON-logged requests and errors; logs retained for 90 days
- Key dashboards: API error rates, booking metrics, credit expiry run stats, payout completions
- PagerDuty alerting for critical pipeline failures or data-loss risks
- Chat and payment systems monitored with custom alarms and incident response playbooks

---
