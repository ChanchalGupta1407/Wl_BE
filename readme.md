## Execute Build Script

##### Update the version field

- chmod +x build.sh
- ./build.sh

## Run it locally

- clone the repo

```bash
git clone https://github.com/SolutionsDeotech/workleisure_restaurant_BE.git
```

- create a .env file and add necessary variables

```bash
touch .env
```

- Install dependencies

```bash
npm install
```

- Run the project locally

```bash
npm run dev
```

## Contribute

- Clone the Repo

```bash
git clone https://github.com/SolutionsDeotech/workleisure_restaurant_BE.git
```

- Ckeck status

```bash
git status
```

- Confirm Current branch

```bash
git branch
```

- Switch to your Feature branch

```bash
git checkout dev
```

or

- Create a new branch and switch simuntaniously

```bash
git checkout -b JIRA-Ticket_No-newBranch
```

- Do you Changes / Contribution

- Add your changes

```bash
git add .
```

- Commit your changes with proper commit message

```bash
git commit -m "JIRA-Ticket_No-This commit"
```

- Push Your changes

```bash
git push
```

- Raise a PR

## Chat and Notification System Overview

This section provides a detailed overview of the real-time chat and notification systems implemented in the backend, designed for junior developers to quickly grasp the architecture and functionality.

### 1. Real-time Chat System (Powered by Socket.IO)

The chat system facilitates instant, bidirectional communication between users, crucial for features like customer support, internal team communication, or direct messaging.

**Key Components and Flow:**

*   **Models (`src/models/conversation.js`, `src/models/message.js`):**
    *   `Conversation`: Represents a chat room, storing participants, chat type (individual/group), and a reference to the `lastMessage`.
    *   `Message`: Stores the content of each message, linking it to a `Conversation`, `sender`, and a list of `readBy` users.
    *   **Persistence:** All chat data is stored in MongoDB.

*   **Socket.IO Server Setup (`server.js`):**
    *   The main `server.js` file initializes the Socket.IO server, integrating it with the existing Express HTTP server.
    *   **CORS Configuration:** Socket.IO adheres to the same CORS whitelist as the HTTP API for secure cross-origin communication.
    *   **Global Instance:** The Socket.IO instance (`io`) is made globally accessible via `src/utils/socketService.js`, allowing any part of the application to emit events.

*   **Socket Authentication (`src/middlewares/socketAuth.js`):**
    *   All incoming Socket.IO connections are authenticated using a JSON Web Token (JWT) provided in the handshake.
    *   Upon successful authentication, the user's details (e.g., `user_id`, `role`) are attached to the `socket` object, making them accessible in subsequent Socket.IO event handlers.

*   **User-Specific Rooms:**
    *   Immediately after authentication, each connected user's socket joins a unique Socket.IO room named after their `user_id`. This enables the server to send direct, personalized messages or notifications to specific users.

*   **Conversation Management (RESTful API - `src/controllers/conversationController.js`):**
    *   This controller exposes standard REST API endpoints for managing conversations. This includes creating new conversations, retrieving a user's list of conversations, fetching details of a specific conversation, adding/removing participants (for group chats), renaming conversations, and allowing users to leave group chats.
    *   These operations primarily interact with the `Conversation` and `Message` models in MongoDB.

*   **Real-time Message Handling (Socket.IO Events - `src/controllers/messageController.js`):**
    *   This controller is dedicated to handling real-time Socket.IO events related to messaging.
    *   **`sendMessage`:** When a user sends a message, this event is triggered. The message is validated, saved to the `Message` collection, the `lastMessage` in the `Conversation` is updated, and then the message is broadcast in real-time to all participants of that conversation using their respective Socket.IO rooms.
    *   **`joinConversation`:** Allows a user's socket to join a specific conversation's Socket.IO room, enabling them to receive messages for that conversation.
    *   **`getConversationHistory`:** Fetches a limited history of messages for a given conversation.
    *   **`getUserConversations`:** Retrieves and emits a user's conversations, including unread message counts.
    *   **`handleTyping`:** Broadcasts typing indicators to other participants in a conversation.
    *   **`markMessagesAsRead`:** Updates the `Message` documents in the database to mark them as read by the user.

*   **Queuing for Chat:** The core chat message flow does *not* use an explicit message queuing system (like RabbitMQ or Kafka). Messages are processed and delivered in real-time directly through Socket.IO.

### 2. Notification System (Direct Multi-channel Dispatch)

The notification system is designed to inform users about important events (e.g., booking confirmations, status updates, promotional offers) through various channels. While a queuing system (BullMQ) was initially considered, notifications are currently dispatched directly.

**Key Components and Flow:**

*   **Model (`src/models/notification.js`):**
    *   Stores a record of every notification sent, including recipient, type, message content, and delivery status for each channel (FCM, Email, Socket.IO).

*   **Notification Helper (`src/helper/notificationHelper.js`):**
    *   Contains utility functions to trigger specific types of notifications (e.g., `createBookingNotification`, `notifyBookingStatusChange`).
    *   **Firebase Cloud Messaging (FCM):** Integrates with Firebase Admin SDK to send push notifications to mobile devices. It includes a robust retry mechanism with exponential backoff and handles invalid FCM tokens by marking them as `null` in the user's profile).

*   **Notification Service (`src/services/notificationService.js`):**
    *   The `createAndQueueNotification` function (despite its name, it *does not* queue) is the primary entry point for creating notifications.
    *   It renders notification messages using templates and then persists the notification details to the `Notification` model in MongoDB.
    *   It then delegates the actual sending process to `sendNotificationDirectly`.

*   **Notification Dispatcher (`src/utils/queue.js` - `sendNotificationDirectly` function):**
    *   This function acts as the central dispatcher for all notifications.
    *   **User Preferences:** It dynamically checks the recipient's `notificationPreferences` (stored in the `User` model) to determine which channels (Push, Email, SMS) the user wishes to receive notifications on.
    *   **Quiet Hours:** It respects user-configured "quiet hours," skipping immediate delivery if the user is within their specified quiet period.
    *   **Multi-channel Delivery:** It attempts to send the notification through all enabled and configured channels:
        *   **FCM (Push Notification):** Utilizes the `sendFCMNotification` from `notificationHelper.js`.
        *   **Email:** Uses the `sendEmail` function from `src/helper/emailService.js`.
        *   **Socket.IO (In-app Notification):** Emits a Socket.IO event (`emitNotification` from `src/utils/socketService.js`) to the user's specific room, providing real-time in-app notifications for active users.
    *   **Delivery Status:** For each channel, it updates the `deliveryStatus` field in the corresponding `Notification` document (e.g., `SENT`, `FAILED`, `SKIPPED`), providing an audit trail of notification delivery attempts.

*   **Queuing for Notifications:** A BullMQ-based queuing system was previously implemented for asynchronous notification processing but has been commented out. Notifications are now dispatched directly, which is suitable for lower-volume scenarios but might be re-evaluated for scalability in the future.

## Credit Points and Redemption System

This section details the credit points system, including how points are earned, redeemed, and recent enhancements.

*   **Earning Credit Points:** Users (working professionals) earn 1 credit point for every unit of money spent on new bookings. This calculation specifically excludes any portion of the payment made using existing credit points.
*   **Redeeming Credit Points:**
    *   **For Bookings:** Users can apply their accumulated credit points to reduce the cost of new bookings. The system prioritizes the redemption of the oldest available points first (FIFO).
    *   **Expiry Date:** Credit points now have an `expiryDate`, defaulting to one year from their creation. The redemption logic has been updated to ensure that only non-expired points can be used.
    *   **Future Features:**
        *   **Food/Beverage Redemption:** Future functionality will allow users to redeem points for food and beverages.
        *   **Entity Credit Balance & Cash-Out:** When points are redeemed for food/beverages, the equivalent value will be transferred to an entity's credit balance, which entities will eventually be able to cash out.

## Database Indexing

Comprehensive database indexing has been applied across various Mongoose models to significantly improve query performance and overall application scalability. This optimization ensures faster data retrieval for frequently accessed fields and common query patterns.