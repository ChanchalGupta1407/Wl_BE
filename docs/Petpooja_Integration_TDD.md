# Technical Design Document: Petpooja POS Integration

**Version:** 1.0  
**Status:** Draft  
**Target Project:** WorkLeisure Restaurant Backend (workleisure_restaurant_BE)

---

## 1. Executive Summary
The goal of this integration is to bridge the WorkLeisure B2B platform with the Petpooja POS ecosystem. This will enable restaurant entities to:
- Automatically sync their Petpooja menu to WorkLeisure.
- Receive orders placed in the WorkLeisure app directly in their Petpooja POS/KDS.
- Update order statuses (Preparing, Ready, etc.) in real-time across both platforms.

---

## 2. Authentication & Onboarding Flow
Unlike standard OAuth2 flows (e.g., "Login with Google"), Petpooja uses a **Service Account / API Key** model.

### 2.1 Credential Requirements
For each entity, we must store four keys in our database:
1. `app_key` (Global for WorkLeisure app)
2. `app_secret` (Global for WorkLeisure app)
3. `access_token` (Unique to each restaurant)
4. `restID` (Unique to each restaurant)

### 2.2 Onboarding UX
1. The Entity Manager goes to a new **"POS Integration"** tab in the Entity Dashboard.
2. They are prompted to enter their **Petpooja restID** and **Access Token** (provided to them by Petpooja).
3. WorkLeisure performs a "Ping" test to verify the credentials.
4. Once verified, the integration is marked as **ACTIVE**.

**Answer to User Question:** No, we do not need to ask them to "Login to Petpooja" via our platform using a redirect. They simply provide their credentials once, and we store them securely in the `Entity` model.

---

## 3. Core Technical Modules

### 3.1 Menu Synchronization (Inbound)
- **Trigger:** Manual "Sync Now" button or a daily CRON job.
- **Action:** Call Petpooja `get_menu` API.
- **Logic:** 
    - Map Petpooja "Categories" to WL `Menu` categories.
    - Map "Attributes/Variants" to WL `customizations`.
    - Handle price updates and "86-ing" (out of stock) status.
- **ML Layer:** Use **AWS Bedrock** to intelligently map Petpooja's raw categories to WorkLeisure's standardized "Buying Categories" (e.g., mapping "Quick Bites" to "Starters").

### 3.2 Order Relay (Outbound)
- **Trigger:** Success event from `verifyFoodOrderPayment` in our backend.
- **Action:** Call Petpooja `order_relay` API.
- **Payload:** Send order items, customer details, and payment status.
- **Resilience:** If the Petpooja API is down, the order is queued in a "Relay Pending" state and retried via BullMQ.

### 3.3 Status Webhooks (Inbound)
- **Endpoint:** `POST /api/webhooks/petpooja`
- **Action:** Petpooja calls this when an order status changes in the POS.
- **Logic:** 
    - Update `FoodOrder.status` in our DB.
    - Trigger `notifyFoodOrderStatusUpdate` (FCM + Socket.io).
    - Provide real-time feedback to the customer (e.g., "Your food is being prepared!").

---

## 4. Database Schema Updates

### 4.1 Entity Model
```javascript
posIntegration: {
  provider: { type: String, enum: ['none', 'petpooja'], default: 'none' },
  credentials: {
    restID: { type: String, select: false },
    accessToken: { type: String, select: false }
  },
  lastSync: { type: Date }
}
```

### 4.2 Menu Model
```javascript
externalId: { type: String }, // Petpooja Item ID
externalVariantId: { type: String } // Petpooja Variant ID
```

---

## 5. Security Considerations
- **Encryption:** `accessToken` must be encrypted at rest using AES-256-GCM.
- **Signature Verification:** All incoming webhooks from Petpooja must be validated using their header signatures to prevent spoofing.
- **Rate Limiting:** Implement throttling to ensure we don't hit Petpooja's rate limits during bulk menu syncs.

---

## 6. Implementation Roadmap
1. **Phase 1:** Register as a Petpooja Developer and set up the `petpoojaService.js`.
2. **Phase 2:** Implement the **Menu Pull** logic and AWS Bedrock category mapping.
3. **Phase 3:** Implement the **Order Push** logic (Order Relay).
4. **Phase 4:** Build the **Webhook** receiver for real-time status updates.
5. **Phase 5:** Launch the "POS Integration" UI in the Entity Manager dashboard.
