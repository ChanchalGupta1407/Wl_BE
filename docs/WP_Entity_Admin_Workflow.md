# Workleisure: WP, Entity, and Admin Workflow Documentation (Part 1)

This document outlines the core workflows involving Workplace Professionals (WP), Entity Managers, and Administrators within the Workleisure system.

## 1. Core Entities & Roles

### 1.1 Roles (Users)
The system differentiates users primarily via the `role` attribute in the `User` model. The key roles for this workflow are:
* **WP (Workplace Professional):** Repesented by the `professional` role. These users utilize the platform to find and book workspaces.
* **Entity Manager:** Represented by the `entity_manager` role. These users own and manage physical locations (Entities) like cafes, restaurants, or co-working spaces.
* **Admin:** Represented by the `admin` role. These users oversee the platform, approve new entities, moderate content, and manage system operations.

### 1.2 Data Models
* **User (`src/models/user.js`):** Stores authentication, contact details, and role.
* **Entity (`src/models/entity.js`):** Represents the physical workspace. Contains critical operational data:
  * Operating hours (`opening_time`, `closing_time`, `weeklyAvailability`).
  * Financials (`pricePerHour`, `walletBalance`).
  * Features (`amenities`, `spacetypes`, `tables`).
  * **Audit Status:** The entity and its key features undergo an audit process.
* **Booking (`src/models/booking.js`):** The transactional record connecting a Professional to an Entity for a specific timeframe.

---

## 2. Entity Onboarding & Admin Audit Workflow

### 2.1 Entity Registration
When an Entity Manager registers (`POST /api/auth/register`), the following occurs:
1. **User Creation:** A `User` record is created with `role: 'entity_manager'`.
2. **Entity Creation:** An `Entity` record is immediately created and linked to the User (`entity_id`). It defaults to `status: 'Closed'`, `activity_status: 'Deactive'`, and `audit_status: 'Pending'`.
3. **Email Verification:** The Entity Manager must verify their email before proceeding.
4. **Profile Completion:** Upon login, the Entity Manager is required to complete their profile and management details (tables, amenities, space types for AI verification, and GST certificates).
5. **Onboarding Fee:** After completing the profile, the entity must pay an onboarding fee.
6. **Admin Approval:** Only after the profile is complete and the fee is paid can the Admin review and change the status from pending to approved. Only approved entities are available in the public/recommendations APIs.

### 2.2 The Admin Audit System
To maintain quality control, Workleisure employs a granular audit system. An Admin does not just approve the entity as a whole; they review and approve specific components.

Admins interact with the audit system via the `adminAuditController.js`. The main endpoint (`GET /api/admin/audits/pending`) aggregate entities needing review.

#### Auditable Components:
1. **Amenities:** Each amenity added by the Entity Manager has a `status` (Pending, Approved, Rejected) and a `verificationResult` (for storing rejection reasons).
2. **Space Types:** Similar to amenities, space types undergo individual approval.
3. **GST Details:** If the entity uploads GST documentation (`gst.fileUrl`), the GST number and document are audited.

#### Audit Actions (Admin Workflow):
* **Approve:** The Admin reviews the submitted detail (e.g., an amenity image). If valid, they call the respective approve endpoint. The status updates to `Approved` and `isVerified` becomes `true`. Admins can manually approve rejected amenities and space types, and they can waive the onboarding fee for the entity.
* **Reject:** If invalid, the Admin rejects the detail, **requiring a `rejectionReason`**. The status updates to `Rejected`, and the reason is saved in `verificationResult`. This feedback allows the Entity Manager to correct the issue.

*Note: This document will be expanded in future chunks to cover Booking workflows, payment integration, and the frontend user experience.*
