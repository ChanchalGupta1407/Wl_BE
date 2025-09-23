// bedrockClient.js
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import fetch from "node-fetch"; // You'll need to install: npm install node-fetch

const client = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

/**
 * Fetch image from URL and convert to base64
 * @param {string} imageUrl - Public or presigned S3 URL of the image
 * @returns {Promise<{base64: string, mimeType: string}>}
 */
const fetchImageAsBase64 = async (imageUrl) => {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`);
    }
    
    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    
    // Determine MIME type from URL extension or response headers
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    
    return { base64, mimeType: contentType };
  } catch (error) {
    throw new Error(`Error fetching image: ${error.message}`);
  }
};

/**
 * Invoke Bedrock Nova Lite model to analyze an image via its URL
 * @param {string} imageUrl - Public or presigned S3 URL of the image
 * @param {string} modelId - Bedrock model ARN / inference profile
 * @param {object} verificationContext - Optional context: { type, title }
 * @returns {Promise<{isVerified: boolean, verificationDetails: object}>}
 */
export const invokeBedrockImageAnalysis = async (imageUrl, modelId, verificationContext = {}) => {
  const contextType = verificationContext.type || "item";
  const contextTitle = verificationContext.title || "this image";

  try {
    // Fetch the image and convert to base64
    const { base64, mimeType } = await fetchImageAsBase64(imageUrl);

    const prompt = `Analyze this image of a ${contextType} titled "${contextTitle}".
Please verify if the image accurately represents a ${contextType} and check for:
1. Content appropriateness (no inappropriate or unsafe content)
2. Image quality and clarity
3. Relevance to the specified ${contextType}

Respond with "VERIFIED" if it passes all checks, or "REJECTED: <specific reason>" if it fails any check.
Provide only the verification result.`;

    const payload = {
      schemaVersion: "messages-v1",
      messages: [
        {
          role: "user",
          content: [
            { 
              text: prompt 
            },
            {
              image: {
                format: mimeType.split('/')[1], // e.g., "jpeg", "png"
                source: {
                  bytes: base64
                }
              }
            }
          ],
        },
      ],
      inferenceConfig: {
        maxTokens: 500,
        temperature: 0.1,
      },
    };

    const command = new InvokeModelCommand({
      modelId, // ARN of the inference profile
      body: JSON.stringify(payload),
      contentType: "application/json",
      accept: "application/json",
    });

    const response = await client.send(command);
    const raw = new TextDecoder().decode(response.body);
    const result = JSON.parse(raw);

    const modelOutput =
      result?.output?.message?.content?.[0]?.text ||
      result?.outputText ||
      "";

    let isVerified = false;
    let verificationDetails = { 
      rawResponse: result,
      prompt: prompt, // Include the prompt in the response
      imageUrl: imageUrl // Include the image URL for reference
    };

    if (modelOutput.toUpperCase().includes("VERIFIED")) {
      isVerified = true;
    } else if (modelOutput.toUpperCase().includes("REJECTED")) {
      isVerified = false;
      verificationDetails.reason = modelOutput;
    } else {
      isVerified = false;
      verificationDetails.reason = "Ambiguous model response: " + modelOutput;
    }

    return { isVerified, verificationDetails };

  } catch (error) {
    console.error("Error invoking Nova Lite:", error);
    return {
      isVerified: false,
      verificationDetails: {
        error: error.message,
        status: "failed_bedrock_analysis",
        prompt: `Analysis of ${contextType} titled "${contextTitle}"`, // Include prompt even on error
        imageUrl: imageUrl
      },
    };
  }
};

// Alternative implementation using direct image bytes (if you already have the image data)
export const invokeBedrockImageAnalysisFromBytes = async (imageBytes, mimeType, modelId, verificationContext = {}) => {
  const contextType = verificationContext.type || "item";
  const contextTitle = verificationContext.title || "this image";

  const prompt = `Analyze this image of a ${contextType} titled "${contextTitle}".
Please verify if the image accurately represents a ${contextType} and check for:
1. Content appropriateness (no inappropriate or unsafe content)
2. Image quality and clarity
3. Relevance to the specified ${contextType}

Respond with "VERIFIED" if it passes all checks, or "REJECTED: <specific reason>" if it fails any check.
Provide only the verification result.`;

  const payload = {
    schemaVersion: "messages-v1",
    messages: [
      {
        role: "user",
        content: [
          { 
            text: prompt 
          },
          {
            image: {
              format: mimeType.split('/')[1],
              source: {
                bytes: Buffer.from(imageBytes).toString('base64')
              }
            }
          }
        ],
      },
    ],
    inferenceConfig: {
      maxTokens: 500,
      temperature: 0.1,
    },
  };

  const command = new InvokeModelCommand({
    modelId,
    body: JSON.stringify(payload),
    contentType: "application/json",
    accept: "application/json",
  });

  try {
    const response = await client.send(command);
    const raw = new TextDecoder().decode(response.body);
    const result = JSON.parse(raw);

    const modelOutput = result?.output?.message?.content?.[0]?.text || "";

    let isVerified = false;
    let verificationDetails = { 
      rawResponse: result,
      prompt: prompt
    };

    if (modelOutput.toUpperCase().includes("VERIFIED")) {
      isVerified = true;
    } else if (modelOutput.toUpperCase().includes("REJECTED")) {
      isVerified = false;
      verificationDetails.reason = modelOutput;
    } else {
      isVerified = false;
      verificationDetails.reason = "Ambiguous model response: " + modelOutput;
    }

    return { isVerified, verificationDetails };

  } catch (error) {
    console.error("Error invoking Nova Lite:", error);
    return {
      isVerified: false,
      verificationDetails: {
        error: error.message,
        status: "failed_bedrock_analysis",
        prompt: prompt
      },
    };
  }
};