
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock";

const client = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

export const invokeBedrockImageAnalysis = async (imageUrl, modelId, verificationContext = {}) => {
  // Construct a descriptive prompt using the verification context
  const contextType = verificationContext.type || "item";
  const contextTitle = verificationContext.title || "this image";
  const prompt = `Analyze this image. It is an image of a ${contextType} titled "${contextTitle}". Please verify if the image accurately represents a ${contextType} and if it contains any inappropriate or unsafe content. Respond with 'VERIFIED' if it passes, and 'REJECTED' with a reason if it fails.`;

  // Payload structure for Amazon Nova Lite/Pro
  const payload = JSON.stringify({
    "messages": [
      {
        "role": "user",
        "content": [
          {
            "image": {
              "s3Location": {
                "uri": imageUrl // Assuming imageUrl is a valid S3 URI
              }
            }
          },
          {
            "text": prompt
          }
        ]
      }
    ],
    "inferenceConfig": {
      "maxTokens": 500, // Adjust as needed
      "temperature": 0.3,
      "topP": 0.9
    }
  });

  const command = new InvokeModelCommand({
    contentType: "application/json",
    body: payload,
    modelId: modelId, // This MUST be the actual Nova Lite/Pro model ID
  });

  try {
    const response = await client.send(command);
    const result = JSON.parse(new TextDecoder().decode(response.body));

    let isVerified = false;
    let verificationDetails = { rawResponse: result };

    // Assuming the model's response contains a 'content' array with text
    const modelOutput = result.messages && result.messages[0] && result.messages[0].content && result.messages[0].content[0] && result.messages[0].content[0].text ? result.messages[0].content[0].text.toUpperCase() : '';

    if (modelOutput.includes('VERIFIED')) {
      isVerified = true;
    } else if (modelOutput.includes('REJECTED')) {
      isVerified = false;
      verificationDetails.reason = modelOutput; // Store the rejection reason
    } else {
      // If the model's response is ambiguous, default to unverified
      isVerified = false;
      verificationDetails.reason = "Ambiguous model response";
    }

    return { isVerified, verificationDetails };
  } catch (error) {
    console.error("Error invoking Bedrock model:", error);
    return { isVerified: false, verificationDetails: { error: error.message, status: "failed_bedrock_analysis" } };
  }
};
