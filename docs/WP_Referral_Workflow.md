# Workleisure: Referral System Workflow Documentation (Part 7)

Workleisure incentivizes network growth by empowering power-users and specific `referral_partner` roles to onboard new physical Workspaces (Entities) in exchange for monetary compensation.

## 1. Referral Initiation
* **Code Generation:** A user designated as a Referral Partner automatically receives an 8-character alphanumeric `referralCode` (generated securely upon User model creation/update).
* **Onboarding Use:** When a real-world cafe or venue registers as an `entity_manager` on the platform, they can input this code.
* **Linkage (`POST /api/referrals`):** The backend immediately creates a `Referral` document linking the ID of the existing partner (`referrer`) to the newly created entity (`referredEntity`). The status defaults to `Pending`.

## 2. Admin Validation & Earning Assignment
Because onboarding quality varies, payouts are not instant. 
* **Validation (`PUT /api/referrals/:id/status`):** Once an Admin audits the newly onboarded Entity and considers it a high-quality addition to the platform, the Admin manually updates the Referral status to `completed` (or `Approved`) and inputs an exact monetary `earnings` value into the Referral record (e.g., ₹500 for a small cafe, ₹2000 for a large coworking space).

## 3. Payout Management (Partner Workflow)
The Referral Partner operates through a specialized dashboard view.
* **Tracking (`GET /api/referrals/partner/entities`):** The partner can see a realtime list of all entities they successfully lured to the platform, tracking their audit status.
* **Requesting Funds (`POST /api/referrals/payout/request`):** Once they accumulate "Completed" referrals, the partner hits a "Request Payout" endpoint.
   * This queries all their `Referral` documents where `status == 'completed'` and `payoutStatus == 'pending'`.
   * It bulk-updates them to `payoutStatus: 'requested'` and records the timestamps.
* **Fulfillment:** Platform Admins view the requested payouts off-platform (or via RazorpayX transfers similar to Entity Cashouts) and finalize the lifecycle.
