# Workleisure: API Reference Overview

The Workleisure backend exposes a comprehensive RESTful API. This document is a high-level directory of all route files to aid in navigation and integration.

## 1. Authentication & User Management
Core identity and session management routes.
- `auth.js`: Standard login, register, and token management.
- `firebaseAuth.js`: Dedicated routes for Firebase-based social authentication.
- `user.js`: Profile management, onboarding status, and preferences.
- `notificationPreferences.js`: Granular user control over alert types and quiet hours.

## 2. Workspaces & Entities
Management of physical locations, menus, and physical assets.
- `entity.js`: CRUD for coworking spaces/cafes, including audit-related state.
- `tables.js`: Management of specific desks, meeting rooms, and spatial availability.
- `menu.js` / `menuPublic.js`: Food and service menu management (Admin/Public).
- `masterdata.js`: Global configuration for amenities, categories, and space types.

## 3. Transactions & commerce
The billing and booking engine.
- `booking.js`: Core booking flow, extensions, and pessimistic locking logic.
- `payment.js`: Handshakes with Razorpay and payment order generation.
- `webhook.js`: Asynchronous listeners for Razorpay (Charged, Captured, Failed).
- `plan.js` / `subscription.js`: Management of recurring and one-time subscription packages.
- `walletRoutes.js`: Entity balance tracking and cashout (payout) requests.

## 4. Growth & Engagement
Social features and B2B workflows.
- `referral.js`: WP and Partner referral tracking and reward injection.
- `promoCodes.js`: Atomic application of discounts and usage limits.
- `organisation.js`: The B2B portal for corporate teams and employee subsidies.
- `creditpoint.js`: Credit point balance, earning, redemption, and expiry.
- `community.js`: Venue presence (check-in/out), professional connections, community posts, polls, and group chat.

## 5. Operations & Analytics
Administrative and support tools.
- `dashboard.js`: Aggregated metrics for Admin, Entity Manager, and WP portals.
- `admin.js`: "God Mode" routes for platform-wide moderation, user management, lead management, email campaigns, audit management, and global settings.
- `supportTicket.js`: Internal ticketing system for booking-related issues.
- `feedback.js`: Reviews and ratings for entities and services.
- `conversation.js`: Real-time chat management and message history.
- `foodOrder.js`: In-venue food ordering system with status tracking (PLACED → PREPARING → READY → DELIVERED).
- `visitor.js` / `todayTimer.js`: Operational tracking for physical presence and timers.

## 6. Internal Tools & Documentation
Self-service developer and product tools hosted directly by the backend.
- `docs.js`: Powers the central Documentation Hub (`/docs`). It scans the internal `/docs` markdown directory, dynamically categorizes them, and renders them via `marked`. It provides an in-browser raw text editor authenticated by Basic Auth that leverages child processes (`child_process.execSync`) to commit and push changes directly back to GitHub.
- `devTools.js`: Development-only tools gated by environment whitelist (non-production).
- `cron.js`: CRON job management and monitoring endpoints for platform admins.

## 7. Global API Characteristics
- **Base URL:** `https://api.workleisure.in/api`
- **Auth Pattern:** Bearer Token (`Authorization` header).
- **Format:** All requests and responses are strictly JSON.
- **Transactions:** Critical commerce routes use Mongoose transactions with pessimistic locking to ensure state consistency.
