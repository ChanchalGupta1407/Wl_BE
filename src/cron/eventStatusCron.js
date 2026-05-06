const Event = require('../models/event');
const logger = require('../utils/logger');

/**
 * Automatically marks events as 'Completed' once their end time has passed.
 * Runs hourly as per the optimization strategy.
 */
const runEventStatusUpdate = async () => {
  logger.info('[EventStatusCron] Running Event Status Update Cron Job...');
  try {
    const now = new Date();

    const result = await Event.updateMany(
      { 
        status: 'Approved', 
        endDateTime: { $lt: now },
        isDeleted: false
      },
      { $set: { status: 'Completed' } }
    );

    if (result.modifiedCount > 0) {
      logger.info(`[EventStatusCron] Updated ${result.modifiedCount} events to Completed.`);
    }
    
    return result;
  } catch (error) {
    logger.error('[EventStatusCron] Error in Event Status Update Cron:', error);
    throw error;
  }
};

module.exports = { runEventStatusUpdate };
