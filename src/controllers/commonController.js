const Enquiry = require('../models/enquirySchema');
const Lead = require('../models/lead');
const User = require('../models/user');
const EmailSuppression = require('../models/emailSuppression');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const logger = require('../utils/logger');

const addEnquiry = asyncErrorHandler(async (req, res) => {
  const { firstName, lastName, email, phoneNumber, message } = req.body;

  if (!firstName || !email || !phoneNumber || !message) {
    return error(res, 400, 'firstName, email, phoneNumber and message are required');
  }

  // 1. Save to legacy Enquiry collection (backward compat)
  const newEnquiry = new Enquiry({
    firstName,
    lastName,
    email,
    phoneNumber,
    message,
  });
  const saved = await newEnquiry.save();

  // 2. Also upsert into the unified Lead collection so CRM dashboard sees it
  try {
    const normalizedEmail = String(email).trim().toLowerCase();
    const existingLead = await Lead.findOne({ email: normalizedEmail });

    if (!existingLead) {
      await Lead.create({
        name: [firstName, lastName].filter(Boolean).join(' ').trim() || firstName,
        email: normalizedEmail,
        phone: phoneNumber || null,
        status: 'New',
        source: 'Contact Us',
        sourceType: 'contact_us',
        notes: message || null,
        lastActivity: new Date(),
        activities: [
          {
            type: 'system',
            text: 'Lead submitted via the Contact Us form.',
            actor: 'system',
            date: new Date(),
          },
        ],
      });
    }
  } catch (leadErr) {
    // Non-fatal — log and continue. The enquiry is already saved.
    logger.error('[addEnquiry] Failed to create Lead from enquiry:', leadErr);
  }

  return success(res, 201, 'Enquiry created successfully', { enquiry: saved });
});


/**
 * @description One-click unsubscribe for SES compliance
 */
const unsubscribe = asyncErrorHandler(async (req, res) => {
  const { email } = req.query;

  if (!email) {
    return res.status(400).send('Email is required for unsubscription.');
  }

  const normalizedEmail = email.toLowerCase();

  const updatedUser = await User.findOneAndUpdate(
    { email: normalizedEmail },
    { 'notificationPreferences.receiveEmailNotifications': false },
    { new: true },
  );

  if (!updatedUser) {
    return res.status(404).send('User not found.');
  }

  // Also add to EmailSuppression list to ensure system-level emails also honor the opt-out
  try {
    await EmailSuppression.suppressEmail(normalizedEmail, 'unsubscribe', {
      source: 'web_unsubscribe',
      userId: updatedUser._id,
    });
  } catch (suppressionErr) {
    // Log but don't fail the unsubscribe request if DB write fails
    logger.error(`[UNSUBSCRIBE] Failed to suppress ${normalizedEmail}:`, suppressionErr);
  }

  // Return a simple HTML page confirming the unsubscription
  res.send(`
    <html>
      <body style="font-family: sans-serif; text-align: center; padding-top: 50px;">
        <h1>Unsubscribed Successfully</h1>
        <p>You have been removed from our marketing list.</p>
        <p>You can close this window now.</p>
      </body>
    </html>
  `);
});

module.exports = {
  addEnquiry,
  unsubscribe,
};
