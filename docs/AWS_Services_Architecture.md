# 🌩️ AWS Services & Infrastructure Architecture

This document details the exact configuration, architecture, and deployment strategy for the AWS services used by the Workleisure backend. The architecture emphasizes **strict environment isolation** for notifications and **global synchronicity** for email reputation management.

> 📊 **Visual Diagrams:** For visual representations of these pipelines, see the **[Architecture Diagrams](./Architecture_Diagrams.md)** document.

---

## 1. 🏗️ High-Level AWS Architecture

### 📧 1.1 Amazon SES (Simple Email Service)
**Purpose:** Delivering branded, transactional emails (receipts, booking confirmations, notifications).
- **Configuration Set:** We utilize a single Configuration Set (`workleisure-ses`) across all environments.
- **Why a single config set?** By routing all environments through one config set, we can easily track account-level reputation metrics and enforce global blacklists for bad actors.

### 📢 1.2 Amazon SNS (Simple Notification Service)
**Purpose:** Acts as a high-throughput message router/fan-out service.
We use SNS for two completely different architectures:

1. **SES Feedback Loop (Global):**
   - Topics: `ses-bounces` and `ses-complaints`
   - These topics receive automated feedback from AWS SES whenever an email permanently bounces or a user marks an email as spam.
   - **Architecture:** These topics are **Shared** across all environments. If an email bounces in Dev/Stage, we absolutely want to suppress it in Production to protect our primary domain reputation.
   
2. **General App Notifications (Isolated):**
   - Topics: `workleisure` (Prod), `workleisure-stage` (Stage)
   - The API publishes backend events (like `BOOKING_CREATED`) to these topics.
   - **Architecture:** These topics are strictly **Isolated**. We don't want Stage workers picking up Production notifications. *(Note: Dev/Local environments bypass SNS entirely).*

### 📥 1.3 Amazon SQS (Simple Queue Service)
**Purpose:** Acts as a buffer queue for our background workers to process heavy notification tasks (FCM, Emails, WhatsApp) asynchronously.
- Queues: `workleisureSQS` (Prod), `workleisure-stage-SQS` (Stage)
- **Architecture:** Strictly **Isolated**. Each queue is subscribed to its respective SNS topic.

---

## 2. 🔌 Detailed Component Wiring

### 🛑 Global Email Suppression Pipeline
1. **Trigger:** `emailService.js` sends an email via SES.
2. **Failure:** The email address is invalid (Hard Bounce) or the user clicks "Spam" (Complaint).
3. **AWS Routing:** The `workleisure-ses` Configuration Set catches this failure.
4. **AWS Fan-Out:** It forwards the event to either the `ses-bounces` or `ses-complaints` SNS topic.
5. **Global Webhook Broadcast:** The SNS topic has multiple HTTPS subscriptions, firing POST requests simultaneously to:
   - `https://devbe.workleisure.in/api/webhooks/ses-notifications`
   - `https://stagebe.workleisure.in/api/webhooks/ses-notifications`
   - `https://restaurant-be.workleisure.in/api/webhooks/ses-notifications`
6. **Suppression:** The `sesWebhookController.js` in *every* environment parses the payload, validates the SNS signature, and inserts the email into the MongoDB `EmailSuppression` collection. That email will never receive another message from Workleisure.

### 📬 Isolated Notification Pipeline (Stage/Prod)
1. **Trigger:** A controller calls `notificationService.js`.
2. **Publish:** The service pushes the payload to the environment-specific SNS Topic (`workleisure-stage` or `workleisure`).
3. **Queue:** SNS pushes the payload directly into the matching SQS Queue.
4. **Poll:** `notificationWorker.js` runs a long-polling loop against the SQS Queue, grabs the message, and dispatches it via FCM/SES.

### 💻 Local Development & Testing Bypass
To protect AWS infrastructure from local spam and accidental reputation damage:
- **Notifications:** `notificationService.js` automatically detects `NODE_ENV === 'development' | 'test' | 'local'` and **bypasses SNS/SQS**, processing notifications directly and synchronously.
- **Emails:** `emailService.js` strictly detects non-production environments and **disables SES**, automatically falling back to the standard Gmail SMTP transporter. 

---

## 3. 🧪 Testing Methods & Verification

### ✅ 3.1 Testing the SES Suppression Webhook (Manual)
AWS provides a Mailbox Simulator for testing bounce and complaint handling without affecting your reputation.
1. **Trigger a Bounce:** Using your local environment (with `SES_ENABLED` temporarily forced to true for testing), send an email to `bounce@simulator.amazonses.com`.
2. **Trigger a Complaint:** Send an email to `complaint@simulator.amazonses.com`.
3. **Verify DB:** Check your `EmailSuppression` MongoDB collection. You should see entries for both simulated addresses.
4. **Verify Prevention:** Attempt to send another email to those addresses. Your console logs should output: `[EMAIL SUPPRESSED] Skipping email to...`

### ✅ 3.2 Testing the Notification Pipeline (Stage)
1. Trigger a backend action in the Staging app (e.g., creating a booking).
2. Check the **AWS SQS Console** for `workleisure-stage-SQS`. You should briefly see "Messages available" spike to 1, then back to 0.
3. Check the Staging backend logs (`logs/combined.log`) for the `[THREAD: BACKGROUND]` prefix confirming the worker received and processed the SQS payload.

---

## 4. 🚨 Important Maintenance & Monitoring (CloudWatch)

### 📈 Reputation Metrics
You **must** monitor the AWS SES Reputation Dashboard. AWS will suspend your sending capabilities if:
- **Bounce Rate** exceeds **5%**.
- **Complaint Rate** exceeds **0.1%**.

### ⏰ Recommended CloudWatch Alarms
To prevent unexpected suspension, set up the following alarms in AWS CloudWatch:
1. **SES Bounce Rate Warning:** Alarm if `Reputation.BounceRate > 0.02` (2%). Action: Send an email to the dev team.
2. **SES Complaint Rate Warning:** Alarm if `Reputation.ComplaintRate > 0.0005` (0.05%).
3. **SQS Queue Depth Warning:** Alarm if `ApproximateNumberOfMessagesVisible > 100` for `workleisureSQS`. This indicates your background worker has crashed or is failing to keep up with the notification volume.
