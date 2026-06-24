# WorkLeisure Backend: Developer Concepts Guide

Welcome to the WorkLeisure (WL) Backend repository. This document is designed to help new and existing developers understand the "why" and "how" behind the code. It focuses on core architectural concepts, coding patterns, and technical decisions that make this system robust and scalable.

---

## 🏗️ 1. Core Architecture Overview

WL follows a **Hybrid Monolithic Architecture** designed for high throughput on resource-constrained environments (like `t3a.medium`).

### The Threading Model
Unlike standard Express apps, we use a **Main Thread + Background Worker** model using Node.js `worker_threads`.

*   **Main Thread (`server.js`)**: Handles all HTTP requests, Socket.io connections, and API routing.
*   **Worker Thread (`backgroundWorker.js`)**: Handles CPU-intensive tasks, all Cron jobs, and payment/subscription recovery logic. 

> [!NOTE]
> This separation ensures that a heavy background calculation never "blocks" the main API thread, keeping the user experience snappy even during heavy database archival or payment processing.

### The Request Lifecycle
1.  **Nginx**: Entry point for SSL termination and WebSocket protocol upgrades.
2.  **Express App (`app.js`)**: Configures security middlewares (Helmet, CORS, Rate Limit).
3.  **Middlewares**: Authenticates the request and validates permissions.
4.  **Controllers**: Maps requests to business logic (keeps controllers "thin").
5.  **Services**: The "Brain" of the app. Handles complex business rules (Pricing, Payments, Notifications).
6.  **Models**: Mongoose schemas defining data structure and database-level hooks.

---

## 🔒 2. Security & Identity

We use a multi-layered authentication system based on **JWT (JSON Web Tokens)**.

### Middlewares
*   [`auth.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/middlewares/auth.js): Mandatory authentication. Ensures a valid user exists.
*   [`optionalAuth.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/middlewares/optionalAuth.js): Attaches user data if a token is present but allows anonymous access (useful for public venue listings).
*   [`socketAuth.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/middlewares/socketAuth.js): Custom handshake authentication for real-time connections.

### Role-Based Access Control (RBAC)
We differentiate between:
-   **Professional**: Individual users.
-   **Entity Manager**: Venue owners/staff.
-   **Organisation**: Corporate accounts managing multiple employees.
-   **Admin**: Total system access.

---

## 💾 3. Database Strategy: Transactions & Real-time

### ACID Transactions
For critical operations like **Booking Creation**, we MUST use MongoDB transactions.
-   **File**: [`controllers/booking.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/controllers/booking.js)
-   **Concept**: We use `session.withTransaction()` to ensure that either the entire booking (payment record, table lock, notification) succeeds, or everything rolls back.

### Concurrency & WriteConflicts
In high-traffic scenarios (two people booking the same table simultaneously), MongoDB might throw a `WriteConflict` (Error 112).
-   **Pattern**: We implemented an exponential backoff retry mechanism specifically to catch Error 112 and retry the transaction automatically.

### Real-time with Change Streams
We don't just "emit" a socket event from the controller.
-   **File**: [`services/changeStreams.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/services/changeStreams.js)
-   **Why**: If we run multiple server instances, Instance A's socket won't reach Instance B's user.
-   **Solution**: We listen to MongoDB's **Change Streams**. When the DB changes, *every* server instance receives the trigger and emits to its local connected users. This is multi-instance safe without needing Redis.

---

## ⚙️ 4. Background Processing & Agenda.js

### `src/agenda/agendaManager.js`
All background tasks (Reminders, Expiry checks, Payment recovery) are managed by Agenda.js, utilizing a MongoDB-backed queue.
-   **Event-Driven Precision**: Instead of aggressive polling (sweeps every 5 minutes), hooks schedule jobs to run at exact timestamps (e.g., exactly at booking end, exactly 15 mins after checkout).
-   **Queueing & Concurrency**: Agenda automatically handles locks and concurrency natively. Heavy tasks don't block the database because they're processed sequentially via Agenda's robust job queue mechanisms.
-   **Communication**: When the Background Worker needs to notify a user via Socket, it sends a `postMessage` to the Main Thread, which handles the actual `socket.emit`.

---

## 🛠️ 5. Utility & Coding Standards

### Error Handling
-   **Async Wrapper**: [`asyncErrorHandler.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/utils/asyncErrorHandler.js). Always wrap controller functions to avoid `try-catch` boilerplate.
-   **Global Handler**: [`errorHandler.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/middlewares/errorHandler.js). Sanitizes error messages for production (hiding stack traces).

### Standard Responses
-   **Response Handler**: [`responseHandler.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/utils/responseHandler.js).
-   Always use `success(res, 200, 'Message', { data })` or `error(res, 400, 'Error')`.

### Caching
-   **NodeCache**: [`utils/cache.js`](file:///home/hepond/Projects/WL/workleisure_restaurant_BE/src/utils/cache.js).
-   Used for static lookups (Entity settings, Plans) to reduce DB load.

---

## 🚀 6. Infrastructure & CI/CD

### Docker Setup
We use `docker-compose` to manage three environments (Dev, Stage, Prod) on a single host.
-   **Resource Limits**: Every container is capped (e.g., 512MB RAM) to ensure the system doesn't starve.
-   **Nginx**: Acts as the traffic controller, routing `admin.workleisure.in` and `api.workleisure.in` to the correct internal ports.
