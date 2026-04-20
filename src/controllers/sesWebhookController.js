const EmailSuppression = require('../models/emailSuppression');
const logger = require('../utils/logger');

/**
 * Handles SES bounce/complaint notifications delivered via Amazon SNS.
 *
 * Setup instructions:
 * 1. Create per-environment SNS topics in ap-south-1:
 *    - `ses-bounces-dev`, `ses-complaints-dev`
 *    - `ses-bounces-stage`, `ses-complaints-stage`
 *    - `ses-bounces-prod`, `ses-complaints-prod`
 * 2. In SES Console → Configuration Sets (wl-ses-{env}),
 *    add SNS destinations for Bounce and Complaint events.
 * 3. Subscribe this endpoint as an HTTPS subscriber to both topics:
 *    DEV:   POST https://devbe.workleisure.in/api/webhooks/ses-notifications
 *    STAGE: POST https://stagebe.workleisure.in/api/webhooks/ses-notifications
 *    PROD:  POST https://restaurant-be.workleisure.in/api/webhooks/ses-notifications
 * 4. When AWS sends the SubscriptionConfirmation, this handler auto-confirms it.
 *
 * SNS Message Types:
 *   - SubscriptionConfirmation → auto-confirm
 *   - Notification → process bounce/complaint
 */

const axios = require('axios');
const MessageValidator = require('sns-validator');
const validator = new MessageValidator();

/**
 * POST /api/webhooks/ses-notifications
 * Receives SNS messages for SES bounces and complaints.
 */
const handleSESNotification = async (req, res) => {
  try {
    // SNS sends Content-Type: text/plain, so body may be a string
    let snsMessage;
    if (typeof req.body === 'string') {
      snsMessage = JSON.parse(req.body);
    } else {
      snsMessage = req.body;
    }

    // Validate the SNS message signature
    try {
      await new Promise((resolve, reject) => {
        validator.validate(snsMessage, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    } catch (valErr) {
      logger.error('[SES Webhook] SNS signature validation failed:', valErr);
      return res.status(400).json({ success: false, message: 'Invalid SNS signature' });
    }

    const messageType = req.headers['x-amz-sns-message-type'];

    // ------- 1. Handle SubscriptionConfirmation -------
    if (messageType === 'SubscriptionConfirmation') {
      const subscribeUrl = snsMessage.SubscribeURL;
      logger.info(`[SES Webhook] Confirming SNS subscription: ${subscribeUrl}`);

      // Auto-confirm by visiting the SubscribeURL
      await axios.get(subscribeUrl);
      logger.info('[SES Webhook] SNS subscription confirmed successfully');
      return res.status(200).json({ success: true, message: 'Subscription confirmed' });
    }

    // ------- 2. Handle Notification -------
    if (messageType === 'Notification') {
      let notification;
      try {
        notification =
          typeof snsMessage.Message === 'string'
            ? JSON.parse(snsMessage.Message)
            : snsMessage.Message;
      } catch (parseErr) {
        logger.error('[SES Webhook] Failed to parse SNS Message body:', parseErr);
        return res.status(400).json({ success: false, message: 'Invalid message format' });
      }

      // SES old feedback notifications use 'notificationType', while modern Event Destinations use 'eventType'
      const notificationType = notification.notificationType || notification.eventType;

      if (notificationType === 'Bounce') {
        await handleBounce(notification, snsMessage.MessageId);
      } else if (notificationType === 'Complaint') {
        await handleComplaint(notification, snsMessage.MessageId);
      } else {
        logger.info(`[SES Webhook] Ignoring notification type: ${notificationType}`);
      }

      return res.status(200).json({ success: true, message: 'Notification processed' });
    }

    // ------- 3. Unknown message type -------
    logger.warn(`[SES Webhook] Unknown SNS message type: ${messageType}`);
    return res.status(200).json({ success: true, message: 'Ignored' });
  } catch (error) {
    logger.error('[SES Webhook] Error processing SES notification:', error);
    // Always return 200 to prevent SNS retries on our processing errors
    return res.status(200).json({ success: false, message: 'Processing error' });
  }
};

/**
 * Process a bounce notification from SES.
 * Only suppress on PERMANENT bounces. Transient bounces are logged but not suppressed
 * (they may succeed on retry — e.g., mailbox full).
 */
const handleBounce = async (notification, snsMessageId) => {
  const bounce = notification.bounce;
  const bounceType = bounce.bounceType; // 'Permanent' | 'Transient' | 'Undetermined'
  const bounceSubType = bounce.bounceSubType; // 'General', 'NoEmail', 'Suppressed', etc.

  logger.warn(
    `[SES Webhook] Bounce received: type=${bounceType}, subType=${bounceSubType}, ` +
      `recipients=${bounce.bouncedRecipients?.length || 0}`,
  );

  // Only suppress permanent bounces — transient bounces (mailbox full, etc.) may succeed later
  if (bounceType === 'Permanent') {
    const recipients = bounce.bouncedRecipients || [];
    for (const recipient of recipients) {
      const email = recipient.emailAddress;
      if (!email) continue;

      try {
        await EmailSuppression.suppressEmail(email, 'bounce', {
          bounceType,
          bounceSubType,
          snsMessageId,
          source: notification.mail?.source || null,
          rawNotification: {
            bounceType,
            bounceSubType,
            diagnosticCode: recipient.diagnosticCode || null,
            action: recipient.action || null,
            status: recipient.status || null,
            timestamp: bounce.timestamp,
          },
        });
        logger.info(`[SES Webhook] Suppressed bounced email: ${email}`);
      } catch (err) {
        logger.error(`[SES Webhook] Failed to suppress ${email}:`, err);
      }
    }
  } else {
    // Log transient bounces for monitoring but don't suppress
    const emails = (bounce.bouncedRecipients || []).map((r) => r.emailAddress).join(', ');
    logger.info(`[SES Webhook] Transient bounce (not suppressed): ${emails}`);
  }
};

/**
 * Process a complaint notification from SES.
 * ALL complaints result in suppression — users who report spam must never receive another email.
 */
const handleComplaint = async (notification, snsMessageId) => {
  const complaint = notification.complaint;
  const feedbackType = complaint.complaintFeedbackType || 'unknown';

  logger.warn(
    `[SES Webhook] Complaint received: feedbackType=${feedbackType}, ` +
      `recipients=${complaint.complainedRecipients?.length || 0}`,
  );

  const recipients = complaint.complainedRecipients || [];
  for (const recipient of recipients) {
    const email = recipient.emailAddress;
    if (!email) continue;

    try {
      await EmailSuppression.suppressEmail(email, 'complaint', {
        complaintFeedbackType: feedbackType,
        snsMessageId,
        source: notification.mail?.source || null,
        rawNotification: {
          complaintFeedbackType: feedbackType,
          timestamp: complaint.timestamp,
          arrivalDate: complaint.arrivalDate || null,
        },
      });
      logger.info(`[SES Webhook] Suppressed complained email: ${email}`);
    } catch (err) {
      logger.error(`[SES Webhook] Failed to suppress ${email}:`, err);
    }
  }
};

module.exports = {
  handleSESNotification,
};
