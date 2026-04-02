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

## 4. Booking Flow

1. User discovers event via public listing or workspace page.
2. Clicks "Book" on `EventDetailPage`.
3. Redirected to `EventBookingConfirmPage` to confirm details.
4. For paid events: redirected to `EventPaymentPage` for Razorpay payment.
5. On success: receives confirmation notification.
6. Post-event: event moves to past events archive.

## 5. Admin Moderation

- **Approval Queue:** `AdminEventApprovalPage` lists pending events.
- **All Events:** `AdminAllEventsPage` provides a global view of all events across the platform.
- **Edit Capability:** Admins can edit any event via `CreateEvent` with admin role context.
