# Workleisure: WP, Entity, and Admin Workflow Documentation (Part 3)

This final segment covers post-booking user interactions: how Professionals provide feedback, how Entity Managers engage with it, and how the platform Support system operates.

## 5. Feedback & Reputation Management

Feedback is critical for maintaining workspace quality and building trust within the Workleisure ecosystem.

### 5.1 Submitting Feedback
* **Trigger:** Feedback can only be submitted by a Professional (`WP`) for a booking that has reached the `COMPLETED` status.
* **Mechanism (`POST /api/feedback/:bookingId`):**
   * The system validates that the requesting user actually owns the booking and that it's completed.
   * Ratings are gathered across three dimensions: `workspaceExperience`, `foodExperience`, and `overallExperience` (1-5 scale).
   * **Transactional Update:** Inside a Mongoose transaction, the `Feedback` record is saved, the reference is pushed to the `Entity`'s `feedback` array, and the Entity's aggregate ratings are recalculate instantly. 
* **Pending Feedback:** The platform prompts users via `GET /api/feedback/pending` which checks their last 5 completed bookings to see if any are missing feedback.

### 5.2 Entity Manager Response
* **Mechanism (`POST /api/feedback/:feedbackId/reply`):**
   * Entity managers can submit a direct `Reply` to a feedback item. This allows venues to address concerns or thank users, creating a two-way communication channel.

---

## 6. Platform Support & Moderation

The Support Ticket system is the primary mechanism for resolving disputes, handling technical issues, and allowing Admins to directly assist users.

### 6.1 Ticket Creation
* **Endpoint:** `POST /api/support-tickets`
* **Roles:** Both `professional`s and `entity_manager`s can raise tickets.
* **Linkage:** Tickets can optionally be linked directly to a specific `Booking`, providing instant context to the support team.
* **Data:** Users submit a category, subject, description, priority, and up to 5 image attachments. 

### 6.2 Admin Support Workflow
Admins serve as the resolvers for all support tickets.
1. **Queue Management (`GET /api/admin/support-tickets`):** Admins can fetch all tickets across the platform, filtering by `status`, `priority`, or `category`, and searching through descriptions.
2. **Status Tracking (`PUT /api/admin/support-tickets/:id/status`):** Tickets progress through standard states: `OPEN`, `IN_PROGRESS`, `RESOLVED`, and `CLOSED`.
3. **Resolution (`PUT /api/admin/support-tickets/:id/respond`):** Admins provide an `adminResponse`. This text is saved to the ticket along with the ID of the responding Admin, and the status can be definitively marked (e.g., `RESOLVED`).

---

## 7. Workflow Integration Summary

Across the Workleisure platform, these three chunks form the complete lifecycle:
1. **Onboarding & Curation (Part 1):** Entity Managers build profiles that are granularly vetted by Admins to ensure platform standards.
2. **Commerce & Operations (Part 2):** Professionals book these vetted spaces with strong concurrency protections. Value flows through the system, logged and categorized in role-specific dashboards.
3. **Quality & Resolution (Part 3):** Post-commerce, Professionals rate the service, and a centralized support system managed by Admins catches edge cases, ensuring long-term platform health.
