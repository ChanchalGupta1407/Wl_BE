const Event = require('../models/event');
const User = require('../models/user');
const EventRegistration = require('../models/eventRegistration');
const { createAndQueueNotification } = require('../services/notificationService');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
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

const adminEventUrl = (eventId) => {
  const id = eventId?.toString?.() ? eventId.toString() : String(eventId || '').trim();
  return `${frontendBaseUrl()}/admin/events/detail?eventId=${encodeURIComponent(id)}`;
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
  const parts = [addr?.street, addr?.city, addr?.state, addr?.pincode, addr?.country].filter(
    Boolean,
  );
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
    adminEventUrl: adminEventUrl(eventId),
    eventId,
    roundLogo: process.env.ROUND_LOGO,
  };
};

const splitChangeRequestSections = (sections = '') =>
  String(sections || '')
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);

const splitChangeRequestDetails = (details = '') =>
  String(details || '')
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);

const normalizeRequestedFields = (requestedFields = []) =>
  Array.isArray(requestedFields)
    ? requestedFields
        .map((field) => ({
          key: String(field?.key || '').trim(),
          label: String(field?.label || '').trim(),
          value: String(field?.value || '').trim(),
        }))
        .filter((field) => field.key && field.label && field.value)
    : [];

const sendEventModerationToHost = async (
  eventId,
  { decision, source, notes, pendingAdminReview },
) => {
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
        return 'Great news — your event is approved and visible on Workleisure';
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
    await sendEmail(email, `Event created: ${data.eventTitle}`, 'event_created_host', data, {
      isTransactional: true,
    });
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
      qrCodeBase64: userDoc.qrCodeBase64 || null,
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

const notifyUserJoinedEvent = async (eventId, userId, bookedSeats = 1, qrCodeBase64 = null) => {
  const user = await User.findById(userId).select('name email').lean();
  if (!user?.email) {
    logger.warn(
      `[EVENT_EMAIL] Cannot send join email — user has no email | userId: ${userId} | eventId: ${eventId}`,
    );
    return;
  }
  await sendEventJoinConfirmation(eventId, { ...user, bookedSeats, qrCodeBase64 });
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
    await sendEmail(toEmail, timingSubject(timingKey, data.eventTitle), 'event_reminder', data, {
      isTransactional: true,
    });
  });
};

const sendEventDiscoveryBroadcast = async (userDoc, eventId) => {
  if (!userDoc || !userDoc.email || !userDoc._id) return;
  await safeSend('sendEventDiscoveryBroadcast', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = {
      ...buildTemplateData(populated),
      recipientName: userDoc.name || userDoc.email.split('@')[0],
      isVerified: Boolean(userDoc.isVerified),
      otpFlowHint:
        'Open the event link and sign in with your email. We will send you a one-time code (OTP) that is valid for 1 minute to verify and continue.',
    };

    const notificationTitle = `Happening today: ${data.eventTitle}`;
    const notificationMessage = `Event starting soon: ${data.eventTitle}`;

    await createAndQueueNotification(
      userDoc._id,
      NOTIFICATION_TYPES.GENERAL || 'GENERAL',
      'general_notification',
      { message: notificationMessage },
      notificationTitle,
      notificationMessage,
      {
        eventId: data.eventId,
        eventTitle: data.eventTitle,
        type: 'event_discovery_broadcast',
      },
      null,
      notificationTitle,
      'event_discovery_broadcast',
      data,
    );
  });
};

const sendEventChangeRequestToAdmins = async (eventId, changeRequest = {}) => {
  await safeSend('sendEventChangeRequestToAdmins', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;

    const admins = await User.find({ role: 'admin', isDeleted: false }).select('name email').lean();
    if (!admins.length) return;

    const data = {
      ...buildTemplateData(populated),
      requestedFieldRows: normalizeRequestedFields(changeRequest.requestedFields),
      recipientName: 'Admin',
      hostEmail: populated.host?.email || '',
      hasRequestedSections: splitChangeRequestSections(changeRequest.sections).length > 0,
      requestedAtLine: changeRequest.requestedAt
        ? new Date(changeRequest.requestedAt).toLocaleString('en-IN', {
            dateStyle: 'long',
            timeStyle: 'short',
            timeZone: TZ,
          })
        : '',
      requestedSectionsLine: String(changeRequest.sections || '').trim() || 'Not specified',
      requestedSectionsList: splitChangeRequestSections(changeRequest.sections),
      requestDetails: String(changeRequest.details || '').trim() || 'No details provided',
      hasRequestDetailLines: splitChangeRequestDetails(changeRequest.details).length > 0,
      requestDetailLines: splitChangeRequestDetails(changeRequest.details),
      requestedImages: Array.isArray(changeRequest.images)
        ? changeRequest.images.filter(Boolean)
        : [],
      hasRequestedFieldRows: normalizeRequestedFields(changeRequest.requestedFields).length > 0,
      hasRequestedImages:
        Array.isArray(changeRequest.images) && changeRequest.images.filter(Boolean).length > 0,
    };

    await Promise.all(
      admins
        .filter((admin) => admin?.email)
        .map((admin) =>
          sendEmail(
            admin.email,
            `Event change request: ${data.eventTitle}`,
            'event_change_request_admin',
            {
              ...data,
              recipientName: admin.name || 'Admin',
            },
            { isTransactional: true },
          ),
        ),
    );
  });
};

const sendEventUpdatedNotifications = async (eventId, options = {}) => {
  await safeSend('sendEventUpdatedNotifications', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;

    const data = buildTemplateData(populated);
    const changes = Array.isArray(options.changes) ? options.changes : [];
    const hasChanges = changes.length > 0;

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

    if (populated.venue?.email && String(populated.venue.email).includes('@')) {
      recipients.push({
        email: populated.venue.email,
        name: populated.venue.name || 'there',
        audience: 'entity',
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
        source.findIndex(
          (item) => String(item.email).toLowerCase() === String(recipient.email).toLowerCase(),
        ) === index,
    );

    // --- Batch Sending (Audit Fix: Prevents SES/Server Overload) ---
    const BATCH_SIZE = 10;
    for (let i = 0; i < uniqueRecipients.length; i += BATCH_SIZE) {
      const batch = uniqueRecipients.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map((recipient) => {
          return sendEmail(
            recipient.email,
            `Updated event details: ${data.eventTitle}`,
            'event_updated',
            {
              ...data,
              recipientName: recipient.name,
              isHost: recipient.audience === 'host',
              hasChanges,
              changes,
            },
            { isTransactional: true },
          );
        }),
      );
      // Optional: brief delay between batches to respect SES rate limits
      if (i + BATCH_SIZE < uniqueRecipients.length) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
  });
};

const sendNewEventBroadcastAlert = async (eventId) => {
  await safeSend('sendNewEventBroadcastAlert', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    if (String(populated.status || '').trim() !== 'Approved') return;
    if (String(populated.visibility || '').trim() !== 'public') return;

    const data = buildTemplateData(populated);
    const hostId = populated.hostId?.toString?.() || String(populated.hostId || '');
    const recipients = await User.find({
      isDeleted: false,
      isBlocked: { $ne: true },
      isVerified: true,
      role: { $ne: 'admin' },
      _id: { $ne: hostId || null },
    }).select('_id name isVerified');

    if (!recipients.length) return;

    const notificationTitle = `New approved event: ${data.eventTitle}`;
    const notificationMessage =
      `A new event has been approved on WorkLeisure and is now open for joining.\n\n` +
      `Event: ${data.eventTitle}\n` +
      `Date: ${data.dateLine || '-'}\n` +
      `Time: ${data.timeLine || '-'}\n` +
      `Venue: ${data.venueName || '-'}\n` +
      `Address: ${data.venueAddress || '-'}\n` +
      `Join Event: ${data.joinUrl}\n\n` +
      `You can join now from the link above.`;

    await Promise.allSettled(
      recipients.map((recipient) =>
        createAndQueueNotification(
          recipient._id,
          NOTIFICATION_TYPES.GENERAL,
          'general_notification',
          { message: notificationMessage },
          notificationTitle,
          notificationMessage,
          {
            eventId: data.eventId,
            eventTitle: data.eventTitle,
            dateLine: data.dateLine,
            timeLine: data.timeLine,
            venueName: data.venueName,
            venueAddress: data.venueAddress,
            path: `/events/${data.eventId}`,
            type: 'new_event_broadcast',
          },
          null,
          notificationTitle,
          'event_discovery_broadcast',
          {
            ...data,
            recipientName: recipient.name || 'there',
            isVerified: Boolean(recipient.isVerified),
            otpFlowHint:
              'Open the event link and sign in with your email. We will send you a one-time code (OTP) to verify and continue if needed.',
          },
        ),
      ),
    );
  });
};

const sendEventThankYouEmail = async (eventDoc, usersToThank) => {
  await safeSend('sendEventThankYouEmail', async () => {
    const data = buildTemplateData(eventDoc);
    await Promise.all(
      usersToThank.map((user) => {
        if (!user.email) return Promise.resolve();
        return sendEmail(
          user.email,
          `Thank you for attending: ${data.eventTitle}`,
          'event_thank_you',
          {
            ...data,
            recipientName: user.name || 'there',
            frontendUrl: frontendBaseUrl() + '/events',
          },
          { isTransactional: true },
        );
      }),
    );
  });
};

const sendEventBroadcastEmail = async (eventDoc, usersToBroadcast) => {
  await safeSend('sendEventBroadcastEmail', async () => {
    const data = buildTemplateData(eventDoc);
    await Promise.all(
      usersToBroadcast.map((user) => {
        if (!user.email) return Promise.resolve();
        return sendEmail(
          user.email,
          `New Event: ${data.eventTitle}`,
          'event_broadcast',
          {
            ...data,
            recipientName: user.name || 'there',
          },
          { isTransactional: true },
        );
      }),
    );
  });
};

const TZ_FORMAT = { dateStyle: 'long', timeStyle: 'short', timeZone: TZ };

const sendEventInviteEmail = async (eventId, invite, inviterName) => {
  await safeSend('sendEventInviteEmail', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = buildTemplateData(populated);
    const inviteUrl = `${frontendBaseUrl()}/events/${encodeURIComponent(data.eventId)}?invite=${encodeURIComponent(invite.token)}`;
    const expiresAtFormatted = invite.expiresAt
      ? new Date(invite.expiresAt).toLocaleString('en-IN', TZ_FORMAT)
      : null;
    const recipientName = invite.email.split('@')[0];
    await sendEmail(
      invite.email,
      `You're invited: ${data.eventTitle}`,
      'event_invite',
      {
        ...data,
        recipientName,
        inviterName: inviterName || data.hostName,
        inviteUrl,
        expiresAtFormatted,
      },
      { isTransactional: true },
    );
  });
};

const sendEventInviteRequestConfirmation = async (eventId, userDoc) => {
  await safeSend('sendEventInviteRequestConfirmation', async () => {
    if (!userDoc?.email) return;
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = buildTemplateData(populated);
    const recipientName = userDoc.name || userDoc.email.split('@')[0];
    await sendEmail(
      userDoc.email,
      `Invite Request Under Review: ${data.eventTitle}`,
      'event_invite_request_confirmation',
      {
        ...data,
        recipientName,
      },
      { isTransactional: true },
    );
  });
};

const sendEventInviteRequestNotifyHost = async (eventId, invite, userDoc) => {
  await safeSend('sendEventInviteRequestNotifyHost', async () => {
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const hostEmail = populated.host?.email;
    if (!hostEmail) return;
    const data = buildTemplateData(populated);
    const requesterName = userDoc.name || userDoc.email.split('@')[0];
    const userNoteText = invite.userNote ? `\n\nNote from requester:\n"${invite.userNote}"` : '';
    await sendEmail(
      hostEmail,
      `New Invite Request: ${data.eventTitle}`,
      'event_invite_request_notify_host',
      {
        ...data,
        hostName: data.hostName,
        requesterName,
        requesterEmail: userDoc.email,
        userNoteText: invite.userNote || '',
        dashboardUrl: publicEventUrl(eventId),
      },
      { isTransactional: true },
    );
  });
};

const sendEventInviteRequestRejected = async (eventId, invite) => {
  await safeSend('sendEventInviteRequestRejected', async () => {
    if (!invite.email) return;
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = buildTemplateData(populated);
    const recipientName = invite.email.split('@')[0];
    const adminNoteText = invite.adminNote ? `\n\nNote from host:\n"${invite.adminNote}"` : '';
    await sendEmail(
      invite.email,
      `Update on your invite request: ${data.eventTitle}`,
      'event_invite_request_rejected',
      {
        ...data,
        recipientName,
        adminNoteText: invite.adminNote || '',
        frontendUrl: frontendBaseUrl() + '/events',
      },
      { isTransactional: true },
    );
  });
};

const sendEventInviteApprovedEmail = async (eventId, invite) => {
  await safeSend('sendEventInviteApprovedEmail', async () => {
    if (!invite.email) return;
    const populated = await loadEventForEmail(eventId);
    if (!populated) return;
    const data = buildTemplateData(populated);
    const recipientName = invite.email.split('@')[0];
    await sendEmail(
      invite.email,
      `Your invite request is approved: ${data.eventTitle}`,
      'event_invite_request_approved',
      {
        ...data,
        recipientName,
      },
      { isTransactional: true },
    );
  });
};

const sendEventDeletedByAdminToHost = async (eventDoc, hostUser = null, adminNote = '') => {
  await safeSend('sendEventDeletedByAdminToHost', async () => {
    let host = hostUser;
    if (!host?.email && eventDoc.hostId) {
      host = await User.findById(eventDoc.hostId).select('name email').lean();
    }
    const email = host?.email;
    if (!email) {
      logger.warn(`[EVENT_EMAIL] Cannot send deletion email: host has no email | eventId: ${eventDoc._id}`);
      return;
    }

    const { dateLine, timeLine } = formatRange(eventDoc.startDateTime, eventDoc.endDateTime);
    const recipientName = host.name || email.split('@')[0];
    const data = {
      eventTitle: eventDoc.title || 'Event',
      dateLine,
      timeLine,
      venueName: eventDoc.venueName || '',
      recipientName,
      showNotes: Boolean(adminNote && String(adminNote).trim()),
      adminNote: String(adminNote || '').trim(),
    };

    await sendEmail(
      email,
      `Your Event "${data.eventTitle}" was deleted by Admin`,
      'event_deleted_by_admin',
      data,
      { isTransactional: true },
    );
  });
};

module.exports = {
  formatRange,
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
  sendNewEventBroadcastAlert,
  sendEventThankYouEmail,
  sendEventBroadcastEmail,
  sendEventInviteEmail,
  sendEventInviteRequestConfirmation,
  sendEventInviteRequestNotifyHost,
  sendEventInviteRequestRejected,
  sendEventInviteApprovedEmail,
  sendEventDeletedByAdminToHost,
};
