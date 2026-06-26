const Event = require('../models/event');
const EventRegistration = require('../models/eventRegistration');
const User = require('../models/user');
const logger = require('../utils/logger');
const { sendEventReminder, sendEventDiscoveryBroadcast } = require('../helper/eventEmailHelper');

const HOUR_MS = 60 * 60 * 1000;

const inThreeDayWindow = (ms) => ms > 60 * HOUR_MS && ms <= 84 * HOUR_MS;
const inOneDayWindow = (ms) => ms > 10 * HOUR_MS && ms <= 30 * HOUR_MS;
const inFourHourWindow = (ms) => ms > 2 * HOUR_MS && ms <= 6 * HOUR_MS;

const timingKeys = ['threeDays', 'oneDay', 'fourHours'];

const inWindow = (ms, timingKey) => {
  if (timingKey === 'threeDays') return inThreeDayWindow(ms);
  if (timingKey === 'oneDay') return inOneDayWindow(ms);
  return inFourHourWindow(ms);
};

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

  if (target.postalCode && postalCode === target.postalCode) {
    return true;
  }

  if (target.city && target.state) {
    return city === target.city && state === target.state;
  }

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

/**
 * Sends staged event reminders and a 4h discovery broadcast to opted-in users in the event area.
 */
const runEventReminder = async () => {
  try {
    const now = Date.now();
    const horizon = new Date(now + 84 * HOUR_MS);

    const events = await Event.find({
      isDeleted: false,
      status: 'Approved',
      visibility: 'public',
      startDateTime: { $gt: new Date(now + 2 * HOUR_MS), $lte: horizon },
    }).populate('host', 'name email');

    if (!events.length) return 0;

    let sent = 0;

    for (const event of events) {
      const ms = event.startDateTime.getTime() - now;
      const host = event.host;

      for (const timingKey of timingKeys) {
        if (!inWindow(ms, timingKey)) continue;
        const field = `hostReminderEmailsSent.${timingKey}`;
        const claimed = await Event.findOneAndUpdate(
          { _id: event._id, [field]: { $ne: true } },
          { $set: { [field]: true } },
        );
        if (!claimed) continue;
        if (host?.email) {
          await sendEventReminder({
            eventId: event._id,
            toEmail: host.email,
            recipientName: host.name,
            perspective: 'host',
            timingKey,
          });
          sent += 1;
        }
      }

      if (inFourHourWindow(ms)) {
        const claimedBroadcast = await Event.findOneAndUpdate(
          { _id: event._id, eventBroadcastFourHoursSent: { $ne: true } },
          { $set: { eventBroadcastFourHoursSent: true } },
        );
        if (claimedBroadcast) {
          const discoveryTarget = getEventDiscoveryTarget(event);
          if (!discoveryTarget) {
            logger.warn(
              `[EventReminder] Skipping discovery broadcast for event ${event._id} because it has no targetable location.`,
            );
          } else {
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
            for await (const u of audienceCursor) {
              if (registeredSet.has(u._id.toString())) continue;
              if (!isUserInDiscoveryAudience(u, discoveryTarget)) continue;
              
              batch.push(
                sendEventDiscoveryBroadcast(u, event._id)
              );
              sent += 1;

              // Process in chunks to prevent memory bloat and overwhelming the DB/queue
              if (batch.length >= 50) {
                await Promise.allSettled(batch);
                batch.length = 0;
              }
            }
            if (batch.length > 0) {
              await Promise.allSettled(batch);
            }
          }
        }
      }

      const regs = await EventRegistration.find({
        eventId: event._id,
        joinedStatus: 'Confirmed',
      }).populate({ path: 'userId', select: 'email name' });

      for (const reg of regs) {
        const attendee = reg.userId;
        const email = attendee?.email;
        if (!email) continue;

        for (const timingKey of timingKeys) {
          if (!inWindow(ms, timingKey)) continue;
          const field = `reminderEmailsSent.${timingKey}`;
          const claimedReg = await EventRegistration.findOneAndUpdate(
            { _id: reg._id, [field]: { $ne: true } },
            { $set: { [field]: true } },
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
      }
    }

    if (sent > 0) {
      logger.info(`[EventReminder] Dispatched ${sent} event reminder email(s).`);
    }
    return sent;
  } catch (err) {
    logger.error('[EventReminder] Cron error:', err);
    throw err;
  }
};

module.exports = { runEventReminder };
