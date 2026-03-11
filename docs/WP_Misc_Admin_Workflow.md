# Workleisure: Miscellaneous Admin Workflows (Part 13)

This document covers the final aspects of the platform's administrative control: Master Data Management and Public Enquiries.

## 1. Master Data Management (`MasterData.js`)

The Workleisure platform relies on dynamic lists for dropdowns, filters, and entity features. Rather than hardcoding these into the frontend or enums, they are managed via the `MasterData` collection.

* **Categories & Amenities:** Admins have full CRUD control over the building blocks of the platform. This includes `Category` (e.g., Coworking, Cafe), `Cuisine` (e.g., Italian, Continental), `Amenity` (e.g., Free WiFi, Whiteboard), and `SpaceType` (e.g., Meeting Room, Open Desk).
* **Flexibility:** When an EM onboards an Entity, they select from these globally defined Master Data lists.
* **Icons & Descriptions:** Each MasterData entry can contain an associated icon URL and detailed description, allowing the frontend to dynamically render rich UI elements.
* **Deactivation (`isActive`):** Admins can toggle the `isActive` flag. Soft-disabled items will no longer appear as options for new Entities but won't break legacy records that already reference them.

## 2. Platform Enquiries (`Enquiry.js`)

Users or visitors who need direct support before logging in (or via a "Contact Us" public page) can submit enquiries.

* **Structure:** The `Enquiry` schema is remarkably simple, capturing the `firstName`, `lastName`, `email`, `phoneNumber`, and the core `message`.
* **Admin Dashboard Tracking:** These records are stored independently of the Support Ticket system (which is strictly for authenticated WPs and EMs with linked Bookings). Admins monitor the Enquiry collection to capture B2B leads or resolve pre-signup friction.

## 3. Overall Admin Portal Capabilities

An admin can do many powerful things directly via the portal to ensure smooth platform operations. Some of the core capabilities include:
* **Master Data Management:** Managing categories, cuisines, amenities, and space types.
* **Plans:** Creating and managing subscription plans (Day pass, Weekly, Monthly) including pricing and limits.
* **Promo Codes:** Generating and managing platform-wide global promotional codes as well as monitoring entity-specific codes.
* **Manual Cron Jobs:** The ability to trigger or manage manual cron jobs from the portal to fix system states, trigger recoveries, or process pending feedback and notifications.
