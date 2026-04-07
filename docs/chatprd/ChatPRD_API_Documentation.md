# WorkLeisure - API Documentation

## API Overview & Global Conventions

The WorkLeisure API is a comprehensive, modular suite designed to power all core functions of the WorkLeisure platform, supporting workspace bookings, commerce workflows, entity management, user experience, B2B engagement, operational analytics, and internal toolkits.

**Base URL:**

- Production: `https://api.workleisure.in/api`
- Development: `http://localhost:3000/api`

**Authorization Pattern:**

- Bearer Token via `Authorization` HTTP header

**Data Format:**

- All request and response data use JSON

**Critical Commerce:**

- Key commerce routes (e.g., booking, payment) employ Mongoose transactions with pessimistic locking to ensure integrity.

**Documentation:**

- Live, interactive Swagger API docs at `/api-docs` (protected with basic authentication).

---

## Purpose

WorkLeisure’s API platform empowers partners, workspace managers, corporate clients, and end-users to:

- Search, discover, and book workspaces (coworking, cafes, meeting rooms) with dynamic pricing and real-time availability.
- Onboard and manage venues/entities, including visual assets and operational parameters.
- Execute secure payments and subscriptions with transactional reliability.
- Manage user and workspace profiles, preferences, notifications, and communications.
- Drive B2B and growth programs, including referrals, promotions, and organization management.
- Obtain analytics, operational controls, and community engagement tooling.

**Primary Consumers:**\
Developers integrating workspace search/booking, workspace owners, B2B HR/admins, and operational analysts.

---

## Architecture

- **API Style:** RESTful JSON over HTTPS
- **Base Paths:**
  - Versioning: `/api` (current), future versions to increment path (`/api/v2/`)
  - Documentation: `/api-docs` (Swagger UI, basic auth protected)
- **Throttling:**\
  Standard rate limits enforced per tier (see Rate Limits), 429 returned on breach.
- **Data Format:**\
  Strictly JSON for requests and responses.
- **Environments:**
  - Production: `https://api.workleisure.in/api`
  - Development: `http://localhost:3000/api`

---

## Core Capabilities

- **Workspace Search & Booking:**\
  Real-time search, booking, and QR-based check-in for coworking spaces, cafes, rooms, and desks.
- **Entity & Menu Management:**\
  Venue owners manage profile, images, amenities, menu, operating hours.
- **Payment, Plans & Wallet:**\
  Bookings, subscriptions (recurring/one-time), payments, entity wallets, cashouts.
- **User Profiles & Social Auth:**\
  Standard, JWT and Firebase (Google, etc.) authentication, granular notification preferences.
- **Referral & Promotions:**\
  Growth APIs for code-driven promotion, referral tracking, and reward injection.
- **B2B Team Management:**\
  Company portals, employee invitations, budget/subsidy control.
- **Analytics & Admin Operations:**\
  Metrics, Support Desk, Entity audits, Community feeds, Feedback, Moderation.
- **Internal Tooling:**\
  Markdown-powered documentation, CRON orchestration, developer utilities.

---

## Authentication

### Methods

- **Method:** Bearer Token (JWT)
- **Setup:**
  1. Register via `/api/auth/register` (user/password or social provider)
  2. Login via `/api/auth/login` or `/api/firebaseAuth/socialLogin`
  3. Receive JWT token on successful auth
- **Usage:**\
  Include your token in every request header: 

  ```
  Authorization: Bearer YOUR_TOKEN
  ```

### Quick Start

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
  https://api.workleisure.in/api/user/profile
```

### Token Management

- **Obtain:** On login/register/social login
- **Refresh:** Via `/api/auth/refresh`
- **Expiration:** Short-lived (1h), use refresh token cycle
- **Storage:** Store in secure HTTP-only cookie or mobile keychain; never expose in client-side code

---

## Common Issues

- **401 Unauthorized:**\
  Token missing, expired, or invalid. Solution: Re-authenticate and replace token.
- **429 Rate Limited:**\
  Too many requests. Solution: Back off and retry using recommended backoff.
- **400 Validation Errors:**\
  Input rejected. Solution: Check required fields and value types.

---

## Endpoints

### Authentication & User Management

User Registration and Login

```
POST /auth/register
  Description: Register with email, mobile, password
  Auth: Public
```

`Request Body:`\
`{ email: string, password: string, mobile: string }`

`Response (200):`\
`{ token: string, refreshToken: string, user: { ... } }`

`Error Responses:`\
`- 400: Invalid input`\
`- 409: Email/mobile already in use`

```
POST /auth/login
  Description: Standard email/mobile login
  Auth: Public

  Request Body:
    { email: string, password: string }

  Response (200):
    { token: string, refreshToken: string, user: { ... } }
```

Firebase (Google/etc.) Social Login

```
POST /firebaseAuth/socialLogin
  Description: Login via Firebase-supported social provider
  Auth: Public
```

`Request Body:`\
`{ token: string }`

`Response (200):`\
`{ token: string, refreshToken: string, user: { ... } }`

User Profile & Preferences

```
GET /user/profile
  Description: Retrieve current user's profile
  Auth: Required
```

`Response (200):`\
`{ id: string, name: string, email: string, ... }`

```
PATCH /user/preferences
  Description: Update workspace types, notification, or quiet hours
  Auth: Required

  Request Body:
    { workPreferences: object, notificationSettings: object, quietHours: { start: string, end: string } }

  Response (200):
    { message: string }
```

---

### Workspace & Entity Management

Entity CRUD

```
POST /entity
  Description: Register new cowork/venue with amenities, location (GeoJSON)
  Auth: Required (Entity Manager/Admin)
```

`Request Body:`\
`{ name: string, type: string, geo: GeoJSON, amenities: [...], images: [...] }`

Table & Room Management

```
GET /tables/availability?entityId=...&date=...
  Description: Get desks/rooms/spaces availability for entity/date
  Auth: Required
```

`Response (200):`\
`[ { table_no: string, available: bool, ... }, ... ]`

F&B Ecosystem (Food & Beverage)

```
POST /api/menu/upload
  Description: AI-driven extraction of menu items from photos via AWS Bedrock integration.
  Auth: Entity Manager

POST /api/food-orders
  Description: Place an order. Constraint: Requires a CONFIRMED booking at the venue. Snapshots current prices.
  Auth: Required
```

---

### Booking, Payment & Transaction APIs

Booking Core

```
POST /booking
  Description: Book slot with dynamic pricing (150/hr, 250/day), validates and holds via transaction
  Auth: Required
```

`Request Body:`\
`{ entityId: string, tableNo: string, date: string, plan: string }`

`Response (200):`\
`{ bookingId: string, status: string, price: number }`

Payment

```
POST /payment/razorpay/order
  Description: Initiate payment order with Razorpay
  Auth: Required
```

`Request Body:`\
`{ bookingId: string, amount: number }`

`Response (200):`\
`{ orderId: string, status: string }`

Webhook Listener

```
POST /webhooks/razorpay
  Description: Listen for Razorpay events—Charged, Captured, Failed
  Auth: Public (verify source via signature)
```

`Request Body:`\
`{ event: string, payload: object }`

`Response (200):`\
`{ received: true }`

Subscriptions & Passes

```
POST /api/subscriptions/subscribe
  Description: Request a Pass (Day, Week, Month, Year).
  Auth: Required

POST /api/subscriptions/verify-payment
  Description: Activates the plan; instantly dispenses Credit Points based on tier.
  Auth: Required
```

Entity Wallet & Cashout

```
GET /api/wallet/balance
  Description: Returns Entity walletBalance atomically incremented via bookings, F&B, and Send Money.
  Auth: Entity Manager

POST /api/wallet/cashout-request
  Description: Request payout. Enforces KYC, balance limits, and frequency policies (Weekly/Monthly).
  Auth: Entity Manager
```

---

### Growth, Engagement & B2B APIs

Referrals

```
POST /referral/track
  Description: Track referral and inject reward (WP/Partner)
  Auth: Required
```

`Request Body:`\
`{ code: string, partnerId?: string }`

Promo Codes

```
POST /promoCodes/apply
  Description: Apply promo code (atomic, limits enforced)
  Auth: Required
```

`Request Body:`\
`{ code: string, bookingId: string }`

B2B Portal

```
POST /organisations/invite
  Description: Invite employee to corporate portal
  Auth: Required
```

`Request Body:`\
`{ organisationId: string, email: string }`

```
POST /api/organisations/bookings/:id/clock-in
  Description: Attendance tracking mechanism for corporate HR audits.
  Auth: Employee
```

Community & Presence

```
POST /community/check-in
  Description: Opts user into VenuePresence for the day; triggers Socket.IO "Here Now" broadcast.
  Auth: Required

POST /community/connect
  Description: Send a networking connection request. Rate-limited to 20/day.
  Auth: Required
```

---

### Operations, Analytics & Admin APIs

Dashboard Metrics

```
GET /dashboard/admin
  Description: Consolidated metrics for admin panel (bookings, revenue, leads)
  Auth: Admin
```

Support Ticket

```
POST /supportTicket
  Description: Create ticket for booking/support issues
  Auth: Required
```

`Request Body:`\
`{ bookingId?: string, category: string, message: string }`

Entity Audit

```
PUT /admin/entities/:id/audit
  Description: Audit/Moderate entity state (pending, approved, blocked)
  Auth: Admin
```

---

### Internal Tools & Documentation APIs

Documentation Hub

```
GET /docs
  Description: List/categorize markdown docs, renders via Marked with Mermaid (inline editor, Git sync)
  Auth: Required (internal)
```

CRON Management

```
POST /cron/job
  Description: Trigger, schedule, or update CRON jobs
  Auth: Admin
```

---

## Grouping

Endpoints are grouped by resource:

- **User & Auth**: `/auth`, `/firebaseAuth`, `/user`, `/notificationPreferences`
- **Entities**: `/entity`, `/tables`, `/menu`, `/menuPublic`, `/masterdata`
- **Booking/Transactions**: `/booking`, `/payment`, `/plan`, `/subscriptions`, `/wallet`
- **Growth/B2B**: `/referral`, `/promoCodes`, `/organisations`, `/creditpoint`
- **Ops & Admin**: `/dashboard`, `/admin`, `/supportTicket`, `/feedback`, `/conversations`, `/community`, `/visitor`, `/todayTimer`, `/foodOrder`
- **Internal Tools**: `/docs`, `/dev-tools`, `/cron`

---

## Pagination

Most list endpoints use cursor-based pagination:

- **Request:**\
  `?limit=20&cursor=ENTITY_ID`
- **Response:**

  ```
  {
    "items": [ ... ],
    "nextCursor": "NEXT_ENTITY_ID"
  }
  ```

---

## Error Handling

All errors are structured and actionable.

### Error Response Format

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Email is required",
    "details": [ ... ]
  }
}
```

### Error Code Reference

| Code | HTTP Status | Description | Resolution |
| --- | --- | --- | --- |
| VALIDATION_ERROR | 400 | Invalid input | Check request body |
| UNAUTHORIZED | 401 | Missing or invalid token | Re-authenticate |
| FORBIDDEN | 403 | Insufficient permissions | Check API key scopes |
| NOT_FOUND | 404 | Resource doesn't exist | Verify resource ID |
| RATE_LIMITED | 429 | Too many requests | Back off and retry |
| INTERNAL_ERROR | 500 | Server error | Retry; contact support if needed |

---

## Retry Strategy

- **Retryable Errors:** 429, 500, 503
- **Strategy:** Exponential backoff with jitter (e.g., 1s, 2.5s, 6s, ±20%)
- **Max Attempts:** 5

---

## Code Examples

### cURL

```bash
curl -X POST https://api.workleisure.in/api/booking \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"entityId": "ENT123", "tableNo": "01", "date": "2024-06-12", "plan": "hourly"}'
```

### JavaScript

```javascript
const response = await fetch('https://api.workleisure.in/api/booking', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer TOKEN',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    entityId: 'ENT123',
    tableNo: '01',
    date: '2024-06-12',
    plan: 'hourly'
  }),
});
const data = await response.json();
```

### Python

```python
import requests
```

`response = requests.post(`\
`'https://api.workleisure.in/api/booking',`\
`headers={'Authorization': 'Bearer TOKEN'},`\
`json={'entityId': 'ENT123', 'tableNo': '01', 'date': '2024-06-12', 'plan': 'hourly'}`\
`)`\
`data = response.json()`

---

## Webhooks & Events

### Available Events

- **razorpay.payment.captured**: Fires when payment is fully captured (includes orderId, bookingId, amount).
- **razorpay.payment.failed**: On payment failure (includes bookingId, error cause, user).
- **razorpay.payment.authorized**: When payment is authorized but not yet captured.

### Webhook Setup

- Point your webhook receiver URL to `/api/webhooks/razorpay`
- Verify Razorpay signature header using their recommended HMAC method
- Retries: API will attempt up to 3 times on 5xx or network errors

### Security

- Always check Razorpay signature against your server-side secret.
- Optionally restrict to Razorpay IPs (if available).
- Consume webhook payloads idempotently: ignore duplicate events using `event.id`.

---

## SDKs, Rate Limits & Support

### SDKs & Libraries

- **Official SDKs:** Coming soon (Node.js, Python); use OpenAPI spec for codegen.
- **OpenAPI Spec:** Accessible at `https://api.workleisure.in/api-docs/openapi.json`

### Rate Limits

| Tier | Requests/min | Burst | Notes |
| --- | --- | --- | --- |
| Free | 60 | 20 |  |
| Pro | 600 | 100 |  |
| Enterprise | Custom | Custom | Negotiated per contract |

### Support & Resources

- **Status Page:** [status.workleisure.in](https://status.workleisure.in)
- **API Docs:** <https://api.workleisure.in/api-docs>
- **Community & Forums:** [community.workleisure.in](https://community.workleisure.in)
- **Support:** [support@workleisure.in](mailto:support@workleisure.in)
- **Changelog:** [docs.workleisure.in/changelog](https://docs.workleisure.in/changelog)
