# WorkLeisure - Site Map

This document presents a comprehensive site map for the WorkLeisure platform. It details all major routes, access controls, and global components as they relate to the user journey for public visitors, professionals, entity managers, administrators, organisations, referral partners, and employees.

---

## Public Pages (No Authentication)

The following routes are accessible to all users without requiring authentication. They serve as the primary touchpoints for workspace discovery, user onboarding, information dissemination, events, and legal documentation.

| Route | Purpose / Content |
| --- | --- |
| `/` | **Home:** Landing page with hero section, workspace search, testimonials, and clear call-to-action buttons. |
| `/about` | **About Us:** Platform story, mission, and team introduction. |
| `/contact-us` | **Contact Us:** Interactive form for inquiries and support requests. |
| `/signin` | **Sign In:** Email/password and social authentication options. |
| `/register` | **Register:** Multi-step onboarding flow for new user registration. |
| `/otp-login` | **OTP Login:** Passwordless login via One-Time Password. |
| `/forgot-password` / `/reset-password` | **Password Recovery:** Request and execute password reset workflows. |
| `/verify-email/:token` | **Email Verification:** Token-based validation following registration. |
| `/subscription-plans` | **Subscription Landing:** Overview of general subscription options. |
| `/privacy-policy` | **Privacy Policy:** Legal and privacy information. |
| `/terms-conditions` | **Terms & Conditions:** User agreement and service terms. |
| `/working-professional` | **WPHome:** Information hub for professionals. |
| `/working-professional/subscription-plans` | Specific subscription plans for professionals. |
| `/entity` | **EntityHome:** Landing for workspace entities/managers. |
| `/entity/subscription-plans` | Workspace entity subscription plan overview. |
| `/organisation` | **OrganisationHome:** Corporate user landing page. |
| `/organisation/subscription-plans` | Organisation-focused subscription offering. |
| `/referral-partner-home` | **RefHome:** Landing for referral partners. |
| `/events` | **PublicEventsPage:** Public listing of upcoming events. |
| `/events/past` | **PastEventsPage:** Archived events for reference. |
| `/events/:eventId` | **EventDetailPage:** Public view of specific event details. |
| `/events/payment` | **EventPaymentPage:** Handles event fee payments for users. |
| `/send-money/:entityId` | **SendMoneyPage:** Facilitates P2P or P2B transfers to specified entities. |
| `/invitations/:token` | **InvitationHandler:** Manages invitation-based onboarding or workflows. |
| `/unauthorized` | Shown for attempted access without proper permissions. |
| `/error` | Generic error display for unhandled exceptions. |
| `/coming-soon` | Placeholder for features under development. |

---

## Workspace Discovery Pages

These pages allow all users to explore workspaces, view their details, and create or manage event bookings. The `WorkspaceLayout` ensures a consistent and immersive user experience for workspace seekers.

| Route | Description |
| --- | --- |
| `/workspace` | **WorkspaceListingPage:** Search with geolocation, filters, and intelligent recommendations. |
| `/workspace/:id` | **WorkspaceDetailPage:** Deep dive into a workspace, including amenities, user reviews, and a booking call-to-action. |
| `/events/create` | **CreateEvent:** Allows users to initiate new events at workspaces. |
| `/events/detail` | **EventDetailPage:** Detailed event information. |
| `/my-events` | **MyEventsPage:** User's upcoming and past events overview. |
| `/event-submitted` | **EventSubmitted:** Confirmation and summary after event creation. |
| `/events/confirm-booking` | **EventBookingConfirmPage:** Finalizes event booking with summary and payment. |
| `/workspace-events` | **WorkspaceEventsPage:** Calendar and list view of events at a workspace. |

---

## Working Professional Portal (/booking)

Accessible only to authenticated users with the "professional" role. The `ProfileCompletionGuard` ensures users have completed all necessary onboarding steps.

- **Profile Outside Guard:**

  - `/booking/profile`: Manage and update professional user profile.

- **Guarded Portal Routes:**

  - `/booking/dashboard`: Overview of active and upcoming bookings, workspace usage stats.
  - `/booking/my-bookings`: List and manage bookings, with integrated QR check-in system.
  - `/booking/gift`: Gift credits/subscriptions to others.
  - `/booking/credits`: View balance and transaction history for workspace credits.
  - `/booking/my-events`: View and manage personal event bookings.
  - `/booking/events/detail`: Access event specifics.
  - `/booking/events/create`: Propose or organize a new event.
  - `/booking/events/submitted`: Event submission confirmations.
  - `/booking/subscription`: Manage professional subscriptions and renewal.
  - `/booking/support`: Support tickets and helpdesk interface.
  - `/booking/networking`: NetworkingDashboard for professional connections.

---

## Entity Manager Portal (/entity-manager)

Secured for users with the "entity_manager" role, guided by an EntityOnboardingStepper for setup completion. Key routes:

- **Accessible outside completion guard:**

  - `/entity-manager/profile`: Manage manager/entity profile.
  - `/entity-manager/entity-events`: List and manage events for the workspace entity.
  - `/entity-manager/events/detail`, `/entity-manager/events/create`, `/entity-manager/events/submitted`: Manage event lifecycle tied to the entity.

- **ProfileCompletionGuard-protected functionalities:**

  - `/entity-manager` (Dashboard_UI): Key business metrics, utilization, trends for the entity.
  - `/entity-manager/audit-status`: Monitor ongoing AI Audit and documentation verification status.
  - `/entity-manager/menu`: Manage F&B and other service menus.
  - `/entity-manager/menu-items-details/:id`: Detail and edit menu items.
  - `/entity-manager/amenity`: Manage amenities offered.
  - `/entity-manager/space`: Manage physical spaces and their availability.
  - `/entity-manager/all-bookings`: View all workspace bookings.
  - `/entity-manager/subscriptions`: Manage entity's subscription plans.
  - `/entity-manager/wallet`: EntityWalletPage for financials and payouts.
  - `/entity-manager/table-management`: Assign and oversee workspace tables.
  - `/entity-manager/audit`: Track audits and compliance.
  - `/entity-manager/feedbacks`: Manage and respond to customer/user feedback.
  - `/entity-manager/support`: Raise and manage support requests.
  - `/entity-manager/food-orders`: Monitor and fulfil food orders.

---

## Admin Portal (/admin)

Admin-exclusive portal for advanced management, analytics, and configuration across WorkLeisure’s ecosystem. Accessible via the "/admin" route with redirection to "/admin/dashboard". Major areas:

| Section | Route(s) | Functionality |
| --- | --- | --- |
| Dashboard | `/admin/dashboard` | Holistic admin portal dashboard. |
| Entity Audit | `/admin/entity-audit` | Track, review, and audit entity actions and data quality. |
| User Management | `/admin/users-management`, `/admin/users-management/:id` | Manage users, view profiles and activity. |
| Event Approvals & Management | `/admin/event-approvals`, `/admin/all-events`, `/admin/events/edit` | Approve, oversee, and edit events as admin. |
| Entity Directory | `/admin/entities`, `/admin/entities/:id` | List and manage workspace entities. |
| Community Moderation | `/admin/community-moderation` | Address flagged content and moderate interactions. |
| Master Data & Visitors | `/admin/master-data`, `/admin/visitors` | Manage consistent reference data, oversee platform visitors. |
| Bookings & Reservations | `/admin/bookings`, `/admin/bookings-overview` | Track and analyze reservations and trends. |
| Referrals & Leads | `/admin/referral-management`, `/admin/referral-management-detail`, `/admin/leads`, `/admin/leads/:id` | Referral analytics and lead pipeline. |
| Campaigns (Email/SMS) | `/admin/email-campaigns`, `/admin/email-campaigns/create` | Manage, send, and review communication campaigns. |
| Audits | `/admin/AuditDetail/:entityId/:auditType/:auditItemId`, `/admin/audit-management` | Conduct and manage audits. |
| Plans & Organizations | `/admin/plans`, `/admin/organisations`, `/admin/organisations/:organisationId` | Manage plans and organization profiles. |
| Subscriptions | `/admin/subscriptions`, `/admin/subscriptions/:id` | End-to-end subscription management. |
| Promotions | `/admin/promo-codes` | Manage promotional codes and campaigns. |
| Support & Finance | `/admin/support-tickets`, `/admin/cashout-requests`, `/admin/transactions` | Handle support queries, payout requests, and transactions. |
| Cron Jobs & Menu | `/admin/cron-management`, `/admin/menu-management`, `/admin/food-orders` | Schedule jobs, oversee menu and food orders. |

---

## Organisation Portal (/org)

This area is accessible to users with the "organisation" role, focusing on managing organizational details, subscriptions, and employees.

| Route | Description |
| --- | --- |
| `/org/dashboard` | **OrganisationDashboard:** Centralized overview of organization metrics and workspace usage. |
| `/org/attendance` | **EmployeeAttendance:** View daily clock-ins and clock-outs from B2B bookings. |
| `/org/profile` | Manage organization information and contacts. |
| `/org/employee` | View and manage organization’s employee roster. |
| `/org/my-organisation` | Overview page for the organization's workspace activities. |
| `/org/employee/details` | Dive into individual employee details. |
| `/org/employee/add` | Add new employees through a dedicated form. |
| `/org/subscription` | Manage and review organizational subscriptions. |

---

## Referral Partner & Employee Portals

Distinct portals for referral partners and employees with targeted features.

### Referral Partner Portal

For users with the "referral_partner" role:

| Route | Description |
| --- | --- |
| `/referral-partner/dashboard` | **RefDashboard:** Central hub for referral performance metrics. |
| `/referral-partner/referrals` | Track the status and analytics of all referrals. |
| `/referral-partner/add-entity` | Register new workspace entities as a referral partner. |
| `/referral-partner/subscriptions` | Manage subscriptions acquired through referrals. |
| `/referral-partner/wallet` | View and withdraw referral earnings. |

### Employee Portal

For users with the "employee" role:

| Route | Description |
| --- | --- |
| `/employee/dashboard` | **EmployeeOverview:** Key workspace and employment details at-a-glance. |

---

## Global Components & Backend-Served Pages

Throughout the application, several components and backend-delivered pages are globally accessible or role-specific.

- **ChatWidget:** Real-time chat tool visible to organisation, employee, and professional users.
- **GlobalFeedbackModal:** Modal for collecting feedback, visible to all authenticated users.
- **FoodOrderModal:** Order food directly from dashboards; visible only to professionals.
- **ToastContainer:** Universal toast-based notifications for all users.

Additional backend-served pages:

| Route | Description |
| --- | --- |
| `/api-docs` | **Swagger UI:** API documentation secured with basic authentication. |
| `/docs` | **Documentation Hub:** Rich documentation center with Markdown, Mermaid support, inline editing, and Git sync. |

---

This site map provides a blueprint of WorkLeisure’s extensive routing and access control architecture, supporting a seamless experience for a diverse set of user roles and business functions.
