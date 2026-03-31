# Workleisure: Notification Worker

The Notification Worker is a background process that polls AWS SQS for queued notification payloads and dispatches them via the appropriate channels (Push, SMS, In-App).

## 1. Architecture

```
notificationService.js ──► AWS SNS Topic ──► AWS SQS Queue ──► notificationWorker.js ──► sendNotificationDirectly()
                                                                      │
                                                      ┌───────────────┼───────────────┐
                                                      ▼               ▼               ▼
                                                  Firebase FCM    AWS SNS (SMS)    In-App DB
```

### Flow
1. **Producer:** `createAndQueueNotification()` in `notificationService.js` creates a Notification document in MongoDB and publishes a message to an SNS Topic.
2. **Broker:** SNS fans out the message to a subscribed SQS queue.
3. **Consumer:** `notificationWorker.js` long-polls the SQS queue and processes messages.
4. **Dispatch:** `sendNotificationDirectly()` handles the actual delivery via FCM, SNS SMS, or database update.

## 2. Worker Configuration

| Parameter | Value | Description |
| :--- | :--- | :--- |
| `LONG_POLL_WAIT_SECONDS` | 20 | Maximum SQS long-poll wait (AWS max) |
| `MAX_MESSAGES` | 10 | Messages retrieved per poll cycle |
| `VISIBILITY_TIMEOUT_SECONDS` | 300 (5 min) | Time message is invisible while processing |
| `ERROR_RETRY_DELAY_MS` | 5000 (5 sec) | Delay before retrying after poll errors |

## 3. Environment Filtering

The worker supports **multi-environment deployments** sharing a single SQS queue:

- Each notification message includes an `environment` field (e.g., `production`, `development`).
- If the message's environment doesn't match `NODE_ENV`, the worker **releases it back to the queue** by setting `VisibilityTimeout` to 0.
- This prevents the dev worker from consuming production notifications and vice versa.

## 4. Message Processing

For each SQS message:

1. **Parse:** Handles both direct SQS messages and SNS-wrapped envelopes (`parsedBody.Type === 'Notification'`).
2. **Validate:** Skips messages missing `notificationId` or `userId`.
3. **Environment check:** Releases non-matching environment messages.
4. **DB verification:** Re-fetches the Notification document to ensure it still exists.
5. **Dispatch:** Calls `sendNotificationDirectly()` with the full payload.
6. **Cleanup:** Deletes the SQS message on success.

### Error Handling
- **Per-message errors:** Logged but don't stop the polling loop. Failed messages become visible again after `VISIBILITY_TIMEOUT_SECONDS` for retry.
- **SQS polling errors:** Triggers a 5-second delay before the next poll to prevent hammering during transient failures.
- **Dead Letter Queue (DLQ):** AWS-side configuration handles messages that fail repeatedly.

## 5. Polling Strategy

The worker uses **continuous long-polling** via `setImmediate(pollMessages)`:
- SQS long-polling internally waits up to 20 seconds for new messages.
- No `setTimeout` needed between polls — SQS handles the wait.
- Only `setTimeout` is used on error recovery (5 second backoff).
