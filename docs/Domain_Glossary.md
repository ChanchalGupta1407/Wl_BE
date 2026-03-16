# Workleisure: Domain Glossary

A quick reference guide to the core business terms and concepts used across the Workleisure ecosystem.

## 👥 User Roles
| Term | Definition |
| :--- | :--- |
| **Working Professional (WP)** | The end consumer who books seats and works from venues. |
| **Entity Manager (EM)** | The operator/owner of a physical location (cafe/coworking). |
| **Organisation (Org)** | A B2B client (company) providing Workleisure as a benefit to employees. |
| **Admin** | Internal Workleisure operations team with global platform control. |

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

## 💳 Subscriptions & Plans
| Term | Definition |
| :--- | :--- |
| **Plan** | A pre-defined package (e.g., "Monthly Pro Pass") that offers 100% discount on bookings up to a certain limit. |
| **Active Subscription** | A specific instance of a Plan purchased by a user that is currently valid. |
| **Recovery** | The automated system that attempts to retry failed subscription payments via Cron jobs. |

## 📣 Communication & Support
| Term | Definition |
| :--- | :--- |
| **Ticket** | A formal support request raised by a user, usually linked to a specific Booking. |
| **In-App Notification** | A message delivered to the user's dashboard tray. |
| **FCM (Push)** | A native alert delivered to the user's mobile device via Firebase. |
| **Enquiry** | A pre-sales or public question from a non-authenticated user. |
