# Workleisure: Food Ordering Workflow Documentation (Part 4)

This section details the Food & Beverage ecosystem within Workleisure, encompassing how Entity Managers digitize their menus (often using AI) and how Professionals place orders during their workspace bookings.

## 1. Menu Management (Entity Manager)

Entity Managers operate the F&B side of their venues by maintaining a digital `Menu`. 

### 1.1 Item Creation & AI Extraction
* **Manual Entry (`POST /api/menu`):** EMs can create individual items or use the bulk creation endpoint. Items are categorized globally by `buyingCategory` (e.g., "Breakfast Meals", "Gym Freaks Meals") for cross-platform searchability.
* **AI Menu Extraction (`POST /api/menu/upload`):** 
   * EMs can upload a physical menu image or PDF.
   * The system utilizes AWS Bedrock (`ConverseCommand` via Claude/Nova models) to visually parse the document and extract a structured JSON array of items, prices, and dietary types.
   * The system then runs a duplicate check (`POST /api/menu/check-duplicates`) to prevent inserting items the EM already created, using token-overlap similarity scoring.
* **AI Generative Tools:** 
   * EMs can generate appetizing dish descriptions via Bedrock text models.
   * EMs can generate professional food photography for items missing photos via Amazon Titan Image Generator.

### 1.2 Menu Availability
Entities toggle the `isAvailable` boolean on `Menu` items to reflect real-time kitchen inventory, which instantly hides the item from the WP app.

---

## 2. The Professional (WP) Ordering Workflow

Professionals can order food **only if they have an active, confirmed booking** at the target entity.

### 2.1 Placing an Order (`POST /api/food-orders`)
1. **Prerequisite Check:** The system verifies the WP has a `CONFIRMED` booking matching the `entityId`. If the booking is in the future, the order is flagged as `isScheduled = true`.
2. **Snapshotting:** The system fetches the current `Menu` items and takes a "snapshot" of their names, prices, and customization extra charges. This ensures the order total doesn't change if the EM later edits the menu price.
3. **Payment Strategy:** 
   * Workleisure `CreditPoints` can be applied to F&B orders.
   * Based on applied credits, the `paymentMethod` resolves to:
      * `credits` (fully covered by points)
      * `partial` (points + Razorpay)
      * `razorpay` (no points used)
4. **Checkout:** If money is owed (finalAmount > 0), a Razorpay Order is created, and the food order is saved in a `PLACED` (pending payment) state.

### 2.2 Payment Verification & Order Confirmation
* **Verification (`POST /api/food-orders/verify`):** After the Razorpay checkout, the signature is validated. 
* **State Change:** The order moves to `paymentStatus: 'PAID'`. *Only at this exact moment* are the used `CreditPoints` officially deducted from the WP's wallet (preventing point loss on abandoned checkouts).
* **Notification:** The EM receives a real-time notification that a new food order has been confirmed and needs preparation.

### 2.3 Order Lifecycle & Fulfillment
The Entity Manager drives the operational state machine of the order:
* **`CONFIRMED` -> `PREPARING`**: Kitchen has accepted and started cooking.
* **`PREPARING` -> `READY`**: Food is ready for pickup/serving. EM can optionally attach an `estimatedReadyTime`.
* **`READY` -> `DELIVERED`**: Order is handed to the customer. This triggers the `completedAt` timestamp.

If an order is `CANCELLED` (only possible before it becomes Ready), any `CreditPoints` used are automatically refunded to the WP.
