# WP & Entity Focused Workflow Chart

This chart trims out Admin interventions (audits, cron jobs, etc.) to specifically highlight the interaction between the Workplace Professional (User) and the Entity Manager/Platform context.

```mermaid
sequenceDiagram
    actor WP as Workplace Professional
    participant FE as Frontend UI
    participant Auth as Auth & User Service
    participant BookingDB as Booking Service
    participant EntityDB as Entity & Menu Service
    participant Payment as Payment Gateway (Razorpay)
    actor EM as Entity Manager

    %% Onboarding & Discovery
    rect rgb(240, 248, 255)
    Note over WP, EntityDB: Discovery & Wishlisting
    WP->>FE: Open App (Shares Location)
    FE->>EntityDB: Fetch Recommendations (Lat/Lng)
    EntityDB-->>FE: Returns Entities (sorted by distance)
    WP->>EntityDB: Toggle Wishlist (Save for later)
    end

    %% Booking Logic
    rect rgb(230, 255, 230)
    Note over WP, BookingDB: Core Booking Implementation
    WP->>EntityDB: Selects Entity & Date
    FE->>BookingDB: Fetch Available Time Slots
    BookingDB-->>FE: Provide Table/Seat Constraints
    WP->>BookingDB: Request Booking Checkout
    end

    %% Payments
    rect rgb(255, 250, 205)
    Note over WP, Payment: Payment Verification
    BookingDB->>Payment: Generate Order
    Payment-->>WP: Display Checkout Module
    WP->>Payment: Fulfill transaction
    Payment-->>BookingDB: Webhook (`payment.captured`)
    BookingDB->>BookingDB: Confirm Booking, deduct credits
    BookingDB-->>EM: Notification: New Booking Arrived
    end

    %% During Visit
    rect rgb(255, 240, 245)
    Note over WP, EM: Live Engagement (Food & Chat)
    WP->>BookingDB: Check-in at Entity
    WP->>EntityDB: Place Food Order (Applies Credit Points)
    EntityDB-->>EM: Notification: New F&B Order
    WP->>FE: Open Chat with Manager
    FE->>Auth: Socket.io `sendMessage`
    Auth-->>EM: Socket.io `receiveMessage`
    end

    %% Post Visit
    rect rgb(250, 240, 230)
    Note over WP, BookingDB: Review & Exit
    WP->>BookingDB: Check-out
    WP->>EntityDB: Leave Feedback / Rating
    EntityDB-->>WP: Awards cashout points for successful visit
    end
```
