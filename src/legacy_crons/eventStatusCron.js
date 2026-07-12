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
      thankYouEmailSent: false,
      thankYouEmailRetryCount: { $lt: 3 },
    });

    let modifiedCount = 0;

    for (const event of eventsToProcess) {
      // Idempotency check: Atomically verify it hasn't been processed
      const lockedEvent = await Event.findOneAndUpdate(
        { _id: event._id, processing_cron: { $ne: true } },
        { $set: { processing_cron: true } },
        { new: true },
      );

      if (!lockedEvent) {
        continue;
      }

      try {
        const registrations = await EventRegistration.find({
          eventId: lockedEvent._id,
          joinedStatus: 'Confirmed',
        }).populate('user');
        const usersToThank = registrations.map((reg) => reg.user).filter(Boolean);

        if (usersToThank.length > 0 && typeof sendEventThankYouEmail === 'function') {
          let success = false;
          try {
            await sendEventThankYouEmail(lockedEvent, usersToThank);
            success = true;
          } catch (err) {
            logger.error(
              `[EventStatusCron] Failed to send thank you emails for event ${lockedEvent._id}:`,
              err,
            );
            await Event.updateOne(
              { _id: lockedEvent._id },
              { $inc: { thankYouEmailRetryCount: 1 } },
            );
          }

          if (success) {
            await Event.updateOne(
              { _id: lockedEvent._id },
              { $set: { status: 'Completed', thankYouEmailSent: true } },
            );
          } else {
            // Still mark as completed but leave thankYouEmailSent false for retries
            await Event.updateOne({ _id: lockedEvent._id }, { $set: { status: 'Completed' } });
          }
        } else {
          // No attendees, just complete it
          await Event.updateOne(
            { _id: lockedEvent._id },
            { $set: { status: 'Completed', thankYouEmailSent: true } },
          );
        }
        modifiedCount++;
      } finally {
        // Unset the processing lock
        await Event.updateOne({ _id: lockedEvent._id }, { $unset: { processing_cron: '' } }).catch(
          () => {},
        );
      }
      modifiedCount++;
    }

    if (modifiedCount > 0) {
      logger.info(
        `[EventStatusCron] Updated ${modifiedCount} events to Completed and sent thank you emails.`,
      );
    }

    return { modifiedCount };
  } catch (error) {
    logger.error('[EventStatusCron] Error in Event Status Update Cron:', error);
    throw error;
  }
};

module.exports = { runEventStatusUpdate };
