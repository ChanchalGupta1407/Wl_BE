# Workleisure: Wallet & Cashout Workflow Documentation (Part 6)

This section outlines the financial operations for Entity Managers: how they accumulate earnings from Professionals and how they withdraw those funds to their real-world bank accounts using RazorpayX.

## 1. Fund Accumulation (The Entity Wallet)
Every `Entity` document maintains a `walletBalance` (stored as an integer in the smallest currency unit, paise). This ledger increases automatically through various platform actions:
* **Workspace Bookings:** When a WP books a table/room.
* **Food Orders:** When a WP completes a food order.
* **Send Money (QR Scans):** WPs can use `POST /api/wallet/send-money` to pay an entity directly (similar to scanning a UPI QR code at a traditional cafe setup).

*Architectural Note: To prevent race conditions during high-volume periods, all additions to the `walletBalance` utilize MongoDB's atomic `$inc` operator, usually enclosed within a Mongoose Transaction.*

## 2. The Cashout Request Workflow

Entity Managers cannot withdraw funds arbitrarily; they must pass rigorous validations to request a payout.

### 2.1 Requesting a Cashout (`POST /api/wallet/cashout-request`)
When an EM requests a withdrawal, the system validates:
1. **Sufficient Balance:** Does the entity have the requested amount in its `walletBalance`?
2. **Pending Lock:** The system aggregates any existing `pending` cashout requests. The requested amount must leave enough available balance accounting for those locked pending funds.
3. **Banking KYC:** The entity must have populated `bankDetails` (Beneficiary Name, Account Number, IFSC code).
4. **Frequency Policy:** An EM can set a `cashoutFrequency` policy (Weekly, Biweekly, Monthly, or Manual). The backend enforces this by strictly comparing the current date against the `lastCashoutDate`.

If validated, the system creates a `WalletTransaction` document with `type: 'cashout-request'` and `status: 'pending'`. The `walletBalance` is **not** decremented yet.

## 3. Payout Execution (Admin Workflow)

The disbursement of real-world money requires Admin approval and utilizes RazorpayX Route/Payout infrastructure.

### 3.1 Completing the Cashout (`POST /api/wallet/complete-cashout`)
An Admin reviews the pending requests payload and pulls the trigger. This initiates another rigid transactional boundary:

1. **Balance Deduction:** Inside a Mongoose transaction, the `WalletTransaction` is marked `processing`, and the `Entity`'s `walletBalance` is officially decremented atomically (`$inc: { walletBalance: -amount }`). The `lastCashoutDate` is updated.
2. **RazorpayX Orchestration:** Once the local DB transaction commits successfully, the system exits the lock and begins external HTTP integrations:
   * **Contact Creation:** If the entity doesn't exist in RazorpayX, the system creates a `Contact` profile.
   * **Fund Account Creation:** The entity's bank details are registered as a `Fund Account` under that Contact.
   * **Initiate Payout:** The system calls Razorpay to process an `IMPS` payout from the master `RAZORPAY_ACCOUNT_NUMBER` to the entity's created Fund Account.
3. **Finalization:** The `payoutId` is saved back to the Workleisure database. If Razorpay throws an error (e.g., IMPS servers are down), the system catches the exception and actively **refunds** the `walletBalance` deduction to prevent the entity from losing their money.
