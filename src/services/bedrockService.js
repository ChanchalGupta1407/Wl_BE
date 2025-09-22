import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";

const client = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

export const invokeBedrockImageAnalysis = async (imageUrl, modelId, verificationContext = {}) => {
  const contextType = verificationContext.type || "item";
  const contextTitle = verificationContext.title || "this image";
  const prompt = `Analyze this image. It is an image of a ${contextType} titled "${contextTitle}". Please verify if the image accurately represents a ${contextType} and if it contains any inappropriate or unsafe content. Respond with 'VERIFIED' if it passes, and 'REJECTED' with a reason if it fails.`;

  if (modelId.includes('claude')) {
    const payload = JSON.stringify({
      anthropic_version: "bedrock-2023-05-31",
      max_tokens: 500,
      temperature: 0.3,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: (await convertUrlToBase64(imageUrl)).mediaType,
                data: (await convertUrlToBase64(imageUrl)).base64
              }
            },
            {
              type: "text",
              text: prompt
            }
          ]
        }
      ]
    });

    const command = new InvokeModelCommand({
      contentType: "application/json",
      body: payload,
      modelId,
    });

    try {
      const response = await client.send(command);
      const result = JSON.parse(new TextDecoder().decode(response.body));

      let isVerified = false;
      let verificationDetails = { rawResponse: result };

      const modelOutput = result.content?.[0]?.text?.toUpperCase() || "";

      if (modelOutput.includes("VERIFIED")) {
        isVerified = true;
      } else if (modelOutput.includes("REJECTED")) {
        isVerified = false;
        verificationDetails.reason = modelOutput;
      } else {
        isVerified = false;
        verificationDetails.reason = "Ambiguous model response";
      }

      return { isVerified, verificationDetails };
    } catch (error) {
      console.error("Error invoking Bedrock model:", error);
      return {
        isVerified: false,
        verificationDetails: {
          error: error.message,
          status: "failed_bedrock_analysis",
        },
      };
    }
  }
};

async function convertUrlToBase64(imageUrl) {
  try {
    const response = await fetch(imageUrl);
    const buffer = await response.arrayBuffer();
    const base64 = Buffer.from(buffer).toString('base64');
    
    const contentType = response.headers.get('content-type');
    let mediaType = 'image/jpeg'; 
    
    if (contentType) {
      mediaType = contentType;
    } else {
      const url = imageUrl.toLowerCase();
      if (url.includes('.png')) mediaType = 'image/png';
      else if (url.includes('.gif')) mediaType = 'image/gif';
      else if (url.includes('.webp')) mediaType = 'image/webp';
      else if (url.includes('.jpg') || url.includes('.jpeg')) mediaType = 'image/jpeg';
    }
    
    return { base64, mediaType };
  } catch (error) {
    throw new Error(`Failed to convert image URL to base64: ${error.message}`);
  }
}