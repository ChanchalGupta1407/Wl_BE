# Workleisure Workflow Chart

```mermaid
sequenceDiagram
    autonumber
    actor EM as Entity Manager
    actor Admin as Platform Admin
    actor WP as WP (Professional)
    
    box rgb(240, 248, 255) Workleisure Backend
    participant Auth as Auth Controller
    participant EntityDB as Entity Model
    participant Audit as Audit Controller
    participant BookingDB as Booking Model
    end

    %%  Onboarding
    rect rgb(230, 240, 230)
    Note over EM, Audit:  Entity Onboarding & Audit
    EM->>Auth: Register (Role: entity_manager, Entity Details)
    Auth->>EntityDB: Create Entity (Status: Pending)
    Auth-->>EM: Registration Success (Email Verification)
    EM->>Auth: Verifies Email & Logs In
    EM->>EntityDB: Completes Profile (Tables, Amenities, Space Types, GST)
    EM->>Payment: Pays Onboarding Fee
    Auth-->>Admin: Notification: New Entity Awaiting Approval
    
    Admin->>Audit: Fetch Pending Audits (/audits/pending)
    Audit-->>Admin: List of Pending Verification Items
    
    alt Approval
        Admin->>Audit: Approve Amenity/GST/SpaceType
        Audit->>EntityDB: Update item status to 'Approved'
    else Rejection
        Admin->>Audit: Reject Item (requires Rejection Reason)
        Audit->>EntityDB: Update item status to 'Rejected', save reason
        EntityDB-->>EM: Notification / UI reflects Rejection Reason
        EM->>EntityDB: Correct & Resubmit Item
    end
    
    Admin->>EntityDB: Finalize Entity Approval (audit_status: Approved)
    end
    
    %%  Booking Flow
    rect rgb(253, 245, 230)
    Note over WP, BookingDB:  WP Booking Flow 
    WP->>FE: Explore Workspaces
    FE->>Auth: Prompt Signin/Signup for Booking
    WP->>Auth: Login/Register (Email verification or Profile completion)
    WP->>EntityDB: Browse Approved Entities (via My Bookings)
    WP->>BookingDB: Initiate Booking (Two-stage checkout)
    
    note right of BookingDB: Validations
    BookingDB->>BookingDB: Check 15m advance rule
    BookingDB->>BookingDB: Check Entity Policies
    BookingDB->>BookingDB: Time & Availability Validation
    
    note right of BookingDB: Pricing & Subscription
    BookingDB->>BookingDB: calculateFinalBookingPrice (pricingService)
    
    note right of BookingDB: Concurrency Check (Mongoose Transaction)
    BookingDB->>EntityDB: Pessimistic Write-Lock on requested Table(s)
    BookingDB->>BookingDB: Check for overlapping Confirmed/Active bookings
    
    Processing-->>BookingDB: If conflict, abort transaction
    
    BookingDB->>BookingDB: Save Booking (Status: CONFIRMED)
    BookingDB-->>EM: Real-time Socket Event (created)
    BookingDB-->>EM: Push/Email Notification (New Booking)
    BookingDB-->>WP: Push/Email Notification (Booking Confirmed)
    end
    
    %%  Dashboard & Lifecycle
    rect rgb(240, 240, 255)
    Note over EM, Admin:  Dashboard Data Access
    WP->>BookingDB: Fetch dashboard data (Upcoming, Credits, Spent)
    
    EM->>BookingDB: Fetch dashboard data 
    BookingDB-->>EM: Heatmaps, Retention, 30-day Sales, Monthly Revenue
    
    Admin->>BookingDB: Fetch admin dashboard
    BookingDB-->>Admin: Global GMV, Churn Rate, Total Revenue, Top Workspaces
    end
    
    %%  Feedback & Support
    rect rgb(230, 240, 255)
    Note over WP, Admin:  Feedback & Support
    WP->>BookingDB: Booking Completes
    
    WP->>EntityDB: Submit Feedback (Ratings & Text, requires Booking=COMPLETED)
    EntityDB->>EntityDB: Recalculate Entity Average Ratings
    
    EM->>EntityDB: Reply to Feedback
    
    alt Issue Arises
        WP|EM->>Admin: Create Support Ticket (Optional Booking Link)
        Admin->>Admin: Review Ticket Queue
        Admin->>Admin: Update Status (IN_PROGRESS -> RESOLVED)
        Admin-->>WP|EM: Provide Admin Response
    end
    end
    
    %%  Food Ordering
    rect rgb(255, 240, 245)
    Note over WP, EM:  Food & Beverage Ordering
    EM->>EntityDB: Create/Upload Menu (AI Extractor)
    WP->>BookingDB: Must have CONFIRMED Booking
    WP->>EntityDB: Place Food Order (Applies CreditPoints)
    EntityDB-->>EM: Notification: New Order (PLACED)
    EM->>EntityDB: Update Status (PREPARING -> READY -> DELIVERED)
    end
    
    %%  Subscriptions & Crons
    rect rgb(245, 255, 250)
    Note over WP, Admin:  Subscriptions & Recovery
    Admin->>EntityDB: Create Subscription Plan (via Razorpay)
    WP|EM->>Auth: Buy Plan (Submits Payment)
    Auth->>BookingDB: Verify Payment, Mint CreditPoints, Set Active
    BookingDB->>BookingDB: Hourly Cron: Mark expired subs
    BookingDB->>BookingDB: 10m Cron: Recover stuck Razorpay payments
    end
    
    %%  Wallet & Cashouts
    rect rgb(255, 250, 240)
    Note over EM, Admin:  Wallet & Cashout execution
    WP->>EntityDB: Books Workspace / Orders Food / Scans QR
    EntityDB->>EntityDB: Atomic $inc Entity walletBalance
    EM->>EntityDB: Request Cashout (Creates Pending WalletTransaction)
    Admin->>EntityDB: Approve Cashout
    EntityDB->>Admin: Proceed with Payout via RazorpayX IMPS
    Admin->>EntityDB: Deduct Balance & Mark Completed
    end
    
    %%  Referral System
    rect rgb(240, 255, 255)
    Note over WP, EM:  Referrals
    WP->>Auth: Referral Partner gets Unique Code
    EM->>Auth: Entity Registers using Code
    Auth->>EntityDB: Create 'Pending' Referral Record
    Admin->>EntityDB: Audit Entity -> Mark Referral 'Approved' (Assigns earnings)
    WP->>EntityDB: Partner Requests Payout -> Admin processes off-platform
    end

    %%  Organisation (B2B)
    rect rgb(255, 250, 250)
    Note over WP, Admin:  Organisation Management
    WP->>EntityDB: Create Organisation
    Admin->>EntityDB: Verify Organisation
    WP->>Auth: Send Email Invitation to Employee
    Auth-->>WP: Employee Accepts Invitation & Joins
    WP->>BookingDB: Clock-in/Clock-out at Workspace
    end

    %%  Promo Codes
    rect rgb(248, 248, 255)
    Note over WP, BookingDB:  Promo Code Validation
    Admin|EM->>EntityDB: Generate Promo Code
    WP->>BookingDB: Validate Code (Hits Redis Cache)
    BookingDB-->>WP: Check expiration, uses, subscription stacking rules
    WP->>BookingDB: Apply Code at point of Checkout
    end

    %%  Real-time Chat
    rect rgb(230, 230, 250)
    Note over WP, EM:  Socket.IO Chat
    WP->>Auth: Initialize REST Conversation
    WP->>Socket.IO: Connect to Socket Namespace
    WP->>Socket.IO: emit('sendMessage', payload)
    Socket.IO-->>EM: emit('receiveMessage', payload)
    end

    %%  Payments & Webhooks
    rect rgb(245, 245, 220)
    Note over WP, Razorpay:  Razorpay Architecture
    WP->>EntityDB: Request Checkout
    EntityDB->>Razorpay: Generate Order ID
    Razorpay-->>WP: Present Payment Gateway
    WP->>Razorpay: Make Payment
    Razorpay-->>EntityDB: Webhook (`payment.captured` / `subscription.charged`)
    EntityDB->>BookingDB: Securely finalizes transaction details
    end
```
