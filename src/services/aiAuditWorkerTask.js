/* global AbortController */
const ort = require('onnxruntime-node');
const sharp = require('sharp');
const fetch = require('node-fetch');
const path = require('path');
const aiAuditRules = require('../config/aiAuditRules.json');

const MODEL_PATH = path.join(__dirname, '../../yolov8n.onnx');
const CLASSES = [
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'airplane',
  'bus',
  'train',
  'truck',
  'boat',
  'traffic light',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'bird',
  'cat',
  'dog',
  'horse',
  'sheep',
  'cow',
  'elephant',
  'bear',
  'zebra',
  'giraffe',
  'backpack',
  'umbrella',
  'handbag',
  'tie',
  'suitcase',
  'frisbee',
  'skis',
  'snowboard',
  'sports ball',
  'kite',
  'baseball bat',
  'baseball glove',
  'skateboard',
  'surfboard',
  'tennis racket',
  'bottle',
  'wine glass',
  'cup',
  'fork',
  'knife',
  'spoon',
  'bowl',
  'banana',
  'apple',
  'sandwich',
  'orange',
  'broccoli',
  'carrot',
  'hot dog',
  'pizza',
  'donut',
  'cake',
  'chair',
  'couch',
  'potted plant',
  'bed',
  'dining table',
  'toilet',
  'tv',
  'laptop',
  'mouse',
  'remote',
  'keyboard',
  'cell phone',
  'microwave',
  'oven',
  'toaster',
  'sink',
  'refrigerator',
  'book',
  'clock',
  'vase',
  'scissors',
  'teddy bear',
  'hair drier',
  'toothbrush',
];

let session = null;

/**
 * Handle input from the parent process via IPC (Inter-Process Communication)
 */
process.on('message', async (data) => {
  const { id, imageUrl, targetType } = data;
  console.log(`[AI CHILD] Processing image ${imageUrl} for target ${targetType} (ID: ${id})`);

  try {
    const result = await run(imageUrl, targetType);
    process.send({ id, success: true, ...result });
  } catch (error) {
    console.error(`[AI CHILD] Task failed for request ${id}:`, error.message);
    process.send({ id, success: false, error: error.message });
  }
});

async function run(imageUrl, targetType) {
  // 1. Load Model (Lazy)
  if (!session) {
    session = await ort.InferenceSession.create(MODEL_PATH);
  }

  // 2. Fetch and Preprocess
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s fetch timeout

  const response = await fetch(imageUrl, { signal: controller.signal });
  clearTimeout(timeoutId);
  const buffer = await response.buffer();

  const { data } = await sharp(buffer)
    .resize(640, 640, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const float32Data = new Float32Array(3 * 640 * 640);
  for (let i = 0; i < 640 * 640; i++) {
    float32Data[i] = data[i * 3] / 255.0;
    float32Data[i + 640 * 640] = data[i * 3 + 1] / 255.0;
    float32Data[i + 2 * 640 * 640] = data[i * 3 + 2] / 255.0;
  }

  const inputTensor = new ort.Tensor('float32', float32Data, [1, 3, 640, 640]);

  // 3. Inference
  const outputs = await session.run({ images: inputTensor });
  const output = Object.values(outputs)[0];

  // 4. Decode
  const detections = decodeOutput(output);

  // 5. Heuristic Score
  return calculateHeuristicScore(detections, targetType);
}

function decodeOutput(output, confidenceThreshold = 0.25) {
  const [batch, dims, num_anchors] = output.dims;
  const data = output.data;
  const detections = [];
  for (let i = 0; i < num_anchors; i++) {
    let maxScore = 0;
    let classId = -1;
    for (let j = 4; j < dims; j++) {
      const score = data[j * num_anchors + i];
      if (score > maxScore) {
        maxScore = score;
        classId = j - 4;
      }
    }
    if (maxScore > confidenceThreshold) {
      const x = data[0 * num_anchors + i];
      const y = data[1 * num_anchors + i];
      const w = data[2 * num_anchors + i];
      const h = data[3 * num_anchors + i];
      detections.push({
        label: CLASSES[classId],
        confidence: maxScore,
        center: [x, y],
        areaRatio: (w * h) / (640 * 640),
        yCenterNorm: y / 640,
      });
    }
  }
  return detections;
}

function calculateHeuristicScore(detections, targetType) {
  const amenityRule = aiAuditRules.amenities.find(
    (a) => a.name.toLowerCase() === targetType.toLowerCase(),
  );

  // IF NO RULE IS FOUND, MARK AS UNCERTAIN
  if (!amenityRule) {
    console.log(`[AI CHILD] No specific rule for ${targetType}. Marking as Uncertain.`);
    return {
      isVerified: false,
      confidenceScore: 0,
      status: 'Uncertain',
      reasoning: `No specific logic-based rule defined for ${targetType}. Manual verification required.`,
      detections,
    };
  }

  const reasoning = [];
  let score = 0;

  // Weighted Proxy Scoring
  let proxyContribution = 0;
  let penaltyTotal = 0;
  amenityRule.proxies.forEach((proxy) => {
    const matches = detections.filter((d) => d.label === proxy.label);
    if (matches.length > 0) {
      const bestConf = Math.max(...matches.map((d) => d.confidence));
      proxyContribution += bestConf * proxy.weight;
      reasoning.push(`Found ${proxy.label} (${bestConf.toFixed(2)})`);
    } else if (proxy.is_required) {
      penaltyTotal += proxy.missing_penalty || 0.25;
      reasoning.push(`Missing ${proxy.label}`);
    }
  });
  score = Math.max(0, proxyContribution - penaltyTotal);

  // Incompatibility
  if (aiAuditRules.meta_rules) {
    aiAuditRules.meta_rules.forEach((meta) => {
      if (
        detections.some((d) => d.label === meta.pair[0]) &&
        detections.some((d) => d.label === meta.pair[1])
      ) {
        score = 0;
        reasoning.push(`REJECT: ${meta.description}`);
      }
    });
  }

  score = Math.min(1.0, Math.max(0, score));
  const approveThreshold = amenityRule.approve_threshold || aiAuditRules.thresholds.approve;
  const reviewThreshold = amenityRule.review_threshold || aiAuditRules.thresholds.review;

  let status = 'Rejected';
  if (score >= approveThreshold) status = 'Approved';
  else if (score >= reviewThreshold) status = 'Review';

  // IF THE SCORE IS 0 AND NO PENALTIES APPLIED, WE JUST DON'T KNOW
  if (score === 0 && penaltyTotal === 0 && proxyContribution === 0) {
    status = 'Uncertain';
    reasoning.push('No relevant visual markers found. Marking as Uncertain.');
  }

  const finalReasoning =
    reasoning.length > 0
      ? reasoning.join('. ')
      : 'No specific visual markers identified by the system.';

  return {
    isVerified: score >= approveThreshold,
    confidenceScore: score,
    status,
    reasoning: finalReasoning,
    detections,
  };
}
