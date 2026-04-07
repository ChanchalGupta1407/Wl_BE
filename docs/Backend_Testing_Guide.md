# Workleisure: Backend Testing Guide

This document outlines the architecture, configuration, and best practices for writing and executing the backend test suite for the Workleisure Restaurant platform. Because our booking engine relies heavily on Mongoose Transactions (for pessimistic locking), standard testing approaches will fail. You **must** adhere to the following setup.

---

## 1. Environment & Database Architecture

Testing against a standard in-memory MongoDB instance will fail because standard instances do not support Replica Sets, which in turn means they do not support MongoDB Transactions.

### 1.1 Running Tests
Always run the test suite explicitly setting the environment to `test` using `cross-env`. This ensures development and production databases are never touched.
```bash
npx cross-env NODE_ENV=test jest --test-concurrency=1
```
> [!IMPORTANT]
> **Concurrency**: Always run your tests sequentially (`--test-concurrency=1` or `--runInBand`). Running tests in true parallel causes massive resource contention and port conflicts with `MongoMemoryServer` instances spinning up and down.

### 1.2 MongoMemoryReplSet Configuration
Inside your global `setup.js` or equivalent test bootstrapper, you MUST configure an in-memory Replica Set rather than a standalone server.

- **Replica set name**: `'rs0'`
- **Node count**: `1`
- **Engine**: `'wiredTiger'`

```javascript
// Example Test Setup Snippet
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const replset = await MongoMemoryReplSet.create({
  replSet: { count: 1, name: 'rs0', storageEngine: 'wiredTiger' }
});
```

---

## 2. Preventing Transaction & Lock Errors

Two critical issues frequently occur when mocking the database for transactional tests. You must build these workarounds into your testing environment:

### 2.1 The "CatalogChange" Error
If a transaction attempts to modify a collection that hasn't been explicitly created by Mongoose yet, MongoDB throws a `CatalogChange` abort error. 
**Solution:** Explicitly initialize all models before beginning your transaction blocks in `beforeAll` or `beforeEach`.
```javascript
await Promise.all(
  mongoose.modelNames().map(modelName => mongoose.model(modelName).init())
);
```

### 2.2 Transaction Lock Timeouts
When tests run closely together or transactions overlap rapidly in an artificial test environment, you will hit `-1 LockTimeout` errors.
**Solution:** Increase the `maxTransactionLockRequestTimeoutMillis` at the connection layer to at least `3000ms`.

---

## 3. Strict Schema Compliance (Mock Data)

The backend enforces strict schema types that are easy to violate when writing quick mock factories. Your test seed data **must** comply with the following or Mongoose will silently drop fields or throw catastrophic casting errors during queries:

### Entity Model
*   **`address`**: Must be a valid `ObjectId` referring to an Address document, not a populated object or a raw string.
*   **`location`**: Must be a strict GeoJSON point array: `[longitude, latitude]`. Do not use `{ lat, lng }` objects.
*   **`walletBalance`**: Must be provided and must be a required integer representing total *paise* (e.g., `50000` for ₹500.00).

### Booking Model
*   **`booking_name`**: Must strictly be either `'Individual'` or `'Team'`.
*   **Required Fields**: You must explicitly mock `durationType`, `total_price`, and `payment_id` even if your specific unit test isn't checking the pricing service.

### Table Model
*   **`table_no`**: Enforced Regex. Must match `^[a-zA-Z0-9]*$`. Spaces, dashes, or special characters will fail validation.

### ActiveSubscription Model
*   **Included Details**: When testing the Recovery Crons, your mock data must populate the `recoveryAttempts` integer and `paymentDetails` subdocument to prevent type errors.

---

## 4. Testing CRON Jobs (Time Travel)

Workleisure utilizes automated background Cron Jobs (e.g., `subscriptionExpiry`, `subscriptionRecovery`, `paymentRecovery`) to manage application state across time.

Testing these requires your mock data to exist "in the past". Because Mongoose intercepts and automatically overwrites `createdAt` and `updatedAt` timestamps on `.save()`, you cannot just specify `createdAt: new Date('2020-01-01')`.

**Solution:** You must use the raw MongoDB Node driver driver (`Model.collection.updateOne`) to forcefully override the timestamps, bypassing Mongoose middleware.

```javascript
// Correct way to mock an old abandoned payment
const doc = await Booking.create({ ...mockDetails });

await Booking.collection.updateOne(
  { _id: doc._id }, 
  { $set: { createdAt: new Date(Date.now() - (15 * 60 * 1000)) } } // 15 mins ago
);

// Now trigger your paymentRecovery cron in the test
```
