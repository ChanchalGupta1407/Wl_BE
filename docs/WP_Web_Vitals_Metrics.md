# WorkLeisure: Web Vitals Metrics System

Real User Monitoring (RUM) via Core Web Vitals. The frontend automatically collects browser performance metrics from every visitor and sends them to the backend for storage and analysis. Admins can view aggregate performance data through the Admin Portal dashboard.

## 1. Architecture Overview

```mermaid
graph LR
    subgraph Frontend
        A["web-vitals v5.2\nonCLS, onLCP, onFCP,\nonTTFB, onINP"] --> B["vitalsQueue\n(batched)"]
        B --> C["flushQueue()\nsendBeacon / fetch"]
    end

    subgraph Backend
        C -->|"POST /api/metrics/web-vitals"| D["metricsRateLimiter\noptionalAuth"]
        D --> E["logWebVitals\ncontroller"]
        E --> F["FrontendMetric\nMongoDB collection\n30-day TTL"]
    end

    subgraph Admin Dashboard
        F --> G["P75 Summary"]
        F --> H["Worst Paths"]
        F --> I["Critical Paths"]
        F --> J["Raw Data & Config"]
    end
```

## 2. Metrics Collected

All 5 Core Web Vitals tracked by Google are collected:

| Metric | Full Name | Measures | Good | Poor | Unit |
|--------|-----------|----------|------|------|------|
| **LCP** | Largest Contentful Paint | Loading performance | ≤ 2500 | > 4000 | ms |
| **CLS** | Cumulative Layout Shift | Visual stability | ≤ 0.1 | > 0.25 | — |
| **FCP** | First Contentful Paint | First paint time | ≤ 1800 | > 3000 | ms |
| **TTFB** | Time to First Byte | Server response time | ≤ 800 | > 1800 | ms |
| **INP** | Interaction to Next Paint | Input responsiveness | ≤ 200 | > 500 | ms |

Each metric is assigned a `rating` by the `web-vitals` library: `good`, `needs-improvement`, or `poor`.

## 3. Frontend — Collection & Transport

**File:** `workleisure_restaurant_FE/src/utils/webVitalsLogger.js`
**Initialized in:** `workleisure_restaurant_FE/src/main.jsx`

### 3.1 Initialization

`initWebVitalsLogger()` is called once at app startup, before React renders. It registers callback handlers for all 5 metrics via the `web-vitals` library (v5.2.0).

It also fetches the tracking configuration (excluded paths) from `GET /api/metrics/web-vitals/config` and caches it in `sessionStorage` to avoid repeated fetches.

### 3.2 Batching

Metrics are queued in memory and flushed under two conditions:
* **Queue size ≥ 10** — prevents memory buildup during long SPA sessions.
* **Page visibility changes to `hidden`** — ensures metrics are captured when the user navigates away or closes the tab.

### 3.3 Transport

* **Primary:** `navigator.sendBeacon()` — designed for reliable delivery during page unload; non-blocking.
* **Fallback:** `fetch()` with `keepalive: true` — for browsers without sendBeacon support.

### 3.4 Payload Shape

```json
[
  {
    "name": "LCP",
    "value": 1234,
    "rating": "good",
    "pageLoadId": "v3-123...",
    "path": "/workspace",
    "deviceMemory": 8,
    "hardwareConcurrency": 8,
    "effectiveType": "4g",
    "downlink": 10,
    "rtt": 50,
    "screenWidth": 1920,
    "screenHeight": 1080,
    "targetElement": "div.hero-image"
  }
]
```

### 3.5 Configuration

The endpoint is derived from the `VITE_API_BASE_URL` environment variable:

```env
# .env (frontend)
VITE_API_BASE_URL=https://restaurant-be.workleisure.in/api
```

Resulting endpoint: `https://restaurant-be.workleisure.in/api/metrics/web-vitals`

## 4. Backend — Ingestion

**Route file:** `src/routes/frontendMetrics.js`
**Controller:** `src/controllers/frontendMetricsController.js`

### `POST /api/metrics/web-vitals`

| Property | Value |
|----------|-------|
| Rate Limit | `metricsRateLimiter` (60 requests per IP per minute) |
| Auth | Optional (`optionalAuth` middleware) — captures `userId` if JWT present |
| Body | JSON array of metric objects |
| Response | `202 Accepted` (always returns immediately) |
| Mount point | Public routes — accessible without authentication |

**Processing flow:**
1. Validates body is a non-empty array.
2. Caps the payload to a maximum of 50 metrics to prevent abuse.
3. Extracts `userAgent` from request headers.
4. Extracts `userId` from decoded JWT (if present, otherwise `null`).
5. Validates each metric has `name`, `value`, `rating`, and `path`.
6. Calls `FrontendMetric.insertMany()` fire-and-forget (errors logged, not returned to client).
7. Returns `202 Accepted` immediately.

The fire-and-forget pattern ensures that metrics collection has **zero latency impact** on the user experience.

### `GET /api/metrics/web-vitals/config`
Public endpoint that returns the performance tracking configuration (excluded paths as regex strings) to the frontend logger.

## 5. Database — Storage & Retention

**Model:** `src/models/frontendMetric.js`

### Schema

| Field | Type | Details |
|-------|------|---------|
| `name` | String (enum) | `LCP`, `CLS`, `FCP`, `TTFB`, `INP` — indexed |
| `value` | Number | Raw metric value |
| `rating` | String (enum) | `good`, `needs-improvement`, `poor` |
| `path` | String | URL pathname — indexed |
| `pageLoadId`| String | Unique ID per page load — indexed |
| `userAgent` | String | Browser user-agent (nullable) |
| `userId` | ObjectId (ref: User) | Authenticated user ID (nullable) |
| `deviceMemory`, `hardwareConcurrency` | Number | Device capabilities (nullable) |
| `effectiveType`, `downlink`, `rtt` | String/Number | Network connection details (nullable) |
| `screenWidth`, `screenHeight` | Number | Viewport dimensions (nullable) |
| `targetElement` | String | Element that triggered the metric (nullable) |
| `createdAt` | Date | Auto-set by Mongoose timestamps |

### Indexes

| Index | Purpose |
|-------|---------|
| `{ name: 1 }` | Fast filtering/grouping by metric type |
| `{ path: 1 }` | Fast filtering/grouping by page |
| `{ createdAt: 1, name: 1 }` | Compound index for admin aggregation queries |
| `{ createdAt: 1 }` (TTL: 30 days) | Auto-deletes old documents after 30 days |

### Data Retention

Documents are automatically purged after **30 days** via the MongoDB TTL index. No manual cleanup is needed.

## 6. Admin API — Aggregation Endpoints

**Controller:** `src/controllers/adminPerformanceController.js`
**Routes:** `src/routes/admin.js`

All endpoints require **admin authorization** (`authorize(['admin'])`).

### 6.1 `GET /api/admin/performance/web-vitals/summary`

Returns P75 values and rating distribution for each metric type.

**Query params:** `startDate` (ISO string), `endDate` (ISO string) — both optional.

### 6.2 `GET /api/admin/performance/web-vitals/paths`

Returns pages ranked by worst performance (highest percentage of "poor" ratings). Limited to top 50 worst paths.

**Query params:** `startDate`, `endDate` — optional.

### 6.3 `GET /api/admin/performance/web-vitals/critical-paths`

Returns P75 metrics specifically for pre-defined critical business paths.

**Tracked paths:**

| Label | Regex |
|-------|-------|
| Landing Page | `^/$` |
| Workspace Listing | `^/workspace$` |
| Workspace Details | `^/workspace/.+` |
| Booking Action | `.*booking.*` |

### 6.4 `GET /api/admin/performance/web-vitals/raw`

Returns raw individual web vitals collection points with pagination. Used for the detailed data view.

**Query params:** `startDate`, `endDate`, `page`, `limit`

### 6.5 Configuration Management

*   `GET /api/admin/performance/config`: Get tracking rules configuration.
*   `PUT /api/admin/performance/config`: Update tracking rules (supports starts_with, exact, contains, regex).

### 6.6 Data Management

*   `DELETE /api/admin/performance/web-vitals/raw/:id`: Delete a single metric.
*   `DELETE /api/admin/performance/web-vitals/clear`: Clear multiple metrics (all or by date range).

## 7. Admin Dashboard — Visualization

**Component:** `src/features/AdminPortal/Audit/PerformanceDashboard.jsx`
**Route:** `/admin/performance` (lazy-loaded)
**Sidebar entry:** "Performance Metrics" under the Audit section

### Dashboard Sections

| Section | What It Shows |
|---------|---------------|
| **Date Range Selector** | Toggle: Last 7 Days / Last 30 Days / All Time |
| **Summary Cards** | 5 cards — one per metric — showing P75 value, color-coded rating, sample count, and trends |
| **Rating Distribution** | Stacked bar chart showing good/needs-improvement/poor split |
| **Critical Paths** | P75 values for the 4 business-critical routes with color coding |
| **Worst Paths Table** | Ranked table of URLs by poor % — columns for LCP, INP, CLS, FCP, TTFB |
| **Raw Metrics Table** | Paginated view of individual data points with network/device context |
| **Configuration Panel** | UI to manage excluded paths/rules for the frontend tracker |

### Color Coding

* 🟢 **Green** (`#10b981`) — Good (within threshold)
* 🟡 **Amber** (`#f59e0b`) — Needs improvement (between thresholds)
* 🔴 **Red** (`#ef4444`) — Poor (above threshold)

## 8. Stress Test Correlation

**File:** `src/scripts/stress_test.js`

After completing a stress test run, the script optionally connects to MongoDB and fetches P75 Web Vitals from the last hour. This allows correlating synthetic API load test latencies with real user experience metrics.

**Requires:** `MONGODB_URI` set in the backend `.env` file.

## 9. Files Reference

| File | Repo | Purpose |
|------|------|---------|
| `src/utils/webVitalsLogger.js` | FE | Metric collection & transport |
| `src/main.jsx` | FE | Logger initialization |
| `src/store/services/adminApi.js` | FE | RTK Query hooks for admin endpoints |
| `src/features/AdminPortal/Audit/PerformanceDashboard.jsx` | FE | Admin visualization dashboard |
| `src/components/Sidebar.jsx` | FE | Sidebar navigation entry |
| `src/models/frontendMetric.js` | BE | Mongoose schema & indexes |
| `src/models/performanceConfig.js` | BE | Config schema for tracker rules |
| `src/routes/frontendMetrics.js` | BE | Public ingestion route |
| `src/controllers/frontendMetricsController.js` | BE | Ingestion controller |
| `src/controllers/adminPerformanceController.js` | BE | Admin aggregation & management endpoints |
| `src/routes/admin.js` | BE | Admin route mounting |
| `src/scripts/stress_test.js` | BE | Post-test Web Vitals correlation |

## 10. Data Flow Summary

```
User visits page
    ↓
Browser measures CWV (LCP, CLS, FCP, TTFB, INP)
    ↓
web-vitals library fires callbacks with { name, value, rating, device/network stats }
    ↓
Queued in webVitalsLogger (path added from window.location)
    ↓
Flushed via sendBeacon → POST /api/metrics/web-vitals
    ↓
Backend validates, caps at 50, attaches userAgent + userId (optional)
    ↓
FrontendMetric.insertMany() → MongoDB (fire-and-forget)
    ↓
Auto-deleted after 30 days (TTL index)
    ↓
Admin queries P75 / distribution / worst-paths via /api/admin/performance/*
    ↓
PerformanceDashboard renders summary cards, charts, and tables
```
