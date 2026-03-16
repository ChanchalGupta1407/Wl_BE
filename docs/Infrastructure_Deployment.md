# Workleisure: Infrastructure & Deployment 

Workleisure utilizes a cloud-native infrastructure strategy, leveraging AWS for scalable hosting and containerization for backend consistency.

## 1. Frontend Deployment (S3 + CloudFront)
The React application is deployed as a static site.

*   **Build Process:** Triggered via `npm run build`, generating a `dist/` directory.
*   **Storage:** The `dist/` bundle is synchronized to an AWS S3 bucket (`workleisure-restaurant-fe`).
*   **Distribution:** Content is served via AWS CloudFront (CDN) for low-latency global delivery.
*   **Invalidation:** A deployment script (`deploy.sh`) automatically triggers a CloudFront invalidation for `/*` to ensure users see the latest version immediately after an update.

## 2. Backend Deployment (Docker & Node.js)
The Node.js/Express API is containerized for environment parity.

*   **Environment:** Node 22 (Slim) base image.
*   **Containerization:** The `Dockerfile` handles dependency installation (`npm install`) and exposes port `3000`.
*   **Execution:** The container runs `npm start` as its entry point.
*   **External Database:** Connects to a managed MongoDB instance (cluster) via a standard connection string.

## 3. Background Processing (Cron Jobs)
Scheduled tasks are managed internally via a `cron` system (`src/cron/`), ensuring platform hygiene without external dependencies like AWS Lambda.

*   **Hygiene:** `creditExpiryCron.js`, `dataArchivalCron.js`.
*   **Transactional:** `bookingCompletionCron.js`, `paymentRecoveryCron.js`.
*   **Subscriptions:** `subscriptionExpiryCron.js`, `subscriptionRecoveryCron.js`.
*   **Communication:** `bookingReminderCron.js`.

## 4. Third-Party Integrations
| Service | Purpose |
| :--- | :--- |
| **AWS S3** | Media storage (User profiles, Entity images, Menus). |
| **AWS SNS** | SMS dispatch for authentication and critical alerts. |
| **Firebase** | Cross-platform Push Notifications (FCM) and optional Social Auth. |
| **Razorpay** | Payment Gateway, Subscription billing, and automated Payouts (Bank transfers). |
| **CloudFront** | Global edge distribution and SSL termination. |
