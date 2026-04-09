const Event = require('../models/event');
const User = require('../models/user');
const EventRegistration = require('../models/eventRegistration');
const logger = require('../utils/logger');
const { sendEmail } = require('./emailService');

const TZ = process.env.EVENT_EMAIL_TZ || 'Asia/Kolkata';

const frontendBaseUrl = () => {
  const raw = process.env.FRONTEND_URL || 'https://workleisure.in';
  let base = String(raw).trim().replace(/\/$/, '');
  if (!/^https?:\/\//i.test(base)) {
    base = `https://${base.replace(/^\/+/, '')}`;
  }
  return base;
};

const publicEventUrl = (eventId) => {
  const id = eventId?.toString?.() ? eventId.toString() : String(eventId || '').trim();
  return `${frontendBaseUrl()}/events/${encodeURIComponent(id)}`;
};

const formatRange = (startDate, endDate) => {
  const start = startDate instanceof Date ? startDate : startDate ? new Date(startDate) : null;
  const end = endDate instanceof Date ? endDate : endDate ? new Date(endDate) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return { dateLine: '', timeLine: '' };
  }
  const dOpts = { dateStyle: 'long', timeZone: TZ };
  const tOpts = { timeStyle: 'short', timeZone: TZ };
  const dateLine = start.toLocaleDateString('en-IN', dOpts);
  const startT = start.toLocaleTimeString('en-IN', tOpts);
  const endT = end && !Number.isNaN(end.getTime()) ? end.toLocaleTimeString('en-IN', tOpts) : '';
  return {
    dateLine,
    timeLine: endT ? `${startT} – ${endT}` : startT,
  };
};

const venueAddressLine = (event) => {
  const v = event.venue || null;
  const addr = v?.address;
  if (addr?.formattedAddress) return addr.formattedAddress;
  const parts = [addr?.street, addr?.city, addr?.state, addr?.pincode, addr?.country].filter(Boolean);
  if (parts.length) return parts.join(', ');
  return event.location?.fullAddress || event.location?.search || '';
};

const buildTemplateData = (eventDoc) => {
  const event = eventDoc?.toObject ? eventDoc.toObject({ virtuals: true }) : { ...eventDoc };
  const venue = event.venue || null;
  const host = event.host || null;
  const { dateLine, timeLine } = formatRange(event.startDateTime, event.endDateTime);
  const eventId = event._id?.toString?.() || String(event._id);

  return {
    eventTitle: event.title || 'Event',
    eventTagline: event.tagline || '',
    eventDescription: event.description || '',
    venueName: venue?.name || event.venueName || 'Venue',
    venueAddress: venueAddressLine(event),
    hostName: host?.name || 'Host',
    dateLine,
    timeLine,
    capacity: event.capacity,
    remainingSeats: event.remainingSeats,
    pricingType: event.pricingType || 'Free',
    price: event.price,
    categoryLine: Array.isArray(event.category) ? event.category.join(', ') : event.category || '',
    joinUrl: publicEventUrl(eventId),
    eventId,
    roundLogo: process.env.ROUND_LOGO,
  };
};

const sendEventModerationToHost = async (eventId, { decision, source, notes, pendingAdminReview }) => {
  await safeSend('sendEventModerationToHost', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const host = populated.host;
    const email = host?.email;
    if (!email) return;

    const isApproved = decision === 'approved';
    const isVenue = source === 'venue';
    const headline = (() => {
      if (pendingAdminReview) return 'Your event passed venue review';
      if (isApproved && !isVenue) return 'Your event was approved';
      if (!isApproved && isVenue) return 'Your event was not approved by the venue';
      if (!isApproved) return 'Your event was not approved';
      return 'Update on your event';
    })();

    const intro = (() => {
      if (pendingAdminReview) {
        return 'The venue has approved your event. It is now awaiting final review from Workleisure before it goes live.';
      }
      if (isApproved && !isVenue) {
        return 'Great news — your event is approved and visible on Workleisure (subject to your event settings).';
      }
      if (!isApproved && isVenue) {
        return 'The venue has reviewed your event and did not approve it at this time.';
      }
      if (!isApproved) {
        return 'After review, your event was not approved to be listed on Workleisure.';
      }
      return 'There is an update regarding your event.';
    })();

    const data = {
      ...buildTemplateData(populated),
      recipientName: host?.name || email.split('@')[0],
      moderationHeadline: headline,
      moderationIntro: intro,
      showNotes: Boolean(notes && String(notes).trim()),
      moderationNotes: notes ? String(notes).trim() : '',
      showOpenButton: true,
      pendingAdminReview: Boolean(pendingAdminReview),
    };

    const subject = pendingAdminReview
      ? `Venue approved: ${data.eventTitle}`
      : isApproved
        ? `Approved: ${data.eventTitle}`
        : `Update: ${data.eventTitle}`;

    await sendEmail(email, subject, 'event_moderation_host', data, { isTransactional: true });
  });
};

const loadEventForEmail = async (eventId) => {
  return Event.findById(eventId)
    .populate({
      path: 'venue',
      select: 'name email address',
      populate: { path: 'address', select: 'formattedAddress street city state pincode country' },
    })
    .populate('host', 'name email');
};

const safeSend = async (fnName, fn) => {
  try {
    await fn();
  } catch (err) {
    logger.error(`[eventEmail] ${fnName} failed:`, err);
  }
};

const sendEventCreatedToHost = async (eventId) => {
  await safeSend('sendEventCreatedToHost', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const host = populated.host;
    const email = host?.email;
    if (!email) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: host?.name || email.split('@')[0],
      pendingApproval: populated.status === 'Pending Approval',
    };
    await sendEmail(
      email,
      `Event created: ${data.eventTitle}`,
      'event_created_host',
      data,
      { isTransactional: true },
    );
  });
};

const sendEventCreatedToEntity = async (eventId) => {
  await safeSend('sendEventCreatedToEntity', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const venue = populated.venue;
    const entityEmail = venue?.email;
    if (!entityEmail || !String(entityEmail).includes('@')) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: venue?.name || 'there',
    };
    await sendEmail(
      String(entityEmail).trim(),
      `New event at your venue: ${data.eventTitle}`,
      'event_created_entity',
      data,
      { isTransactional: true },
    );
  });
};

const sendEventJoinConfirmation = async (eventId, userDoc) => {
  await safeSend('sendEventJoinConfirmation', async () => {
    if (!userDoc?.email) return;
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: userDoc.name || userDoc.email.split('@')[0],
      bookedSeats: userDoc.bookedSeats || 1,
    };
    await sendEmail(
      userDoc.email,
      `You joined: ${data.eventTitle}`,
      'event_joined_confirmation',
      data,
      { isTransactional: true },
    );
  });
};

const notifyUserJoinedEvent = async (eventId, userId, bookedSeats = 1) => {
  const user = await User.findById(userId).select('name email').lean();
  if (!user?.email) return;
  await sendEventJoinConfirmation(eventId, { ...user, bookedSeats });
};

const timingSubject = (timingKey, title) => {
  if (timingKey === 'threeDays') return `Reminder: ${title} is in 3 days`;
  if (timingKey === 'oneDay') return `Reminder: ${title} is tomorrow`;
  return `Today: ${title} starts soon`;
};

const sendEventReminder = async ({ eventId, toEmail, recipientName, perspective, timingKey }) => {
  if (!toEmail) return;
  await safeSend('sendEventReminder', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: recipientName || toEmail.split('@')[0],
      perspective,
      isHostReminder: perspective === 'host',
      timingKey,
      timingLabel:
        timingKey === 'threeDays'
          ? 'in 3 days'
          : timingKey === 'oneDay'
            ? 'tomorrow'
            : 'in about 4 hours',
    };
    await sendEmail(
      toEmail,
      timingSubject(timingKey, data.eventTitle),
      'event_reminder',
      data,
      { isTransactional: true },
    );
  });
};

const sendEventDiscoveryBroadcast = async (userEmail, userName, eventId, isVerified) => {
  if (!userEmail) return;
  await safeSend('sendEventDiscoveryBroadcast', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: userName || userEmail.split('@')[0],
      isVerified: Boolean(isVerified),
      otpFlowHint:
        'Open the event link and sign in with your email. We will send you a one-time code (OTP) that is valid for 1 minute to verify and continue.',
    };
    await sendEmail(
      userEmail,
      `Happening today: ${data.eventTitle}`,
      'event_discovery_broadcast',
      data,
      { isTransactional: true },
    );
  });
};

const sendEventChangeRequestToAdmins = async (eventId, changeRequest = {}) => {
  await safeSend('sendEventChangeRequestToAdmins', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;

    const admins = await User.find({ role: 'admin', isDeleted: false }).select('name email').lean();
    if (!admins.length) return;

    const data = buildTemplateData(populated);
    const message =
      `A host has requested changes for the approved event "${data.eventTitle}".\n\n` +
      `Requested sections: ${changeRequest.sections || 'Not specified'}\n` +
      `Details: ${changeRequest.details || 'No details provided'}\n` +
      `${
        Array.isArray(changeRequest.images) && changeRequest.images.length
          ? `Requested images:\n${changeRequest.images.join('\n')}\n\n`
          : '\n'
      }` +
      `Event link: ${data.joinUrl}`;

    await Promise.all(
      admins
        .filter((admin) => admin?.email)
        .map((admin) =>
          sendEmail(
            admin.email,
            `Event change request: ${data.eventTitle}`,
            'general_notification',
            { message },
            { isTransactional: true },
          ),
        ),
    );
  });
};

const sendEventUpdatedNotifications = async (eventId) => {
  await safeSend('sendEventUpdatedNotifications', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;

    const data = buildTemplateData(populated);
    const registrations = await EventRegistration.find({
      eventId,
      joinedStatus: 'Confirmed',
    })
      .populate('user', 'name email')
      .lean();

    const recipients = [];

    if (populated.host?.email) {
      recipients.push({
        email: populated.host.email,
        name: populated.host.name || populated.host.email.split('@')[0],
        audience: 'host',
      });
    }

    registrations.forEach((registration) => {
      const user = registration.user;
      if (!user?.email) return;
      recipients.push({
        email: user.email,
        name: user.name || user.email.split('@')[0],
        audience: 'attendee',
      });
    });

    const uniqueRecipients = recipients.filter(
      (recipient, index, source) =>
        source.findIndex((item) => String(item.email).toLowerCase() === String(recipient.email).toLowerCase()) === index,
    );

    await Promise.all(
      uniqueRecipients.map((recipient) => {
        const intro =
          recipient.audience === 'host'
            ? `Your approved event "${data.eventTitle}" has been updated by the admin.`
            : `An event you joined, "${data.eventTitle}", has updated details.`;

        const message =
          `${intro}\n\n` +
          `Date: ${data.dateLine}\n` +
          `Time: ${data.timeLine}\n` +
          `Venue: ${data.venueName}\n` +
          `Address: ${data.venueAddress}\n\n` +
          `View event: ${data.joinUrl}`;

        return sendEmail(
          recipient.email,
          `Updated event details: ${data.eventTitle}`,
          'general_notification',
          { message },
          { isTransactional: true },
        );
      }),
    );
  });
};

module.exports = {
  frontendBaseUrl,
  publicEventUrl,
  buildTemplateData,
  loadEventForEmail,
  sendEventCreatedToHost,
  sendEventCreatedToEntity,
  sendEventModerationToHost,
  notifyUserJoinedEvent,
  sendEventJoinConfirmation,
  sendEventReminder,
  sendEventDiscoveryBroadcast,
  sendEventChangeRequestToAdmins,
  sendEventUpdatedNotifications,
};
