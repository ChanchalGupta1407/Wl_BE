# Workleisure: Notification Workflow Documentation (Part 11)

Workleisure utilizes a comprehensive, tiered notification system designed to keep Workplace Professionals (WPs), Entity Managers (EMs), and Admins informed of state changes in real-time.

## 1. Core Architecture
The system integrates two main notification mediums:
* **In-App Notifications:** Handled by MongoDB (`Notification` model) and displayed dynamically within the frontend UI dashboards.
* **Push Notifications (FCM):** Delivered to mobile devices and browsers via Firebase Cloud Messaging.

### Utility Methods (`/src/helper/notificationHelper.js`)
All major controllers utilize an asynchronous helper `createAndQueueNotification(userId, type, templateName, templateData, fcmTitle, fcmBody, extraData)`.
This helper accomplishes two things concurrently without blocking the main database transaction:
1. Generates the `Notification` document.
2. Formats the FCM payload and dispatches it over the network.

## 2. Notification Preferences (`GET / PUT /api/user/notification-preferences`)
Users have granular control over what interrupts their workday.
* **Quiet Hours:** Users can configure a `quietHours` array specifying times when they do not wish to receive non-critical push notifications.
* **Type Toggles:** Users can toggle Booleans in `notificationTypes` (e.g., `bookings`, `food_orders`, `marketing`, `system_alerts`).

## 3. Endpoints & Management
* **Retrieval (`GET /api/user/notifications`):** Users fetch a paginated list of their recent alerts, optionally filtering by `readStatus`.
* **Mark Read (`PUT /api/notifications/:id/open`):** Updates the boolean flag `opened: true` to clear the unread counter on the UI.
* **Clear All (`DELETE /api/notifications/clear`):** Allows users to aggressively clear their notification tray (`Notification.deleteMany`).

## 4. Admin Dispatch (`POST /api/admin/notifications/...`)
Admins possess powerful endpoints to manually inject notifications into the system for communication purposes.
* `send-to-user`: Targets a specific User by ID for a manual push message.
* `send-to-all-professionals`: Broadcasts a marketing or system alert to the entire `professional` user base simultaneously (requires FCM tokens).
