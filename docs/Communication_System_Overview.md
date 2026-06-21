# 📡 WorkLeisure Communication & Real-Time System

This document provides a deep dive into the architecture, implementation, and integration of the communication and real-time update systems within the WorkLeisure backend.

---

## 🏗️ Architecture Overview

The system is designed to be **decoupled**, **event-driven**, and **horizontally scalable**. It leverages AWS infrastructure for asynchronous tasks and MongoDB/Socket.IO for real-time state synchronization.

```mermaid
graph TD
    subgraph "API Layer (Main Thread)"
        A[Express Controllers] -->|1. Trigger| B[Notification Service]
        CS[Change Streams] -->|Watch DB| SIO[Socket.io Server]
    end

    subgraph "Infrastructure Layer"
        B -->|2. Publish| SNS[AWS SNS Topic]
        SNS -->|3. Fan-out| SQS[AWS SQS Queue]
    end

    subgraph "Worker Layer (Worker Thread)"
        SQS -->|4. Long Poll| NW[Notification Worker]
        NW -->|5. Dispatch| D[Direct Notification Logic]
    end

    subgraph "Delivery Channels"
        D -->|Push| FCM[Firebase Cloud Messaging]
        D -->|Email| SES[AWS SES]
        D -->|Chat/Toasts| SIO
        D -->|Messaging| WA[WhatsApp API]
    end

    FCM -->|Mobile| App[Flutter App]
    SIO -->|Real-time| Web[React Frontend]
    SES -->|Transactional| Inbox[User Email]
```

---

## 1. 🌩️ AWS SNS / SQS / SES (Asynchronous Pipeline)

We use a "Fan-out" pattern to ensure that the API doesn't hang while waiting for emails or push notifications to be sent.

### 📝 Logic Flow
1.  **SNS (Simple Notification Service):** Acts as the entry point. The API publishes a message describing "what happened" (e.g., `BOOKING_CREATED`).
2.  **SQS (Simple Queue Service):** SNS automatically pushes messages to SQS. This queue acts as a buffer, ensuring no notifications are lost if the worker is busy or down.
3.  **SES (Simple Email Service):** The worker uses SES to deliver branded transactional emails.

### 🛠️ Key Implementation
- **Publisher:** `src/services/notificationService.js`
- **Consumer:** `src/workers/notificationWorker.js` (Runs in a separate thread via `backgroundWorker.js`)

---

## 2. 📲 Push Notifications (FCM)

WorkLeisure uses **Firebase Cloud Messaging** for both Android/iOS apps and web browsers.

### 🔗 Deep Linking Integration
We pass a `url` parameter in the FCM data payload. The Flutter wrapper (`PushNotificationService.dart`) intercepts this and navigates the WebView to the specific page.

**Interactive Example (FCM Payload):**
```json
{
  "notification": {
    "title": "Booking Confirmed!",
    "body": "Your seat at Workspace X is ready."
  },
  "data": {
    "url": "/booking/my-bookings",
    "click_action": "FLUTTER_NOTIFICATION_CLICK",
    "notificationId": "65f..."
  }
}
```

### ⚡ Smart Handover Logic
Located in `src/utils/queue.js`, the system detects if a user is currently "active" (using `updatedAt` proxy).
- **If Active:** Sends a **Silent Push** (data-only). The foreground socket connection handles the display to avoid double-notifying the user.
- **If Inactive:** Sends a **Visible Push** with a notification block.

---

## 3. 🔄 MongoDB Change Streams (Real-time DB Sync)

Unlike standard Socket.io emitters which only fire on the local server instance, **Change Streams** watch the database directly.

### 💡 Why we use it:
- **Scalability:** If we have 3 server instances, Instance A can update the DB, and Instance B/C will detect it via Change Stream and notify their connected clients.
- **Robustness:** It works even for updates made via CRON jobs or manual DB patches.

### 🔍 Monitored Collections:
- `Bookings`: Updates UI when a status changes (e.g., Admin approves a booking).
- `ActiveSubscriptions`: Syncs payment/plan status immediately.

**Implementation:** `src/services/changeStreams.js`

---

## 4. 🔌 Socket.IO (Bidirectional Communication)

Used for instant UI feedback, chat messaging, and in-app "Toast" notifications.

### 🏠 Room Logic
Every user and entity has dedicated rooms for targeted broadcasting:
- `user:<userId>`: For personal notifications.
- `entity:<entityId>`: For venue-specific updates (e.g., new food order for owner).
- `conversation:<convId>`: For real-time chat.

### 🛠️ Key Events
| Event Name | Direction | Purpose |
| :--- | :--- | :--- |
| `notification` | Server -> Client | Shows a real-time toast/popup in the UI. |
| `receiveMessage` | Server -> Client | Delivers a chat message instantly. |
| `booking_update` | Server -> Client | Refreshes the booking list/dashboard without reload. |
| `typing` | Bidirectional | Shows "X is typing..." in chat. |

---

## 5. 🏗️ Background Worker Threads

The backend uses the Node.js `worker_threads` module to prevent heavy tasks from blocking the main Event Loop.

### 🧩 Thread Responsibilities:
- **Main Thread:** Handles HTTP requests, Socket.IO connections, and DB queries.
- **Background Thread (`backgroundWorker.js`):**
    - Runs the SQS Polling Loop.
    - Manages the Centralized Agenda.js Job System (backed by MongoDB) for precision scheduling and periodic maintenance.
    - Intercepts Socket notifications and asks the Main Thread to emit them via `parentPort.postMessage`.

---

## 🚀 How to Add a New Notification

1.  **Define Type:** Add to `src/config/notificationTypes.js`.
2.  **Add Helper:** In `src/helper/notificationHelper.js`, create a function that calls `createAndQueueNotification`.
3.  **Include URL:** Ensure you pass a `url` in the `fcmData` for deep linking.
4.  **Frontend:** If needed, add a listener in `ChatWidget.jsx` for custom socket handling.

### Example Code:
```javascript
// In notificationHelper.js
async function notifyNewEvent(userId, eventId) {
  return await createAndQueueNotification(
    userId,
    'GENERAL',
    'new_event_template',
    { eventName: 'Music Night' },
    'New Event Alert! 🎸',
    'A new event is happening near you.',
    { url: `/events/${eventId}` } // Deep link!
  );
}
```

---

## 🛠️ Testing & Debugging

- **Local Mode:** Set `USE_DIRECT_NOTIFICATIONS=true` in `.env` to bypass SNS/SQS and process notifications instantly in the main thread (useful for dev).
- **Logs:** Check `combined.log` or console output for `[THREAD: BACKGROUND]` or `[FCM]` tags.
- **Socket Check:** Use the Dev Tools in the frontend to monitor Socket.io traffic under the "Network" tab (WS filter).
