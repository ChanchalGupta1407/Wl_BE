# Workleisure: AI Audit System

The AI Audit system provides automated, computer-vision-based verification of Entity amenity claims. When an Entity Manager uploads a photo for an amenity (e.g., "WiFi Router", "AC"), the system runs an on-device object detection model to score the image against predefined rules.

## 1. Architecture

The system uses a **forked child process** pattern to isolate the native ML runtime from the main Express event loop:

```
Main Process (Express)                    Child Process (Worker)
─────────────────────                    ──────────────────────
aiAuditService.js                        aiAuditWorkerTask.js
  │                                        │
  ├─ fork() ─────────────────────────────► │
  ├─ child.send({ imageUrl, type }) ─────► │
  │                                        ├─ Load YOLOv8n ONNX model
  │                                        ├─ Fetch & preprocess image (Sharp)
  │                                        ├─ Run inference (onnxruntime-node)
  │                                        ├─ Decode detections
  │                                        ├─ Apply heuristic rules
  │  ◄── process.send(result) ────────────┤
  │                                        └─ process.exit()
  └─ Return result
```

### Why Child Process?
The `onnxruntime-node` native module can cause "Module did not self-register" errors when loaded alongside other native modules. Running it in a separate process avoids this.

## 2. ML Model

- **Model:** YOLOv8n (Nano variant)
- **Format:** ONNX (`yolov8n.onnx` at project root)
- **Input:** 640×640 RGB image (resized via Sharp)
- **Output:** 80-class COCO object detections with bounding boxes and confidence scores
- **Runtime:** `onnxruntime-node`

## 3. Heuristic Scoring

Rather than directly classifying amenities, the system uses **proxy object detection** with configurable rules from `config/aiAuditRules.json`:

### Rule Structure
Each amenity has:
- **Proxies:** Objects that indicate the amenity (e.g., WiFi → laptop, router, cell phone)
- **Weights:** How much each proxy contributes to the score
- **Required flags:** Whether a proxy is mandatory
- **Missing penalty:** Score deduction for missing required proxies
- **Thresholds:** `approve_threshold` and `review_threshold`

### Scoring Logic
1. For each detected proxy object, add `confidence × weight` to the score
2. For each missing required proxy, subtract `missing_penalty` (default 0.25)
3. Apply meta-rules (incompatible object pairs → immediate rejection)
4. Clamp score to [0.0, 1.0]

### Status Outcomes
| Score | Status | Action |
| :--- | :--- | :--- |
| ≥ `approve_threshold` | **Approved** | Auto-verified |
| ≥ `review_threshold` | **Review** | Flagged for manual admin review |
| < `review_threshold` | **Rejected** | Marked as non-compliant |
| 0 (no matches) | **Uncertain** | No visual markers found, manual review required |

## 4. Timeout & Error Handling

- **Process timeout:** 20 seconds (`AUDIT_TIMEOUT_MS`)
- **Image fetch timeout:** 10 seconds
- **On any failure:** Returns `{ isVerified: false, status: "Uncertain" }` — never blocks the user flow.
- **Process lifecycle:** Child auto-exits after each task (stateless per invocation).

## 5. Integration

- **Trigger:** Called from the Entity audit workflow when amenity images are submitted.
- **Controller:** `adminAuditController.js` handles the orchestration.
- **Frontend:** `AdminAuditPage.jsx` and `AuditDetail.jsx` display AI verification results alongside manual admin review.
