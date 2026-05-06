# 🏗️ Workleisure Architecture Diagrams

This document provides visual representations of the Workleisure system architecture using **Mermaid.js**. These diagrams are designed to be "living documentation" that can be easily updated and rendered directly within the [Documentation Hub](/docs).

---

## 1. 🌐 High-Level System Overview
This diagram illustrates the core components of the MERN stack and their integration with AWS and third-party services.

```mermaid
graph TD
    %% Users
    User((User / Professional))
    Admin((Platform Admin))
    EM((Entity Manager))

    %% Frontend
    subgraph "Frontend Layer"
        CF[AWS CloudFront CDN]
        S3_FE[S3: React SPA Bundle]
        CF --- S3_FE
    end

    %% Backend
    subgraph "Application Layer (AWS ECS/Fargate)"
        API[Express API: Node.js]
        Worker[Notification Worker]
    end

    %% Storage & DB
    subgraph "Data Layer"
        Mongo[(MongoDB Atlas)]
        S3_Media[S3: Media Storage]
    end

    %% External Services
    subgraph "Third-Party Integrations"
        Firebase[Firebase Auth/FCM]
        Razorpay[Razorpay Payments]
        SNS[AWS SNS]
        SQS[AWS SQS]
    end

    %% Connections
    User & Admin & EM --> CF
    User & Admin & EM --> API
    
    API <--> Mongo
    API --> S3_Media
    API <--> Firebase
    API <--> Razorpay
    
    %% Async Pipeline
    API --> SNS
    SNS --> SQS
    SQS --> Worker
    Worker --> Firebase
    Worker --> SNS
```

---

## 2. 📬 Async Notification Pipeline
Workleisure uses a decoupled SNS/SQS architecture to handle high-volume notifications without impacting API latency.

```mermaid
sequenceDiagram
    autonumber
    participant App as Backend API
    participant SNS as AWS SNS Topic
    participant SQS as AWS SQS Queue
    participant Worker as Notification Worker
    participant FCM as Firebase/SMS/In-App

    App->>SNS: Publish Event (e.g. BOOKING_CREATED)
    Note right of App: notificationService.js
    
    SNS->>SQS: Fan-out to Env-Specific Queue
    Note over SNS,SQS: workleisure-stage vs workleisure
    
    loop Every 5 seconds
        Worker->>SQS: Long Poll (ReceiveMessage)
        SQS-->>Worker: Message Payload
    end

    Worker->>Worker: Validate Environment (NODE_ENV)
    
    alt Success
        Worker->>FCM: Dispatch Notification
        Worker->>SQS: Delete Message (Ack)
    else Failure
        Worker->>Worker: Retry Policy (SQS Visibility Timeout)
    end
```

---

## 3. 💳 Booking & Payment Lifecycle
This flow highlights the use of **Mongoose Transactions** and **Pessimistic Locking** to ensure data integrity during simultaneous booking attempts.

```mermaid
sequenceDiagram
    autonumber
    participant User
    participant API
    participant DB as MongoDB (Transaction)
    participant RP as Razorpay

    User->>API: POST /api/bookings
    
    API->>DB: 1. Start Transaction
    API->>DB: 2. Write-Lock Table Doc ($set: updatedAt)
    Note right of DB: Prevents double-booking
    
    API->>DB: 3. Verify Availability
    API->>DB: 4. Create PENDING Booking
    API->>DB: 5. Commit Transaction
    
    API->>RP: 6. Create Razorpay Order
    RP-->>API: order_id
    
    API-->>User: order_id + razorpay_key
    
    User->>RP: 7. Complete Payment UI
    
    RP->>API: 8. Webhook (payment.captured)
    
    API->>DB: 9. Start Transaction
    API->>DB: 10. Update Booking to CONFIRMED
    API->>DB: 11. Credit Entity Wallet
    API->>DB: 12. Commit Transaction
    
    API-->>User: Push Notification (Success)
```

---

## 4. 🔐 Authentication Flow
Workleisure uses a hybrid Firebase + Custom JWT architecture.

```mermaid
graph LR
    User((User)) --> FB[Firebase Client SDK]
    FB --> Auth[Firebase Auth Service]
    Auth -- ID Token --> User
    User -- ID Token --> BE[Backend API]
    BE --> FBA[Firebase Admin SDK]
    FBA -- Validated --> BE
    BE -- Custom JWT + Refresh --> User
    
    subgraph "Request Auth"
        User -- Bearer JWT --> BE_Protected[Protected Route]
    end
```

---

## 📂 Related Documentation
- [AWS Services Architecture](./AWS_Services_Architecture.md)
- [System Architecture (Detailed)](./chatprd/ChatPRD_System_Architecture.md)
- [Infrastructure & Deployment](./Infrastructure_Deployment.md)
