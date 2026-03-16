// bedrockClient.js
const { BedrockRuntimeClient, InvokeModelCommand } = require('@aws-sdk/client-bedrock-runtime');
const fetch = require('node-fetch');
const client = new BedrockRuntimeClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const fetchImageAsBase64 = async (imageUrl) => {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    return { base64, mimeType: contentType };
  } catch (err) {
    throw new Error(`Error fetching image: ${err.message}`);
  }
};

exports.invokeBedrockImageAnalysis = async (imageUrl, modelId, verificationContext = {}) => {
  const contextType = verificationContext.type || 'item';
  const contextTitle = verificationContext.title || 'this image';
  const extraInstructions = verificationContext.extraInstructions || '';

  try {
    const { base64, mimeType } = await fetchImageAsBase64(imageUrl);

    const prompt = `Analyze this image of a ${contextType} titled "${contextTitle}".
${extraInstructions}
You must treat legitimate representations of the ${contextType} (including common equipment used to deliver it — e.g. routers, modems, Wi-Fi access points for Free Wi-Fi) as VERIFIED if they clearly relate to this amenity.
Assume your role as Workleisure support staff tasked with verifying images submitted by users for compliance with our platform standards. Your response should be formal with clear steps to follow.
Check for:
1. Content appropriateness (no unsafe or unrelated content)
2. Image quality and clarity, but also not overly staged or artificial
3. Relevance to the specified ${contextType} or its typical equipment
4. If the contextType is "spaceType", ensure the image clearly represents a physical space (e.g., office, co-working area, meeting room, outdoor area). If its an "spaceType" like parking it should not be illegal or unsafe.

Respond strictly with either:
- "VERIFIED" if it clearly shows the ${contextType} or its typical equipment, or
- "REJECTED: <specific reason>" if it is unrelated, inappropriate, or unclear.

At the end, append a short reason why it was verified or rejected.`;

    const payload = {
      schemaVersion: 'messages-v1',
      messages: [
        {
          role: 'user',
          content: [
            { text: prompt },
            {
              image: {
                format: mimeType.split('/')[1],
                source: { bytes: base64 },
              },
            },
          ],
        },
      ],
      inferenceConfig: {
        maxTokens: 500,
        temperature: 0.4,
      },
    };

    const command = new InvokeModelCommand({
      modelId,
      body: JSON.stringify(payload),
      contentType: 'application/json',
      accept: 'application/json',
    });

    const response = await client.send(command);
    const raw = new TextDecoder().decode(response.body);
    const result = JSON.parse(raw);

    const modelOutput = result?.output?.message?.content?.[0]?.text || result?.outputText || '';

    let isVerified = false;
    const upperCaseOutput = modelOutput.toUpperCase().trim();

    // Handle bolded and leading "VERIFIED" which Nova often returns
    if (upperCaseOutput.startsWith('VERIFIED') || upperCaseOutput.startsWith('**VERIFIED**')) {
      isVerified = true;
    } else if (upperCaseOutput.includes('VERIFIED') && !upperCaseOutput.includes('NOT VERIFIED')) {
      isVerified = true;
    } else if (upperCaseOutput.includes('REJECTED')) {
      isVerified = false;
    } else {
      isVerified = false;
    }

    return {
      isVerified,
      verificationResults: {
        rawResponse: result,
        prompt: prompt,
        imageUrl: imageUrl,
        reason: modelOutput || 'No response from Bedrock', 
      },
    };
  } catch (error) {
    return {
      isVerified: false,
      verificationResults: {
        error: error.message,
        status: 'failed_bedrock_analysis',
        prompt: `Analysis of ${contextType} titled "${contextTitle}"`,
        imageUrl: imageUrl,
      },
    };
  }
};
