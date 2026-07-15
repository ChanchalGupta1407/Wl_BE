const Event = require('../../models/event');
const EventRegistration = require('../../models/eventRegistration');
const User = require('../../models/user');
const logger = require('../../utils/logger');
const {
  sendEventReminder,
  sendEventDiscoveryBroadcast,
  sendEventThankYouEmail,
} = require('../../helper/eventEmailHelper');

const normalizeLocationPart = (value) =>
  String(value || '')
    .trim()
    .toLowerCase();

const getEventDiscoveryTarget = (event) => {
  const city = normalizeLocationPart(event?.location?.city);
  const state = normalizeLocationPart(event?.location?.state);
  const postalCode = normalizeLocationPart(event?.location?.postalCode);
  if (!city && !state && !postalCode) return null;
  return { city, state, postalCode };
};

const matchesLocationTarget = (location, target) => {
  if (!location || !target) return false;
  const city = normalizeLocationPart(location.city);
  const state = normalizeLocationPart(location.state);
  const postalCode = normalizeLocationPart(location.pincode || location.postalCode);
  if (target.postalCode && postalCode === target.postalCode) return true;
  if (target.city && target.state) return city === target.city && state === target.state;
  if (target.city) return city === target.city;
  if (target.state) return state === target.state;
  return false;
};

const isUserInDiscoveryAudience = (user, target) => {
  if (!target) return false;
  return (
    matchesLocationTarget(user?.address, target) ||
    matchesLocationTarget(user?.workLocation, target)
  );
};

module.exports = function (agenda) {
  agenda.define('send_event_reminder', async (job) => {
    const { eventId, timingKey } = job.attrs.data || {};
    if (!eventId || !timingKey) return;

    logger.info(`[Agenda] Running send_event_reminder for Event ${eventId} (${timingKey})...`);
    try {
      const event = await Event.findOne({
        _id: eventId,
        isDeleted: false,
        status: 'Approved',
      }).populate('host', 'name email');
      if (!event) return;

      let sent = 0;

      // Host Reminder
      const hostField = `hostReminderEmailsSent.${timingKey}`;
      const claimedHost = await Event.findOneAndUpdate(
        { _id: event._id, [hostField]: { $ne: true } },
        { $set: { [hostField]: true } },
      );

      if (claimedHost && event.host?.email) {
        await sendEventReminder({
          eventId: event._id,
          toEmail: event.host.email,
          recipientName: event.host.name,
          perspective: 'host',
          timingKey,
        });
        sent += 1;
      }

      // Attendee Reminders
      const regs = await EventRegistration.find({
        eventId: event._id,
        joinedStatus: 'Confirmed',
      }).populate({ path: 'userId', select: 'email name' });

      for (const reg of regs) {
        const attendee = reg.userId;
        const email = attendee?.email;
        if (!email) continue;

        const regField = `reminderEmailsSent.${timingKey}`;
        const claimedReg = await EventRegistration.findOneAndUpdate(
          { _id: reg._id, [regField]: { $ne: true } },
          { $set: { [regField]: true } },
        );
        if (!claimedReg) continue;
        await sendEventReminder({
          eventId: event._id,
          toEmail: email,
          recipientName: attendee.name,
          perspective: 'attendee',
          timingKey,
        });
        sent += 1;
      }

      if (sent > 0) {
        logger.info(`[Agenda] Dispatched ${sent} event reminder email(s) for ${timingKey}.`);
      }
    } catch (err) {
      logger.error(`[Agenda] Error in send_event_reminder job: ${err.message}`);
      throw err;
    }
  });

  agenda.define('send_event_broadcast', async (job) => {
    const { eventId } = job.attrs.data || {};
    if (!eventId) return;

    logger.info(`[Agenda] Running send_event_broadcast for Event ${eventId}...`);
    try {
      const event = await Event.findOne({
        _id: eventId,
        isDeleted: false,
        status: 'Approved',
        visibility: 'public',
      });
      if (!event) return;

      const claimedBroadcast = await Event.findOneAndUpdate(
        { _id: event._id, eventBroadcastFourHoursSent: { $ne: true } },
        { $set: { eventBroadcastFourHoursSent: true } },
      );
      if (!claimedBroadcast) return;

      const discoveryTarget = getEventDiscoveryTarget(event);
      if (!discoveryTarget) {
        logger.warn(
          `[Agenda] Skipping discovery broadcast for event ${event._id} because it has no targetable location.`,
        );
        return;
      }

      const registeredIds = await EventRegistration.distinct('userId', {
        eventId: event._id,
        joinedStatus: 'Confirmed',
      });
      const registeredSet = new Set(registeredIds.map((id) => id.toString()));
      if (event.hostId) {
        registeredSet.add(event.hostId.toString());
      }

      const audienceCursor = User.find({
        isDeleted: { $ne: true },
        isBlocked: { $ne: true },
        email: { $exists: true, $nin: [null, ''] },
        role: { $nin: ['archived_employee'] },
        'notificationPreferences.receiveEmailNotifications': { $ne: false },
        'notificationPreferences.notificationTypes.promotional': { $ne: false },
      })
        .select('_id email name isVerified address workLocation')
        .populate('address', 'city state pincode postalCode')
        .populate('workLocation', 'city state pincode postalCode')
        .cursor();

      const batch = [];
      let sent = 0;
      for await (const u of audienceCursor) {
        if (registeredSet.has(u._id.toString())) continue;
        if (!isUserInDiscoveryAudience(u, discoveryTarget)) continue;

        batch.push(sendEventDiscoveryBroadcast(u, event._id));
        sent += 1;

        if (batch.length >= 50) {
          await Promise.allSettled(batch);
          batch.length = 0;
        }
      }
      if (batch.length > 0) {
        await Promise.allSettled(batch);
      }

      logger.info(`[Agenda] Dispatched ${sent} discovery broadcast(s) for event ${eventId}.`);
    } catch (err) {
      logger.error(`[Agenda] Error in send_event_broadcast job: ${err.message}`);
      throw err;
    }
  });

  agenda.define('mark_event_completed_and_thank_you', async (job) => {
    const { eventId } = job.attrs.data || {};
    if (!eventId) return;

    logger.info(`[Agenda] Running mark_event_completed_and_thank_you for Event ${eventId}...`);
    try {
      const event = await Event.findOne({
        _id: eventId,
        status: { $in: ['Approved', 'Completed'] },
        isDeleted: false,
        thankYouEmailSent: false,
        thankYouEmailRetryCount: { $lt: 3 },
      });
      if (!event) return;

      const registrations = await EventRegistration.find({
        eventId: event._id,
        joinedStatus: 'Confirmed',
      }).populate('user');
      const usersToThank = registrations.map((reg) => reg.user).filter(Boolean);

      let success = true;
      if (usersToThank.length > 0 && typeof sendEventThankYouEmail === 'function') {
        success = false;
        try {
          await sendEventThankYouEmail(event, usersToThank);
          success = true;
        } catch (err) {
          logger.error(`[Agenda] Failed to send thank you emails for event ${event._id}:`, err);
          await Event.updateOne({ _id: event._id }, { $inc: { thankYouEmailRetryCount: 1 } });
        }
      }

      if (success) {
        await Event.updateOne(
          { _id: event._id },
          { $set: { status: 'Completed', thankYouEmailSent: true } },
        );
        logger.info(`[Agenda] Updated Event ${eventId} to Completed and sent thank you emails.`);
      } else {
        await Event.updateOne({ _id: event._id }, { $set: { status: 'Completed' } });
        logger.info(`[Agenda] Updated Event ${eventId} to Completed but thank you emails failed.`);
      }
    } catch (error) {
      logger.error(`[Agenda] Error in mark_event_completed_and_thank_you job: ${error.message}`);
      throw error;
    }
  });
};
