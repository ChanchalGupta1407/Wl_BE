const { RecaptchaEnterpriseServiceClient } = require("@google-cloud/recaptcha-enterprise");

// Simple validation middleware (customize as needed)
const recaptchaValidationRules = (req, res, next) => {
  if (!req.body.recaptchaToken) {
    return res.status(400).json({ message: "Missing reCAPTCHA token" });
  }
  next();
};

// reCAPTCHA verification middleware
const verifyRecaptcha = async (req, res, next) => {
  try {
    const recaptchaToken = req.body.recaptchaToken;
    const projectID = "workleisure-99818";  
    const recaptchaKey = "6LcE3BgsAAAAAPBEJivy7lGj9-Lhf8aV5ZUzxft9";
    const recaptchaAction = req.body.recaptchaAction || 'signup';

    const client = new RecaptchaEnterpriseServiceClient();
    const projectPath = client.projectPath(projectID);

    const request = {
      parent: projectPath,
      assessment: {
        event: {
          token: recaptchaToken,
          siteKey: recaptchaKey,
        },
      },
    };

    const [response] = await client.createAssessment(request);

    if (!response.tokenProperties.valid) {
      return res.status(400).json({
        message: "Invalid reCAPTCHA token",
        reason: response.tokenProperties.invalidReason,
      });
    }

    // Normalize actions for comparison
    const expectedAction = (recaptchaAction || '').toLowerCase().trim();
    const actualAction = (response.tokenProperties.action || '').toLowerCase().trim();

    if (actualAction !== expectedAction) {
      console.log(`reCAPTCHA action mismatch: expected "${expectedAction}", got "${actualAction}"`);
      return res.status(400).json({
        message: `Action mismatch: expected "${expectedAction}", got "${actualAction}"`,
      });
    }

    const score = response.riskAnalysis.score;
    if (score < 0.5) {
      return res.status(403).json({ message: "Suspicious activity detected" });
    }

    // Passed reCAPTCHA, continue
    next();
  } catch (err) {
    console.log("reCAPTCHA assessment error:", err);
    res.status(500).json({ error: "Server error" });
  }
};

module.exports = {
  recaptchaValidationRules,
  verifyRecaptcha,
};