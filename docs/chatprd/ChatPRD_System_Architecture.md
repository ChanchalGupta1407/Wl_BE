# WorkLeisure - System Architecture

## System Overview & High-Level Architecture

WorkLeisure transforms underutilized spaces in cafes, restaurants, and hotels into fully functional coworking environments during their off-peak hours. The platform caters to six user roles: Professional, Entity Manager, Admin, Referral Partner, Organisation, and Employee. Its architecture is comprised of a multi-repository MERN stack:

- **Backend**: Node.js/Express REST API, Dockerized, running on AWS
- **Frontend**: React/Vite SPA, delivered via AWS S3 and CloudFront
- **Database**: MongoDB Atlas for persistence
- **Realtime & Notifications**: Socket.IO for bi-directional communication, Firebase (push, social auth), AWS SNS (SMS)
- **Commerce**: Razorpay for payments, subscriptions, automated payouts
- **Media Storage**: AWS S3

This comprehensive integration delivers scalability, reliability, and advanced real-time features tailored to the evolving needs of modern work culture.

---

### Architecture Pattern

- **Type**: Modular Monolith (multi-repo, with strong layering and partial separation between API, services, and background workers)
- **Key Components**:
  - Frontend SPA (React/Vite)
  - Backend REST API (Node.js/Express)
  - MongoDB Atlas Database
  - Background Cron Processing
  - External Integrations (S3, Firebase, Razorpay, SNS, Socket.IO)

---

## System Diagram

**Major Connections & Data Flow:**

- *Frontend* communicates over HTTPS (REST) to *Backend API* (Node/Express, port 3000).
- *Frontend* connects via WebSocket (Socket.IO) to backend for chat/messages/real-time notifications.
- *Backend API* interacts with *MongoDB Atlas* (TLS over the wire) and manages transactions.
- *Firebase* is leveraged for push notification (FCM) delivery and social authentication flows.
- *Backend* integrates with:
  - AWS S3 for media uploads
  - AWS SNS for programmatic SMS dispatch
  - Razorpay for all payment, subscription, and payout workflows
- *Background Jobs* (CRON) run as part of backend containers, handling expiration, archival, recovery, reminders.

**High-Level Diagram (Description):**

- Users (all roles) access the SPA via CloudFront CDN.
- SPA interacts via REST and WebSocket with Express API behind AWS.
- Node.js backend mediates all workflow, manages user sessions, state, transactional data.
- Media (e.g., profile photos, food/menu images) stored on S3; all secure links generated server-side.
- Subsystems for payments (Razorpay), notifications (Firebase, SNS), and analytics (g4aService) are invoked as appropriate.
- Admin documentation delivered via /docs, API documentation available through Swagger UI.

---

### Data Model

Example Core Entities

```
User
  - _id: ObjectId (PK)
  - email: string (unique, indexed)
  - displayName: string
  - role: enum('professional', 'entity_manager', 'admin', 'referral_partner', 'organisation', 'employee')
  - firebaseUid: string (unique, indexed)
  - passwordHash: string (nullable if using social)
  - contactNumber: string
  - isActive: boolean
  - profileComplete: boolean
  - createdAt: Date
  - updatedAt: Date
```

`Entity`

- `_id: ObjectId (PK)`
- `name: string`
- `geoLocation: GeoJSON Point { type: 'Point', coordinates: [lng, lat] }`
- `address: string`
- `walletBalance: number (paise, indexed)`
- `status: enum('active', 'inactive', 'pending', 'banned')`
- `manager: ObjectId (User, ref)`
- `openingHours: object[]`
- `createdAt: Date`
- `updatedAt: Date`

`Booking`

- `_id: ObjectId (PK)`
- `type: enum('individual', 'team')`
- `user: ObjectId (User, ref, indexed)`
- `entity: ObjectId (Entity, ref, indexed)`
- `table: ObjectId (Table, ref)`
- `price: number (calculated - 150/hr or 250/day)`
- `status: enum('booked', 'completed', 'cancelled', 'pending', 'expired')`
- `from: Date`
- `to: Date`
- `createdAt: Date`
- `updatedAt: Date`

`Table`

- `_id: ObjectId (PK)`
- `entity: ObjectId (Entity, ref, indexed)`
- `name: string`
- `capacity: number`
- `location: GeoJSON Point`
- `status: enum('available', 'reserved', 'blocked')`

Other Important Models

- **ActiveSubscription**

  - Type: enum('day', 'week', 'month', 'year')
  - Recovery: fields for grace and reactivation
  - Linked to User and/or Organisation

- **Plan**

  - One-time or recurring flag
  - Features, pricing, frequency

- **PaymentTransaction**, **WalletTransaction**, **FoodOrder**, **Menu**, **Organisation**, **CommunityPost**, **Conversation**, **Message**, **Notification**, **SupportTicket**, **Feedback**, **CreditPoint**, **PromoCode**, **Referral**, **VenuePresence**

Relationships

- User → Booking: One-to-many
- User → ActiveSubscription: One-to-many
- Entity → Booking: One-to-many
- Entity → Table: One-to-many
- Organisation ↔ Employee: One Org, many employees
- Conversation ↔ Message: One-to-many

*Indexes*: All relations, frequently searched fields (\_id, email, firebaseUid, walletBalance) are indexed. Uniqueness constraints on email, firebaseUid, often on contactNumber.

---

## Advanced Technical Integrations

### 1. Notification Pipeline (SNS/SQS Worker)
To handle high-volume event dispatching without blocking the main API thread, the platform uses a decoupled message queue:
- **Producer:** `notificationService.js` creates a MongoDB `Notification` and publishes an event to an AWS SNS Topic.
- **Broker:** SNS fans out messages to an AWS SQS Queue.
- **Consumer:** A long-polling background process (`notificationWorker.js`) consumes SQS messages.
- **Multi-Env Filtering:** The worker strictly cross-references `NODE_ENV` against the message payload to prevent cross-contamination.
- **Dispatch:** Delivers via FCM (Push), AWS SNS (SMS), or localized Socket.IO broadcasts.

### 2. AI Audit System (ML Child Process)
To maintain platform standards without compromising API responsiveness during blocking ML inferences.
- **Architecture:** The server forks a **Child Process** (`aiAuditWorkerTask.js`) executing the `onnxruntime-node` module.
- **Model:** YOLOv8n (Nano) in ONNX format.
- **Logic:** Scores "Proxy Objects" (WiFi routers, AC) against heuristic weights in `aiAuditRules.json`.

### 3. Concurrency & Locking Integrity
- **Pessimistic Locking:** To prevent double-bookings during high traffic, Mongoose transactions apply a `$set: { updatedAt: new Date() }` write-lock on the affected `Table` documents. Overlap detection runs *inside* this locked window.
- **Secure Payment Orchestration:** Razorpay signature validation happens *outside* the DB transaction to avoid holding locks during network latency. Once verified, atomic Phase 2 processing begins.

### 4. Background Orchestration (System CRONs)
The platform relies heavily on scheduled state management:
- **`subscriptionRecovery` (10m):** Sweeps for `pending_payment` subscriptions.
- **`paymentRecovery` (5m):** Recovers orphaned payments via Razorpay checks.
- **`subscriptionExpiry` (1h):** Marks plans as `expired` where `endDate < Date.now()`.
- **`updateExpiredBookings` (1m):** Transitions `CONFIRMED`/`ACTIVE` bookings to `COMPLETED`.
- **`bookingReminderCron` (15m):** Dispatches arrival push notifications.
- **`creditExpiry` (Daily):** Audits and expires legacy `CreditPoint` balances.

---

## API Design

### User API

```
POST /api/users/register
  Auth: public
  Body: { email, password?, displayName, role, firebaseToken }
  Response: { user, jwtToken }
```

`POST /api/users/login`\
`Auth: public`\
`Body: { email, password | firebaseToken }`\
`Response: { user, jwtToken, refreshToken }`

### Booking API

```
POST /api/bookings
  Auth: required
  Body: { entityId, tableId, from, to, type }
  Response: { booking, paymentSummary }
```

`GET /api/bookings`\
`Auth: required`\
`Query: { status?, date? }`\
`Response: { bookings: [...] }`

### Payment API (Razorpay)

```
POST /api/payments/checkout
  Auth: required
  Body: { bookingId, paymentMethod }
  Response: { paymentOrderId, razorpayKey }
```

`POST /api/payments/webhook`\
`Auth: public (validated by Razorpay signature)`\
`Body: { ... }`\
`Response: { status }`

### Notification API

```
POST /api/notifications/push
  Auth: required
  Body: { userId, title, message }
  Response: { success: boolean }
```

*All major resources support standard CRUD. Documentation is auto-generated via Swagger UI.*\
*Pagination: Standard* `?page=`*,* `?limit=`*,* `?cursor=` *for large results. Errors: Consistent* `{ error: string, code: number, details }` *format. Throttling: Global 100 req/min/user, special limits on payment routes.*

---

## Auth & Permissions

### Authentication

- **Provider**: Firebase Auth (social + email/password), validated server-side using Firebase Admin SDK.
- **Flow**: SPA handles initial login via Firebase; backend verifies either JWT or custom token, issues its own JWT for session.
- **Session Handling**: JWT (via Bearer Authorization header), refresh tokens stored httpOnly, short-lived JWTs (15 mins) with refresh endpoint.
- **Password**: Optional if using social auth; otherwise bcrypt hash.

### Authorization

- **Roles**:

  - Professional: Bookings, payments, limited messaging.
  - Entity Manager: Venue management, staff, earnings, bookings.
  - Admin: Global, manage all data.
  - Referral Partner: Referral dashboard, lead tracking.
  - Organisation: Team management, billing, presence.
  - Employee: Join organisations, bookings on behalf.

- **Enforcement**:

  - Express middleware: `auth.js` (general), `adminAuth.js`, `subscriptionAuth.js`, `socketAuth.js`, `captcha.js`.
  - Route-level and controller-level checks.
  - Socket.IO handshake middleware for real-time events.

- **Public Endpoints**: Registration, login, payment webhooks, OTP verification, venue discovery.

### Multi-tenancy

- Data access is strictly scoped.
  - Organisations only see their employees/bookings.
  - Entities locked to their managers.
  - RLS (Row Level Security) enforced in services and queries.

---

## Third-Party Services

| Service | Purpose | SDK/Lib Used | Env Vars | Failure Handling |
| --- | --- | --- | --- | --- |
| Firebase | Auth, FCM Push | firebase-admin, web | FIREBASE\_\* | Auth fallback to password; retry for push; alert |
| Razorpay | Payments, Payouts | razorpay npm | RAZORPAY\_\* | Transaction recovery via cron jobs |
| AWS S3 | Media Storage | aws-sdk v3 | S3\_\* | Queue and retry; fallback response to client |
| AWS SNS | SMS Notifications | aws-sdk v3 | SNS\_\* | Remind via push/email if SMS fails |
| CloudFront | CDN, SSL | AWS managed | CLOUDFRONT\_\* | Health monitoring, auto-invalidation on deploy |
| MongoDB Atlas | Data persistence | mongoose | MONGODB_URI | Auto-reconnection, failover clusters |

- **Other services**:
  - BedrockService (AI, via AWS Bedrock APIs)
  - g4aService (analytics – custom or GA4 SDK)
  - aiAuditService (content moderation, via AI/ML REST API)
  - wifiService (WiFi access management APIs)

---

## Frontend Architecture

### Tech Choices

- **Framework**: React 18+, Vite (for optimal dev/prod speed and module splitting)
- **Routing**: react-router-dom v6
- **State Management**: Redux Toolkit (redux-persist for auth/session)
- **Server State**: RTK Query (with centralized baseQueryWithAuth for all API calls)
- **Real-Time**: Socket.IO client with Redux-backed events and optimistic UI flows
- **Styling**: Tailwind CSS (utility-first), with contextual SCSS modules for legacy components
- **Performance**:
  - Gzip/Brotli on assets (CloudFront, S3)
  - Vendor chunk splitting (Vite/manual config)
  - Deferred and dynamic imports for low TTI
  - Esbuild for JS minification

### Page Structure

| Path | Purpose |
| --- | --- |
| `/` | Role-targeted landing page |
| `/workspace` | Discovery, map, search for venues/slots |
| `/app` | Main dashboard (based on user role) |
| `/bookings` | Booking management |
| `/payments` | Payment/subscriptions |
| `/referrals` | Referral dashboard |
| `/entity/onboarding` | EntityOnboardingStepper |
| `/org/manage` | Organisation management (Org/Employee roles) |
| `/settings` | User/org settings |
| `/community` | Community posts, events, chat |
| `/support` | Support tickets, help |
| `/docs` | Internal documentation hub |

**Layouts:**

- *WorkspaceLayout*: Used for `/workspace`, `/`
- *AppLayout*: Used for `/app`, `/bookings`, `/payments`, etc.
- *EntityOnboardingStepper*: Custom layout for entity registration

### Data Fetching Strategy

- *All pages are lazy loaded (React.lazy)*; hydration triggered only on viewport (where feasible).
- *RTK Query* manages server state, cache, and revalidation.
- *baseQueryWithAuth* injects JWT from redux-persist into all API requests.
- Socket.IO events update Redux store in real-time (messages, notification badge).
- Global loading spinners, error catch pages, and toast notifications for API errors.
- Sensitive pages/sections guarded via `<ProtectedRoute>` and `<ProfileCompletionGuard>`.

---

## Infrastructure & Deployment

### Hosting

- **Frontend**: Hosted on AWS S3 (static assets), distributed via AWS CloudFront CDN with SSL termination and Brotli/Gzip compression.
- **Backend**: Node.js/Express app containerized via Docker (Node 22), deployed on AWS ECS/Fargate clusters, exposed port 3000.
- **Database**: MongoDB Atlas (multi-region, backup enabled)
- **Environments**:
  - Production: Fully scaled, all integrations live, secret keys from Parameter Store/Secrets Manager
  - Staging: Same infra, test integrations, sandbox transactions
  - Development: Isolated sandbox, seeded data, relaxed monitoring
  - Local: Docker Compose for backend/db, `.env.local` for secrets

### CI/CD Pipeline

- **Build/Test**: GitHub Actions/CD pipeline runs tests, lints, and builds Docker images on every push and PR
- **Deploy**:
  - PRs: Auto-deploy to staging environment (preview)
  - `main` branch: Deploy to production (manual approval if needed)
- **Monitoring**:
  - Sentry for error tracking (frontend/background jobs)
  - CloudWatch for backend logs/alerts
- **APIs**: OpenAPI/Swagger updated on deploy; health checks on `/api/health`

### Environment Variables

- **Auth**: `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, `JWT_SECRET`
- **Database**: `MONGODB_URI`
- **AWS/S3**: `S3_BUCKET_NAME`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`
- **SNS**: `SNS_ACCESS_KEY`, `SNS_SECRET_KEY`, `SNS_REGION`
- **Razorpay**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
- **CloudFront**: `CLOUDFRONT_DISTRIBUTION_ID`
- **Analytics**: `GA4_MEASUREMENT_ID`
- **AI/Bedrock**: `BEDROCK_API_KEY`
- **Feature Flags**: `ENABLE_PAYMENTS`, `ENABLE_AI_AUDIT`*Secrets managed via AWS Parameter Store or Secrets Manager. No secrets in build artifacts.*

---

## Security Architecture

### Authentication Flow

- SPA initiates login (email/password or social) via Firebase client SDK; refresh tokens/store in httpOnly cookie
- Backend validates Firebase ID token using Firebase Admin SDK, issues local JWT/session
- JWTs (short-lived, Bearer token) used for all secure API calls; refresh tokens endpoint for re-issue on expiry

### Authorization

- 6 roles enforced at:
  - Router (Express middleware): `auth.js`, `adminAuth.js`, `subscriptionAuth.js`, `socketAuth.js`, `captcha.js`
  - Service/Controller: fine-grained RBAC, organisation/entity isolation
- Key commerce flows (bookings/payments/wallet updates) use Mongoose transactions with *pessimistic locking* to prevent race conditions

### API Security

- Helmet.js secures HTTP headers (XSS, CSP, etc)
- CORS whitelist for all environments; never `*`, always explicit origins
- Swagger UI protected by admin route
- Rate limits at API gateway; additional per-action throttling

### Data Protection

- User data in Mongo is access-controlled by role and context (entity/org scoping)
- Payment flows and wallet ops: all via DB transaction, no partial updates
- All media uploads via signed URLs with short timeouts

### Frontend Guards

- `<ProtectedRoute>`: Wrapper for all private routes; reads redux and validates token
- `<ProfileCompletionGuard>`: Restricts sensitive/commercial actions until user profile is fully completed

---

## Real-Time Communication Architecture

WorkLeisure’s real-time experience is underpinned by Socket.IO, providing robust bidirectional communication across all user roles for chat and instant notifications.

- **Backend Socket.IO**: Layered via `socketAuth` middleware; users must authenticate on connection.

- **Frontend Integration**:

  - `socketService.js` instantiated globally in `App.jsx`
  - Redux actions triggered by incoming socket events; e.g.,
    - `receiveMessage` — Ingests chat message, appends to conversation, pops toast
    - `userConversations` — Fetches/updates open chats
    - `conversationHistory` — Loads paginated chat history on demand
    - `notification` — Real-time badge update, system toasts

- **Security**:

  - All socket connections validated with JWT (issued post-Firebase auth).
  - Socket events are role-checked and contextually scoped (e.g., only entity managers see booking events for their venues).

- **State Management**:

  - Redux is the single source of truth; UI components subscribe selectively.
  - All socket-driven updates trigger Redux mutations, ensuring consistency even with rapid-fire events.

- **Resilience**:

  - Exponential backoff & auto-reconnect on network drops.
  - Client toast notifications for failure/success feedback on message send, payment state, booking status, etc.

---

*This architecture blueprint assembles a robust, modern digital workspace management platform, capable of flexibly serving its diverse user base while maintaining high standards of security, performance, and extensibility.*
