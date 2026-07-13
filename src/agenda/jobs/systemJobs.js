const mongoose = require('mongoose');
const Booking = require('../../models/booking');
const PaymentTransaction = require('../../models/paymentTransaction');
const WalletTransaction = require('../../models/walletTransaction');
const DataArchive = require('../../models/dataArchive');
const jwt = require('jsonwebtoken');
const User = require('../../models/user');
const AgendaSettings = require('../../models/agendaSettings');
const { sendEmail } = require('../../helper/emailService');
const logger = require('../../utils/logger');

const archiveDocuments = async (Model, query, collectionName) => {
  const docs = await Model.find(query).limit(500).lean();

  if (docs.length === 0) return 0;

  const archiveEntries = docs.map((doc) => ({
    originalId: doc._id,
    collectionName,
    data: doc,
    originalCreatedAt: doc.createdAt,
    originalUpdatedAt: doc.updatedAt,
  }));

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    await DataArchive.insertMany(archiveEntries, { session });
    await Model.deleteMany({ _id: { $in: docs.map((d) => d._id) } }, { session });

    await session.commitTransaction();
    logger.info(`[Agenda] Successfully archived ${docs.length} records from ${collectionName}`);
    return docs.length;
  } catch (error) {
    await session.abortTransaction();
    logger.error(`[Agenda] Failed to archive records from ${collectionName}:`, error);
    return 0;
  } finally {
    session.endSession();
  }
};

module.exports = function (agenda) {
  agenda.define('data_archival', async (job) => {
    logger.info('[Agenda] Starting data archival process...');
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

      let totalArchived = 0;

      totalArchived += await archiveDocuments(
        PaymentTransaction,
        {
          status: { $in: ['completed', 'failed', 'refunded'] },
          createdAt: { $lt: thirtyDaysAgo },
        },
        'PaymentTransaction',
      );

      totalArchived += await archiveDocuments(
        WalletTransaction,
        {
          status: { $in: ['completed', 'failed', 'reversed'] },
          createdAt: { $lt: thirtyDaysAgo },
        },
        'WalletTransaction',
      );

      totalArchived += await archiveDocuments(
        Booking,
        {
          booking_status: { $in: ['COMPLETED', 'CANCELLED'] },
          ends_at: { $lt: ninetyDaysAgo },
        },
        'Booking',
      );

      logger.info(`[Agenda] Data archival process complete. Total records moved: ${totalArchived}`);
    } catch (err) {
      logger.error('[Agenda] Error in data_archival job:', err);
      throw err;
    }
  });

  agenda.define('verification_reminder', async (job) => {
    logger.info('[Agenda] Running Verification Reminder...');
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
        .limit(250)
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
          logger.error(`[Agenda] Failed to send verification reminder for user ${user._id}:`, err);
        }
      }

      if (sent > 0) {
        logger.info(`[Agenda] Sent ${sent} verification reminder(s).`);
      }
    } catch (err) {
      logger.error('[Agenda] Error in verification_reminder job:', err);
      throw err;
    }
  });

  agenda.define('cleanup_old_jobs', async (job) => {
    logger.info('[Agenda] Starting cleanup of old completed jobs...');
    try {
      let settings = await AgendaSettings.findOne();
      let retentionDays = settings ? settings.retentionDays : 7;

      const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

      const numRemoved = await agenda.cancel({
        lastFinishedAt: { $lt: cutoffDate },
        nextRunAt: null, // ensures we don't delete recurring jobs
      });

      logger.info(
        `[Agenda] Cleanup complete. Removed ${numRemoved} jobs older than ${retentionDays} days.`,
      );
    } catch (err) {
      logger.error('[Agenda] Error in cleanup_old_jobs job:', err);
      throw err;
    }
  });
};
