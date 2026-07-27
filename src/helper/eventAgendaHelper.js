const mongoose = require('mongoose');
const logger = require('../utils/logger');

const scheduleEventLifecycleJobs = async (event) => {
  try {
    const { agenda } = require('../agenda/agendaManager');
    if (!agenda) return;

    // 1. Cancel existing jobs for this event
    const eventIdObj = new mongoose.Types.ObjectId(event._id);
    await agenda.cancel({
      name: {
        $in: ['send_event_reminder', 'send_event_broadcast', 'mark_event_completed_and_thank_you'],
      },
      'data.eventId': eventIdObj,
    });

    logger.info(`[Agenda] Cancelled any existing lifecycle jobs for Event ${event._id}`);

    const startDateTime = new Date(event.startDateTime);
    const endDateTime = new Date(event.endDateTime);
    const now = new Date();

    // 2. Schedule 3-day reminder
    const threeDaysBefore = new Date(startDateTime.getTime() - 3 * 24 * 60 * 60 * 1000);
    if (threeDaysBefore > now) {
      agenda.schedule(threeDaysBefore, 'send_event_reminder', {
        eventId: event._id,
        timingKey: 'threeDays',
      });
    }

    // 3. Schedule 1-day reminder
    const oneDayBefore = new Date(startDateTime.getTime() - 24 * 60 * 60 * 1000);
    if (oneDayBefore > now) {
      agenda.schedule(oneDayBefore, 'send_event_reminder', {
        eventId: event._id,
        timingKey: 'oneDay',
      });
    }

    // 4. Schedule 4-hour broadcast & reminder
    const fourHoursBefore = new Date(startDateTime.getTime() - 4 * 60 * 60 * 1000);
    if (fourHoursBefore > now) {
      agenda.schedule(fourHoursBefore, 'send_event_reminder', {
        eventId: event._id,
        timingKey: 'fourHours',
      });
      if (event.visibility === 'public') {
        agenda.schedule(fourHoursBefore, 'send_event_broadcast', { eventId: event._id });
      }
    }

    // 5. Schedule Completion & Thank You
    if (endDateTime > now) {
      agenda.schedule(endDateTime, 'mark_event_completed_and_thank_you', { eventId: event._id });
    } else {
      // Event is already over, trigger completion immediately
      agenda.now('mark_event_completed_and_thank_you', { eventId: event._id });
    }

    logger.info(`[Agenda] Successfully scheduled lifecycle jobs for Event ${event._id}`);
  } catch (err) {
    logger.error(
      `[Agenda] Failed to schedule lifecycle jobs for Event ${event._id}: ${err.message}`,
    );
  }
};

const cancelEventLifecycleJobs = async (eventId) => {
  try {
    const { agenda } = require('../agenda/agendaManager');
    if (!agenda) return;
    const eventIdObj = new mongoose.Types.ObjectId(eventId);
    await agenda.cancel({
      name: {
        $in: ['send_event_reminder', 'send_event_broadcast', 'mark_event_completed_and_thank_you'],
      },
      'data.eventId': eventIdObj,
    });
    logger.info(`[Agenda] Cancelled lifecycle jobs for Event ${eventId}`);
  } catch (err) {
    logger.error(`[Agenda] Failed to cancel lifecycle jobs for Event ${eventId}: ${err.message}`);
  }
};

module.exports = { scheduleEventLifecycleJobs, cancelEventLifecycleJobs };
