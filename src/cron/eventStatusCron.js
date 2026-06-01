const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const { sendEventThankYouEmail } = require('../helper/eventEmailHelper');
const logger = require('../utils/logger');

/**
 * Automatically marks events as 'Completed' once their end time has passed.
 * Runs hourly as per the optimization strategy.
 */
const runEventStatusUpdate = async () => {
  logger.info('[EventStatusCron] Running Event Status Update Cron Job...');
  try {
    const now = new Date();

    const eventsToProcess = await Event.find({
      status: { $in: ['Approved', 'Completed'] }, 
      endDateTime: { $lt: now },
      isDeleted: false,
      thankYouEmailSent: false
    });

    let modifiedCount = 0;

    for (const event of eventsToProcess) {
      const registrations = await EventRegistration.find({ eventId: event._id, joinedStatus: 'Confirmed' }).populate('user');
      const usersToThank = registrations.map(reg => reg.user).filter(Boolean);

      if (usersToThank.length > 0 && typeof sendEventThankYouEmail === 'function') {
        try {
          await sendEventThankYouEmail(event, usersToThank);
        } catch (err) {
          logger.error(`[EventStatusCron] Failed to send thank you emails for event ${event._id}:`, err);
        }
      }

      await Event.updateOne(
        { _id: event._id },
        { $set: { status: 'Completed', thankYouEmailSent: true } }
      );
      modifiedCount++;
    }

    if (modifiedCount > 0) {
      logger.info(`[EventStatusCron] Updated ${modifiedCount} events to Completed and sent thank you emails.`);
    }
    
    return { modifiedCount };
  } catch (error) {
    logger.error('[EventStatusCron] Error in Event Status Update Cron:', error);
    throw error;
  }
};

module.exports = { runEventStatusUpdate };
