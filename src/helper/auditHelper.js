const axios = require("axios");
const sharp = require("sharp");
const pdfParse = require("pdf-parse");
const onnx = require("onnxruntime-node"); // ONNX model loading for YOLO

// Amenities and space types predefined mappings
const amenities = {
  WiFi: new Set(["wifi", "router", "laptop", "wifi symbol"]),
  Parking: new Set(["car", "parking sign", "parking lot"]),
  Restrooms: new Set(["restroom sign", "restroom door", "male symbol", "female symbol"]),
  Outdoor_Seating: new Set(["outdoor table", "umbrella", "patio"]),
  Handicap_Accessibility: new Set(["ramp", "wide door", "handicap symbol"]),
  Power_Outlets: new Set(["power outlet", "charging outlet"]),
  Charging_Stations: new Set(["charging station", "usb port"]),
};

const spaceTypes = {
  Bar: new Set(["bar counter", "alcohol bottles", "high stools"]),
  Coffee: new Set(["coffee cup", "coffee machine", "espresso"]),
  Live_Music: new Set(["stage", "musical instruments", "microphone"]),
  Television_Sports_Viewing: new Set(["tv", "screen", "projector"]),
  Pet_Friendly: new Set(["water bowl", "pet", "pet sign"]),
};

// Load YOLO ONNX model using onnxruntime-node
let session = null;
async function loadModel(modelPath = "yolov8n.onnx") {
  if (!session) {
    try {
      session = await onnx.InferenceSession.create(modelPath);
      console.log("YOLO model loaded successfully.");
    } catch (error) {
      console.error("Failed to load YOLO model:", error.message);
    }
  }
}

// Fetch and decode the image from the URL
async function fetchImage(url) {
  try {
    const response = await axios.get(url, { responseType: "arraybuffer" });
    return await sharp(response.data).toBuffer();
  } catch (error) {
    console.error(`Failed to fetch image from ${url}:`, error.message);
    return null; // Return null if there’s an error
  }
}

// Analyze the image using YOLO
async function analyzeImage(imgBuffer) {
  await loadModel();
  if (!imgBuffer || !session) return { labels: [], scores: [] };

  try {
    const tensor = new onnx.Tensor(
      "uint8",
      new Uint8Array(imgBuffer),
      [1, 3, 640, 640] // Adjust this shape based on your model input
    );

    const feeds = { input: tensor }; // The 'input' should match the name of your input node in the model
    const output = await session.run(feeds);

    const detectedLabels = output.output[0].data; // Adjust the indexing based on your model output
    const confidenceScores = output.output[1].data; // Adjust the indexing based on your model output

    return { labels: detectedLabels, scores: confidenceScores };
  } catch (error) {
    console.error("Error analyzing image:", error.message);
    return { labels: [], scores: [] }; // Return empty arrays on failure
  }
}

// Analyze detected objects against visual cues
function analyzeResults(detectedLabels, confidenceScores, visualCues) {
  const dynamicThresholds = getDynamicThresholds();
  const matchedCues = [];

  for (let i = 0; i < detectedLabels.length; i++) {
    const label = detectedLabels[i];
    const score = confidenceScores[i];
    if (score > dynamicThresholds[label] && visualCues.has(label)) {
      matchedCues.push(label);
    }
  }

  const clarity = Math.min(5, matchedCues.length);
  const status = clarity >= 3 ? "APPROVED" : "REJECTED";
  return { matchedCues, clarity, status };
}

// Dynamic thresholds for detection
function getDynamicThresholds() {
  return {
    wifi: 0.6,
    coffee: 0.4,
    car: 0.5,
    router: 0.7,
    laptop: 0.6,
    tv: 0.5,
    projector: 0.5,
    stage: 0.5,
    microphone: 0.4,
    charging_outlet: 0.6,
    usb_port: 0.6,
    restroom_sign: 0.5,
    handicap_symbol: 0.6,
    bar_counter: 0.5,
    alcohol_bottles: 0.6,
    high_stools: 0.4,
    umbrella: 0.5,
    outdoor_table: 0.5,
    parking_sign: 0.6,
    restroom_door: 0.5,
    water_bowl: 0.5,
    pet_sign: 0.6,
  };
}

// Extract GST from a PDF certificate
async function extractGstFromPdf(pdfBuffer) {
  try {
    const data = await pdfParse(pdfBuffer);
    const gstRegex = /\d{2}[A-Z]{5}\d{4}[A-Z]\d[Z]\d/;
    const match = gstRegex.exec(data.text);
    return match ? match[0] : null;
  } catch (error) {
    console.error("Failed to extract text from GST certificate:", error.message);
    return null; // Return null if extraction fails
  }
}

// Validate the GST format using regex
function validateGstFormat(gstNumber) {
  const gstRegex = /^\d{2}[A-Z]{5}\d{4}[A-Z]\d[Z]\d$/;
  return gstRegex.test(gstNumber);
}

// GST verification logic
async function verifyGst(gstNumberFromFrontend, gstCertificate) {
  const extractedGstNumber = await extractGstFromPdf(gstCertificate);
  if (!validateGstFormat(gstNumberFromFrontend)) {
    return {
      gst_no: gstNumberFromFrontend,
      gstVerificationStatus: "REJECTED",
      statusReason: "Provided GST number format is invalid.",
    };
  }

  if (!extractedGstNumber) {
    return {
      gst_no: gstNumberFromFrontend,
      gstVerificationStatus: "REJECTED",
      statusReason: "Failed to extract GST number from the certificate.",
      pdf_url: gstCertificate,
    };
  }

  if (extractedGstNumber === gstNumberFromFrontend) {
    return {
      gst_no: gstNumberFromFrontend,
      gstVerificationStatus: "VERIFIED",
      statusReason: "GST number matches the provided certificate.",
      pdf_url: gstCertificate,
    };
  }

  return {
    gst_no: gstNumberFromFrontend,
    gstVerificationStatus: "REJECTED",
    statusReason: `Extracted GST number (${extractedGstNumber}) does not match the provided GST.`,
    pdf_url: gstCertificate,
  };
}

// Main audit processing logic
const processAudit = async function (requestData) {
  const { restaurant_id, gst_details, amenity_details, space_details } = requestData;

  const auditResponse = {
    restaurant_id,
    gst_verification: await verifyGst(
      gst_details.gst_number,
      gst_details.gst_certificate
    ),
    verifiedAmenities: [],
    verifiedSpaceType: [],
  };

  // Process amenities
  for (const amenity of amenity_details) {
    const img = await fetchImage(amenity.image_url);
    const { labels, scores } = await analyzeImage(img);
    const { matchedCues, clarity, status } = analyzeResults(
      labels,
      scores,
      amenities[amenity.name]
    );

    auditResponse.verifiedAmenities.push({
      name: amenity.name,
      id: amenity.id,
      image_url: amenity.image_url,
      identified_object: matchedCues,
      clarity,
      status,
      description:
        matchedCues.length > 0
          ? `${matchedCues.join(", ")} detected, confirming ${amenity.name.toLowerCase()} availability.`
          : `No relevant visual cues detected for ${amenity.name.toLowerCase()}.`,
    });
  }

  // Process space types
  for (const space of space_details) {
    const img = await fetchImage(space.image_url);
    const { labels, scores } = await analyzeImage(img);
    const { matchedCues, clarity, status } = analyzeResults(
      labels,
      scores,
      spaceTypes[space.name]
    );

    auditResponse.verifiedSpaceType.push({
      name: space.name,
      id: space.id,
      image_url: space.image_url,
      identified_object: matchedCues,
      clarity,
      status,
      description:
        matchedCues.length > 0
          ? `${matchedCues.join(", ")} detected, confirming ${space.name.toLowerCase()} availability.`
          : `No relevant visual cues detected for ${space.name.toLowerCase()}.`,
    });
  }

  return auditResponse;
};

module.exports = { processAudit };
