# Workleisure: Event Management Workflow

The Event system allows professionals, entity managers, and admins to create, manage, and attend events at Workleisure venues. Events can be free or paid, and require admin approval before going live.

## 1. Event Lifecycle

```
Create Event ──► Pending Approval ──► Admin Review ──► Published ──► Public Browsing ──► Booking ──► Payment ──► Attendance
                                         │
                                         ├─► Approved (goes live)
                                         └─► Rejected (with reason)
```

## 2. User Roles & Access

| Role | Capabilities |
| :--- | :--- |
| **Professional** | Create events, view own events (`/booking/my-events`), book events |
| **Entity Manager** | Create events at their venue (`/entity-manager/entity-events`), manage event details |
| **Admin** | Approve/reject events (`/admin/event-approvals`), view all events (`/admin/all-events`), edit any event |
| **Public (Unauthenticated)** | Browse public events (`/events`), view past events, view event details |

## 3. Frontend Routes

### Public Routes (No Auth)
| Route | Component | Description |
| :--- | :--- | :--- |
| `/events` | `PublicEventsPage` | Browse all published events |
| `/events/past` | `PastEventsPage` | Past events archive |
| `/events/:eventId` | `EventDetailPage (role: public)` | Event details (public view) |
| `/events/payment` | `EventPaymentPage` | Process event payment |

### Authenticated Routes
| Route | Role | Component |
| :--- | :--- | :--- |
| `/booking/my-events` | Professional | `MyEventsPage` |
| `/booking/events/create` | Professional | `CreateEvent` |
| `/booking/events/detail` | Professional | `EventDetailPage` |
| `/entity-manager/entity-events` | Entity Manager | `EntityEvent` |
| `/entity-manager/events/create` | Entity Manager | `CreateEvent` |
| `/admin/event-approvals` | Admin | `AdminEventApprovalPage` |
| `/admin/all-events` | Admin | `AdminAllEventsPage` |
| `/admin/events/edit` | Admin | `CreateEvent (edit mode)` |

### Workspace Layout Routes
| Route | Component |
| :--- | :--- |
| `/events/create` | `CreateEvent` |
| `/events/detail` | `EventDetailPage` |
| `/my-events` | `MyEventsPage` |
| `/event-submitted` | `EventSubmitted` |
| `/events/confirm-booking` | `EventBookingConfirmPage` |
| `/workspace-events` | `WorkspaceEventsPage` |

## 4. Booking Flow & Full User Journeys

The Event system supports 4 distinct event configurations, as well as a seamless edge-case flow for "Walking Users" (Guests).

### 4.1 Invite-Only + Paid Event
The host maintains strict control over who can register. Payment is collected after approval. Supports both organic discovery and proactive host invitations.

**Flow A — Organic Discovery (User Requests to Join)**
* **Discovery:** User lands on the publicly visible event page. CTA shows "Show Interest".
* **Request:** User clicks "Show Interest" → request sent to backend → button updates to "Interest Under Review".
* **Host Approval:** Host Admin sees requested invite in dashboard → clicks "Approve". Backend sets invite to `accepted` and sends "Invite Approved" email with a secure event link.
* **Registration & Checkout:** User clicks link → button shows "Register / Buy Ticket" → selects seats → pays via Razorpay.
* **Completion:** Payment verified → registration created → confirmation email with QR pass → button updates to "Reserved".

**Flow B — Proactive Invitation (Host Invites User)**
* **Host Invites:** Host Admin enters user's email in event dashboard → clicks "Send Invites".
* **Invitation Email:** Backend creates EventInvite with status: `pending` → sends "Event Invitation" email with a unique `?invite=TOKEN` link.
* **User Accepts:** User clicks the link → frontend auto-calls `acceptEventInvite`.
* **Auto-Login:** Backend verifies token → auto-creates account if user is new → returns JWT tokens → logs user in → invite status becomes `accepted`.
* **Registration & Checkout:** Toast shown: "Invitation accepted!" → user clicks "Register / Buy Ticket" → completes Razorpay checkout.
* **Completion:** Payment verified → QR code pass sent via email.

### 4.2 Invite-Only + Free Event
Friction is minimised — users are automatically registered the moment they are approved or accept an invitation. No checkout step.

**Flow A — Organic Discovery (User Requests to Join)**
* **Discovery & Request:** Identical to Invite-Only + Paid Flow A. User expresses interest; invite status becomes `requested`.
* **Host Approval:** Host Admin views dashboard → clicks "Approve".
* **Auto-Registration:** Backend detects Free event and automatically:
    * Sets invite to `accepted`.
    * Calls `autoRegisterForFreeEvent()` — securely reserves seat in a DB transaction.
    * Generates QR Code pass and sends "Registration Confirmed" email.
* **Completion:** User is fully registered with no checkout. Event page shows "Reserved".

**Flow B — Proactive Invitation (Host Invites User)**
* **Host Invites:** Host Admin enters user's email → clicks "Send Invites".
* **Invitation Email:** Backend creates `pending` invite → sends email with `?invite=TOKEN` link.
* **User Accepts & Auto-Registers:** User clicks link → frontend calls `acceptEventInvite` → backend verifies token → auto-logs user in → detects Free event → immediately triggers `autoRegisterForFreeEvent()`.
* **Frictionless Completion:** Toast shown: "You're registered! Check your email for your confirmation with QR pass." User is fully booked in a single click.

### 4.3 Public + Free Event
Anyone can join instantly — no host approval required, no payment.
* **Discovery:** User lands on event page. CTA shows "Register / Book".
* **Checkout Bypass:** User confirms details → Price is ₹0 so Razorpay is skipped entirely.
* **Completion:** Instantly registered → QR code pass sent via email → button updates to "Reserved".

### 4.4 Public + Paid Event
Anyone can join — payment is the only gate. No host approval required.
* **Discovery:** User lands on event page. CTA shows "Register / Book".
* **Checkout:** User selects seats, applies promo codes → backend securely initialises a Razorpay order.
* **Payment Verification:** User completes payment → frontend verifies Razorpay signature with backend.
* **Completion:** Registration finalised → confirmation email with QR pass → button updates to "Reserved".

### 4.5 Walking User (Guest) Flow — Common Pattern
All event types handle unauthenticated guests consistently via Magic Link authentication. No action is lost when a guest authenticates mid-flow.
* **Step 1:** Guest clicks any CTA (Show Interest, Register, etc.) → `EventAuthModal` collects Name, Email, Phone.
* **Step 2:** Magic Link email sent → user clicks link.
* **Step 3:** Token verified → account auto-created if new → user logged in.
* **Step 4:** Pending action (interest request, invite acceptance, or booking) is completed automatically.
* **Step 5:** User redirected to event page with a success toast.

## 5. Admin Moderation

- **Approval Queue:** `AdminEventApprovalPage` lists pending events.
- **All Events:** `AdminAllEventsPage` provides a global view of all events across the platform.
- **Edit Capability:** Admins can edit any event via `CreateEvent` with admin role context.
