# Workleisure: Community & Networking Workflow

The Community system enables real-time professional networking at physical venues. It manages venue presence, user-to-user connections, community posts, and group chats — all mounted at `/api/community/`.

## 1. Venue Presence (Check-in / Check-out)

Users opt-in to being visible at a venue for the day. One presence record per user per venue per day.

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/check-in` | POST | Upserts a `VenuePresence` record for the current day. Body: `{ entityId, bookingId? }` |
| `/community/check-out` | DELETE | Marks the presence `isActive: false` and records `checkedOutAt`. Body: `{ entityId }` |

- **Real-Time:** Both actions emit Socket.IO presence updates via `emitPresenceUpdate()`.
- **Model:** `VenuePresence` — `{ userId, entityId, date, bookingId?, isActive, checkedInAt, checkedOutAt }`.
- **Regulars:** Users with ≥3 visits in the past 30 days at a venue are flagged as "Regulars" in the people listing.

## 2. People at Venue

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/venue/:venueId/people` | GET | Returns two lists: `hereNow` (active today) and `regulars` (≥3 visits in 30 days) |

Each user object includes `connectionStatus` (null, pending, accepted, ignored, blocked) relative to the requesting user. Regulars who have opted out globally (`communitySettings.hideMyRegularStatus`) or per-venue (`communitySettings.regularsOptOut`) are excluded.

## 3. Connection Requests

A LinkedIn-style connection system with rate limiting and moderation.

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/connect` | POST | Send connection interest. Body: `{ toUserId, venueId? }`. **Rate limit:** 20 requests/day. |
| `/community/connect/:id/respond` | PUT | Accept or ignore a request. Body: `{ action: 'accept' \| 'ignore' }` |
| `/community/connections` | GET | List user's connections. Query: `?type=sent\|received\|accepted` |
| `/community/connect/:id/block` | PUT | Block a user (prevents all future interactions) |
| `/community/connect/:id/report` | PUT | Report abuse. Body: `{ reason }` |

### Connection Lifecycle
1. **Send:** Creates `Connection` with status `pending`. Triggers push notification and Socket.IO event (`emitConnectionEvent`).
2. **Accept:** Status → `accepted`. **Auto-creates a 1-on-1 `Conversation`** linked to the connection. Triggers notification.
3. **Ignore:** Status → `ignored`. Silent. No notification sent.
4. **Block:** Status → `blocked`. Prevents both directions from future requests.

### Safety & Anti-Spam
- **Daily Limit:** Maximum 20 connection requests per day (`DAILY_CONNECTION_LIMIT`).
- **Duplicate Prevention:** Checks both directions before allowing a new request.
- **Self-Prevention:** Cannot connect with yourself.

## 4. Community Posts (Feed)

A venue-scoped social feed with text posts, images, tags, and polls.

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/venue/:venueId/posts` | GET | Paginated posts for a venue |
| `/community/posts/global` | GET | All posts across all venues |
| `/community/posts/me` | GET | Current user's own posts |
| `/community/venue/:venueId/posts` | POST | Create post. Body: `{ content, images?, tags?, poll?, isGlobal? }` |
| `/community/posts/:postId/vote` | PUT | Vote in a poll. Body: `{ optionId }`. One vote per user. |

### Poll Feature
Posts can include interactive polls with:
- Question + multiple options
- Per-user vote tracking (prevents double voting)
- Default 24-hour expiry (configurable via `poll.expiresAt`)

## 5. Entity Group Chat

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/venue/:venueId/chat` | GET | Get or auto-create the main group conversation for a venue |

Creates a `Conversation` of type `group` if one doesn't already exist for the entity.

## 6. Admin Abuse Metrics

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/community/admin/abuse-metrics` | GET | Admin-only. Returns reported count, blocked count, and top 10 connection senders in last 30 days. |

## 7. Key Models
- **`VenuePresence`** — User check-in/out at venue per day.
- **`Connection`** — User-to-user connection with statuses: `pending`, `accepted`, `ignored`, `blocked`. Includes optional `reportReason`, `conversationId`, and `venueId`.
- **`CommunityPost`** — Feed posts with `content`, `images`, `tags`, `poll`, `author`, `entity`, `isGlobal`, `comments`.
