# Workleisure: Domain Glossary

A quick reference guide to the core business terms and concepts used across the Workleisure ecosystem.

## 👥 User Roles
| Term | Definition |
| :--- | :--- |
| **Working Professional (WP)** | The end consumer who books seats and works from venues. |
| **Entity Manager (EM)** | The operator/owner of a physical location (cafe/coworking). |
| **Organisation (Org)** | A B2B client (company) providing Workleisure as a benefit to employees. |
| **Admin** | Internal Workleisure operations team with global platform control. |
| **Referral Partner** | An external partner who refers new entities to the platform and earns commission on successful registrations. |
| **Employee** | A user invited by an Organisation to access Workleisure as a corporate benefit. |

## 🏠 Physical Objects
| Term | Definition |
| :--- | :--- |
| **Entity** | A physical venue (e.g., "The Blue Tokai Cafe") registered on the platform. |
| **Table / Desk** | The individual unit of inventory within an Entity that can be booked. |
| **Space Type** | The category of a table (e.g., Open Desk, Meeting Room, Quiet Zone). |
| **Amenities** | Features provided by an Entity (e.g., WiFi, Power Backup, AC, Parking). |

## 🎫 Bookings & Transactions
| Term | Definition |
| :--- | :--- |
| **Booking** | A confirmed reservation of a specific Table at an Entity for a specific time range. |
| **Duration Type** | How the booking is billed (Hourly, Daily, Weekly, Monthly). |
| **Check-in** | The act of a user arriving at a venue and scanning a unique QR code to activate their session. |
| **Credit Points** | Loyalty currency earned by users for spending money, redeemable for future bookings. |
| **Wallet Balance** | The accumulated revenue a venue has earned, visible in their dashboard before payout. |
| **Cashout / Payout** | The process of transferring "Wallet Balance" from the platform to the venue's actual bank account. |
| **Food Order** | An in-venue order placed by a checked-in professional from the entity's digital menu. |

## 💳 Subscriptions & Plans
| Term | Definition |
| :--- | :--- |
| **Plan** | A pre-defined package (e.g., "Monthly Pro Pass") that offers 100% discount on bookings up to a certain limit. |
| **Plan Type** | Either `one_time` (uses Razorpay Orders) or `recurring` (uses Razorpay Subscriptions). |
| **Active Subscription** | A specific instance of a Plan purchased by a user that is currently valid. |
| **Recovery** | The automated system that attempts to retry failed subscription payments via Agenda jobs. |

## 🎪 Events & Community
| Term | Definition |
| :--- | :--- |
| **Event** | A public or paid gathering hosted at a Workleisure venue, requiring admin approval before publishing. |
| **Community Post** | A social feed post scoped to a venue or globally, supporting text, images, tags, and polls. |
| **Connection** | A user-to-user networking request with statuses: pending, accepted, ignored, blocked. |
| **Venue Presence** | A daily record of a user being checked-in and visible at a specific venue for networking. |
| **Regular** | A user with ≥3 visits to a venue in the past 30 days, displayed in the venue's people listing. |

## 📈 Growth & Operations
| Term | Definition |
| :--- | :--- |
| **Promo Code** | A discount code with atomic application, usage limits, and subscription stacking rules. |
| **Referral** | A tracked registration where an entity was referred by a partner, with approval-linked earnings. |
| **Lead** | A prospective entity or customer tracked in the admin lead pipeline. |
| **Email Campaign** | A targeted email marketing blast with audience segmentation, managed via the admin portal. |
| **Invitation** | An email-based invitation sent by an Organisation to onboard employees. |

## 📣 Communication & Support
| Term | Definition |
| :--- | :--- |
| **Ticket** | A formal support request raised by a user, usually linked to a specific Booking. |
| **In-App Notification** | A message delivered to the user's dashboard tray. |
| **FCM (Push)** | A native alert delivered to the user's mobile device via Firebase. |
| **Enquiry** | A pre-sales or public question from a non-authenticated user. |

## 🤖 AI & Automation
| Term | Definition |
| :--- | :--- |
| **Agenda.js** | The MongoDB-backed job scheduler handling precise delays (reminders) and periodic background maintenance, running in an isolated worker thread. |
| **AI Audit** | Automated computer-vision verification of entity amenity claims using YOLOv8n object detection. |
| **Menu AI Extraction** | AI-powered extraction of menu items from uploaded photos or documents. |
| **Notification Worker** | A background SQS consumer that processes and dispatches queued notifications across channels. |
