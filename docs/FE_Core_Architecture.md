# Workleisure: Frontend Core Architecture

The Workleisure frontend is a modern React application built with Vite, utilizing a centralized state management pattern and an atomic feature-based directory structure.

## 1. Global State Management (Redux Toolkit)
Central state is managed via Redux Toolkit (`src/store/index.js`), providing a predictable state container for auth, notifications, and modular features.

### 1.1 State Persistence
To ensure a seamless user experience across sessions, key parts of the state are persisted to `localStorage` using `redux-persist`:
* **Slices Persisted:** `auth`, `currentUserData`, `workspaceFilter`, `employeeForm`, `foodOrder`.
* **Gatekeeping:** The `<PersistGate />` in `main.jsx` ensures the app doesn't render until the persisted state is rehydrated.

### 1.2 RTK Query & Data Fetching
Instead of manual `useEffect` fetches, the app uses **RTK Query** (`src/store/services/api.js`) for server state.
* **Base Concept:** Defines a central `api` slice with a custom `baseQueryWithAuth` helper that automatically injects the Bearer Token from the `auth` slice into every request.
* **Modularity via Code-Splitting:** The application avoids a monolithic API file. Instead, it uses `api.injectEndpoints` to define feature-specific endpoints in dedicated files (e.g., `authApi.js`, `bookingApi.js`, `adminApi.js`), keeping the codebase scalable.
* **Initialization & Auth Flow:**
  1. `<PersistGate />` rehydrates the persisted Redux tokens from storage on load.
  2. Queries execute using `baseQueryWithAuth`. If unauthorized, it can trigger global logouts.
  3. Features implement mutations like `login` or `logout`. The `logout` handlers explicitly purge local storage, persisted state, and call `api.util.resetApiState()` to clear all cached query data for security.
* **Cache Management:** Uses `providesTags` and `invalidatesTags` (e.g., `Entities`, `Conversations`, `Notifications`) to trigger automatic re-fetching when data mutations occur across different components.
* **Pagination & Infinite Scroll:** Specifically implemented in `getConversationMessages` with a custom `merge` function to handle chat history loading.

## 2. Real-Time Infrastructure (Socket.IO)
The app initializes a global Socket.IO connection in `App.jsx` via `socketService.js`.
* **Events Handled:** `receiveMessage`, `userConversations`, `conversationHistory`, `notification`.
* **Dispatching:** Real-time socket events are dispatched directly to Redux slices (`chatSlice`, `notificationSlice`) to keep the UI in sync without manual polling.
* **Community Events:** Presence updates (`emitPresenceUpdate`) and connection events (`emitConnectionEvent`) are also dispatched via Socket.IO for real-time networking features.

## 3. Global Providers
The root of the app (`main.jsx`) is wrapped in several critical providers:
* `ErrorBoundary`: Catches React lifecycle crashes and redirects to an `ErrorPage`.
* `HelmetProvider`: Manages SEO and dynamic document titles.
* `ToastContainer`: Provides standardized global feedback notifications.

## 4. Global Overlays
Components rendered at the app root level, visible across all portals:
* **`ChatWidget`**: Real-time messaging (visible to `organisation`, `employee`, `professional` roles). Integrates with Socket.IO for live message delivery.
* **`GlobalFeedbackModal`**: Entity rating and review submission (visible to all authenticated users).
* **`FoodOrderModal`**: In-venue food ordering from entity menus (visible to `professional` role only during active bookings).
* **`ShadowWrapper`**: Dev-tools overlay for debug mode.

## 5. Performance Optimizations
* **Lazy Loading:** All pages are lazy-loaded via `React.lazy()` with `Suspense` fallback.
* **Compression:** Gzip and Brotli compression for all static assets (98 files each).
* **Vendor Chunking:** Optimized chunk splitting (React: 102KB, Charts: 145KB, UI: 15KB, Utils: 62KB brotli).
* **Deferred Scripts:** Razorpay and reCAPTCHA scripts loaded with `defer` to avoid render-blocking.
* **Build Tooling:** esbuild minification via Vite for fast production builds.
