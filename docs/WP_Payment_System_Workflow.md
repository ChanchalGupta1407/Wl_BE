# Workleisure: Payment & Webhook Architecture (Part 12)

Workleisure delegates financial transaction processing to Razorpay. The backend acts as an orchestrator, securely managing order creation, signature validation, and asynchronous webhooks.

## 1. Checkout & Payment Initiation (`createPaymentOrder`)
Triggered when a user initiates a booking checkout or buys a plan.
1. The frontend calculatingly sends an `amount` and `pointsToRedeem`.
2. The backend generates a secure `orderId` via Razorpay's API and temporarily persists a `PaymentTransaction` with status `pending`.
3. If the final amount is ₹0 (100% discount via Promo or Credits), it bypasses Razorpay entirely and mocks a captured scenario to complete the booking Frictionlessly.

## 2. Signature Validation & Booking Creation (`verifyPaymentAndCreateBooking`)
Once the frontend completes the Razorpay widget popup, it passes back the `paymentId` and `signature`.
1. **Network Separation:** The app validates the SHA256 signature and fetches the Razorpay `captured` status *outside* of the Mongoose database transaction. This prevents lock-timeouts caused by external network latency.
2. **Atomic Mongoose Transaction:**
   * Acquires pessimistic lock on the physical `Table` to prevent multi-user double booking.
   * Checks for Promocodes logic & limits.
   * Decrements wallet credits (if applied).
   * Generates the `Booking` document.
   * Credits the Entity Wallet and calculates WP Credit rewards (`calculatePointsEarned`).

## 3. Asynchronous Webhooks (`handleRazorpayWebhook`)
Because physical app closures or network drops can interrupt step 2, the app listens heavily to server-to-server Razorpay webhooks.
* **Subscriptions (`subscription.charged`, `payment.captured`):** Rotates end dates and activates plans.
* **Failures (`payment.failed`, `subscription.halted`):** Marks subscription instances as `past_due` and suspends benefits.
* **Cashouts (`payout.processed`, `payout.reversed`):** Marks Entity wallet transfer transactions as cleanly `completed`, or refunds the requested ₹ amount back into the Entity's Workleisure `walletBalance` upon bank bounce/reversal.
