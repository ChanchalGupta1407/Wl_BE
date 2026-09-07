const agenda = require('./agendaInstance');
const logger = require('../utils/logger');

const initAgenda = async () => {
  logger.info('[AgendaManager] Starting Agenda...');

  // Load job definitions only after DB is connected and initAgenda is called
  require('./jobs/bookingJobs')(agenda);
  require('./jobs/paymentJobs')(agenda);
  require('./jobs/creditJobs')(agenda);
  require('./jobs/subscriptionJobs')(agenda);
  require('./jobs/eventJobs')(agenda);
  require('./jobs/vendorJobs')(agenda);
  require('./jobs/systemJobs')(agenda);
  require('./jobs/campaignJobs')(agenda);

  await agenda.start();

  // Schedule recurring jobs that used to be crons

  // Every 10 Minutes Tasks
  // (Removed global polling for subscription_recovery, now event-driven)

  // Every Hour Tasks
  // (Removed event_reminder, event_status_update, subscription_expiry_check - now point-in-time)

  // Daily Tasks
  // Note: data_archival and verification_reminder are intentionally disabled
  // (Removed credit_expiry_check - now point-in-time)
  await agenda.every('0 0 * * *', 'cleanup_old_jobs'); // Midnight
  await agenda.every('0 * * * *', 'process_expired_food_order_refunds'); // Every hour

  // Weekly Tasks (Monday 10:00 AM)
  // (Removed vendor_payment_reminder - ignoring for now as per user instruction)

  logger.info('[AgendaManager] All recurring Agenda jobs scheduled successfully.');

  // Campaign scheduling: poll every 5 minutes for due Scheduled campaigns
  await agenda.every('5 minutes', 'send_scheduled_campaigns');
};

// Handle graceful shutdown
const graceful = async () => {
  logger.info('[AgendaManager] Gracefully shutting down Agenda...');
  await agenda.stop();
  process.exit(0);
};

process.on('SIGTERM', graceful);
process.on('SIGINT', graceful);

module.exports = { initAgenda, agenda };
