# Workleisure: Real-time Chat & Messaging Workflow (Part 10)

Workleisure features an integrated, real-time messaging system allowing continuous communication between users (e.g., Professionals and Entity Managers) or teams (Group chats).

The architecture is a hybrid of REST endpoints for conversation management and Socket.IO for real-time bidirectional message delivery.

## 1. Conversation Initialization (REST API)
Before messaging, a `Conversation` document must be created.
* **Initiation (`POST /api/conversations`):** Creates a new thread. It requires an array of `participantIds` and specifies if it is an `individual` (1-on-1) or `group` chat.
* **Group Management:** For group chats, the initiator is set as the `admin`. The admin can `addParticipants`, `removeParticipants`, and `renameConversation` via REST calls.
* **Retrieval (`GET /api/conversations`):** Computes unread counts and returns all active threads the user belongs to.

## 2. Real-Time Messaging Lifecycle (Socket.IO)
Once a conversation exists, the client connects to the specific Socket.IO namespace/server.

### 2.1 Joining the Room
* **Action (`joinConversation`):** The client emits a join event with their `conversationId`.
* **Backend:** Validates the user is a participant and links their socket connection to the specific `Socket.IO` room associated with that conversation ID.
* **History (`getConversationHistory`):** The client can request retro-active message history (paginated up to 50 items) representing the `Message` collection documents.

### 2.2 Transmitting Data
* **Sending (`sendMessage`):** The sender emits the content payload.
* **Persistence:** The backend automatically creates a `Message` document in MongoDB tied to the sender and the conversation. It updates the `lastMessage` property in the parent `Conversation` doc.
* **Broadcast (`receiveMessage`):** The Socket.io server traverses the `participants` array and emits the populated message directly `io.to(participant._id).emit('receiveMessage')`.

### 2.3 UX Enhancements
* **Typing Indicators (`handleTyping`):** Broadccasts active keystroke events `isTyping` to the rest of the room.
* **Read Receipts (`markMessagesAsRead`):** The client triggers an update query to Mongoose, pulling `$addToSet` on the `readBy` array for any message not authored by them, clearing the unread bubble in the frontend.
