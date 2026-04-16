const jwt = require('jsonwebtoken');
const User = require('../models/user');
const logger = require('../utils/logger');
const { sendEmail } = require('../helper/emailService');

const BATCH = 250;

/**
 * Nudges users who registered but never verified their email (throttled per user).
 */
const runVerificationReminder = async () => {
  try {
    const now = Date.now();
    const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const dayOld = new Date(now - 24 * 60 * 60 * 1000);

    const users = await User.find({
      isVerified: { $ne: true },
      isDeleted: { $ne: true },
      isBlocked: { $ne: true },
      email: { $exists: true, $nin: [null, ''] },
      createdAt: { $lt: dayOld },
      $or: [
        { lastVerificationReminderSentAt: null },
        { lastVerificationReminderSentAt: { $lt: weekAgo } },
      ],
    })
      .limit(BATCH)
      .select('name email');

    let sent = 0;
    const frontendBaseUrl = (process.env.FRONTEND_URL || 'https://workleisure.in').replace(
      /\/$/,
      '',
    );

    for (const user of users) {
      try {
        const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET, {
          expiresIn: '7d',
        });
        const verificationLink = `${frontendBaseUrl}/verify-email/${token}`;
        await sendEmail(
          user.email,
          'Please verify your Workleisure email',
          'email_verification',
          {
            verificationLink,
            logo: process.env.LOGO_URL,
            roundLogo: process.env.ROUND_LOGO,
            name: user.name,
          },
          { isTransactional: true },
        );
        await User.updateOne(
          { _id: user._id },
          { $set: { lastVerificationReminderSentAt: new Date() } },
        );
        sent += 1;
      } catch (err) {
        logger.error(`[VerificationReminder] Failed for user ${user._id}:`, err);
      }
    }

    if (sent > 0) {
      logger.info(`[VerificationReminder] Sent ${sent} verification reminder(s).`);
    }
    return sent;
  } catch (err) {
    logger.error('[VerificationReminder] Cron error:', err);
    throw err;
  }
};

module.exports = { runVerificationReminder };
