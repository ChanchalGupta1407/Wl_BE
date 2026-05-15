const cron = require('node-cron');
const logger = require('../utils/logger');

// Import all cron tasks
const { runBookingCompletion } = require('./bookingCompletionCron');
const { runBookingReminder } = require('./bookingReminderCron');
const { runCreditExpiryCheck } = require('./creditExpiryCron');
const { runSubscriptionExpiryCheck } = require('./subscriptionExpiryCron');
const { runPaymentRecovery } = require('./paymentRecoveryCron');
const { runSubscriptionRecovery } = require('./subscriptionRecoveryCron');
const { runWalletTransactionExpiry } = require('./walletTransactionExpiryCron');
const { runVendorPaymentReminder } = require('./vendorPaymentReminderCron');
// DISABLED: Data archival was deleting bookings & transactions from primary collections,
// causing dashboard stats and user history to lose data. See restore script in scripts/.
// const { runDataArchival } = require('./dataArchivalCron');
const { runEventReminder } = require('./eventReminderCron');
const { runVerificationReminder } = require('./verificationReminderCron');
const { runEventStatusUpdate } = require('./eventStatusCron');

/**
 * Executes tasks sequentially to prevent database contention.
 * @param {Array<Function>} tasks - List of async functions to run.
 * @param {string} groupName - Name for logging purposes.
 */
const runSequential = async (tasks, groupName) => {
  logger.info(`[CronManager] Starting sequential execution for group: ${groupName}`);
  for (const task of tasks) {
    try {
      await task();
    } catch (err) {
      logger.error(`[CronManager] Error in ${groupName} task:`, err);
    }
  }
  logger.info(`[CronManager] Finished sequential execution for group: ${groupName}`);
};

/**
 * Initialize all scheduled jobs.
 */
const initCrons = () => {
  logger.info('[CronManager] Initializing centralized cron system...');

  // 1. Every Minute Tasks
  cron.schedule('* * * * *', () => {
    runBookingReminder().catch((err) =>
      logger.error('[CronManager] Error in bookingReminder:', err),
    );
  });

  // 2. Every 5 Minutes Tasks (Sequential)
  cron.schedule('*/5 * * * *', () => {
    runSequential([runBookingCompletion, runPaymentRecovery], '5-Minute Cleanup');
  });

  // 3. Every 10 Minutes Tasks
  cron.schedule('*/10 * * * *', () => {
    runSubscriptionRecovery().catch((err) =>
      logger.error('[CronManager] Error in subscriptionRecovery:', err),
    );
  });

  // 4. Every 15 Minutes Tasks
  cron.schedule('*/15 * * * *', () => {
    runWalletTransactionExpiry().catch((err) =>
      logger.error('[CronManager] Error in walletTransactionExpiry:', err),
    );
  });

  // 5. Every Hour Tasks
  cron.schedule('0 * * * *', () => {
    runSubscriptionExpiryCheck().catch((err) =>
      logger.error('[CronManager] Error in subscriptionExpiry:', err),
    );
  });

  // 5b. Event reminders + discovery broadcast (hourly, offset from booking reminders)
  cron.schedule('7 * * * *', () => {
    runEventReminder().catch((err) => logger.error('[CronManager] Error in eventReminder:', err));
  });

  // 5c. Auto-mark events as Completed (hourly, offset)
  cron.schedule('15 * * * *', () => {
    runEventStatusUpdate().catch((err) => logger.error('[CronManager] Error in eventStatusUpdate:', err));
  });

  // 6. Daily Tasks (9:00 AM)
  cron.schedule('0 9 * * *', () => {
    runCreditExpiryCheck().catch((err) =>
      logger.error('[CronManager] Error in creditExpiry:', err),
    );
  });

  // 6b. Unverified account reminders (daily 10:00 AM)
  // cron.schedule('0 10 * * *', () => {
  //   runVerificationReminder().catch((err) =>
  //     logger.error('[CronManager] Error in verificationReminder:', err),
  //   );
  // });

  // 7. Weekly Tasks (Monday 10:00 AM)
  cron.schedule('0 10 * * 1', () => {
    runVendorPaymentReminder().catch((err) =>
      logger.error('[CronManager] Error in vendorPaymentReminder:', err),
    );
  });

  // 8. Daily Maintenance (2:00 AM) — DISABLED
  // Data archival was removing bookings & transactions from primary collections,
  // breaking dashboard stats and user booking/transaction history.
  // cron.schedule('0 2 * * *', () => {
  //   runDataArchival().catch((err) => logger.error('[CronManager] Error in dataArchival:', err));
  // });

  logger.info('[CronManager] All crons scheduled successfully.');
};

module.exports = { initCrons };
