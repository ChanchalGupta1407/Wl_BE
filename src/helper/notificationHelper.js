require('dotenv').config();
const admin = require('firebase-admin');
const User = require('../models/user');
const { Booking, Accepted, Rejected } = require('../constants');
const { NOTIFICATION_TYPES } = require('../config/notificationTypes');
const { createAndQueueNotification } = require('../services/notificationService');
const logger = require('../utils/logger'); // Import the logger
const { sendNotificationDirectly } = require('../utils/queue'); // Import sendNotificationDirectly
const Notification = require('../models/notification'); // Import Notification model
const { sendEmail } = require('../helper/emailService');
const { getWifiCredentials } = require('../services/wifiService');

const { sendNotification } = require('../utils/fcmSender');
const { formatTimeIST, formatDateIST } = require('../utils/dateFormatters');

async function createBookingNotification(
  customerId,
  entityOwnerId,
  bookingId,
  bookingDetails = {},
) {
  const {
    customerName = 'Customer',
    ownerName = 'Owner',
    entityName = 'Workspace',
    bookingDate = '',
    bookingTime = '',
    guests = 1,
    bookingType = 'Day',
    amount = 0,
    entityId,
  } = bookingDetails;

  let wifi = null;
  if (entityId) {
    try {
      wifi = await getWifiCredentials(entityId);
    } catch (err) {
      logger.error('Failed to get wifi credentials for confirmation email: %O', err);
    }
  }

  // Notify the customer (in-app + email)
  console.log(`[DEBUG] Publishing Customer Notification for ${customerId}`);
  await createAndQueueNotification(
    customerId,
    Booking,
    'booking_created_customer',
    {},
    'Booking Confirmation',
    'Your booking has been created.',
    {
      bookingId: bookingId.toString(),
      entityId: (entityId || '').toString(),

      promptCommunityCheckIn: true,
      url: '/booking/my-bookings',
    },
    bookingId,
    // Email params for the customer
    `Booking Confirmed – ${entityName}`,
    'bookingCreatedConfirmation',
    {
      name: customerName,
      entityName,
      bookingDate,
      bookingTime,
      wifiSSID: wifi?.ssid,
      wifiPassword: wifi?.password,
      guests,
      bookingType,
      amount,
    },
  );

  // Notify the entity owner (in-app + email)
  console.log(`[DEBUG] Publishing Owner Notification for ${entityOwnerId}`);
  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_created_owner',
    {},
    'New Booking',
    'You have a new booking.',
    {
      bookingId: bookingId.toString(),
      customerId: customerId.toString(),
      url: '/entity-manager/all-bookings',
    },
    bookingId,
    // Email params for the owner
    `New Booking Received – ${customerName}`,
    'new_booking_owner_email',
    {
      ownerName,
      customerName,
      entityName,
      bookingDate,
      bookingTime,
      guests,
      bookingType,
      amount,
    },
  );
}

async function notifyBookingStatusChange(
  customerId,
  entityOwnerId,
  bookingId,
  newStatus,
  notifyCustomer = true,
) {
  let fcmTitleCustomer = 'Booking Status Update';
  let fcmTitleOwner = 'Booking Status Update';

  if (notifyCustomer) {
    await createAndQueueNotification(
      customerId,
      Booking,
      'booking_status_customer',
      { newStatus: newStatus.toLowerCase() },
      fcmTitleCustomer,
      `Your booking has been ${newStatus.toLowerCase()}.`,
      { bookingId: bookingId.toString(), newStatus: newStatus, url: '/booking/my-bookings' },
      bookingId,
      `Booking Status Update - ${newStatus}`,
      'general_notification',
      { message: `Your booking has been ${newStatus.toLowerCase()}.` },
    );
  }

  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_status_owner',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleOwner,
    `A booking has been ${newStatus.toLowerCase()} by the customer.`,
    {
      bookingId: bookingId.toString(),
      newStatus: newStatus,
      customerId: customerId.toString(),
      url: '/entity-manager/all-bookings',
    },
    bookingId,
    `Booking Status Update - ${newStatus}`,
    'general_notification',
    { message: `A booking has been ${newStatus.toLowerCase()} by the customer.` },
  );
}

// notify all professionals about new offers
const notifyProfessionals = async (professionals, title, body) => {
  try {
    for (const prof of professionals) {
      // Use createAndQueueNotification for robust, multi-channel delivery
      await createAndQueueNotification(
        prof._id,
        NOTIFICATION_TYPES.PROMOTIONAL,
        'general_notification',
        { message: body },
        title,
        body,
        { type: 'offer', url: '/workspace' },
      );
    }
  } catch (err) {
    logger.error('notifyProfessionals Error: %s', err.message);
  }
};

async function sendGeneralNotification(
  userId,
  type,
  templateName,
  templateData = {},
  fcmTitle,
  fcmBody,
  fcmData = {},
  emailSubject = null,
  emailTemplateName = null,
  emailTemplateData = {},
) {
  try {
    // Standardized to use the centralized notification service
    return await createAndQueueNotification(
      userId,
      type,
      templateName,
      templateData,
      fcmTitle,
      fcmBody,
      fcmData,
      null, // bookingId
      emailSubject,
      emailTemplateName,
      emailTemplateData,
    );
  } catch (error) {
    logger.error('Error in sendGeneralNotification:', error);
  }
}

module.exports = {
  sendNotification,
  notifyProfessionals,
  createBookingNotification,
  notifyBookingStatusChange,
  sendGeneralNotification,
  sendBookingReminder,
  notifyFoodOrderPlaced,
  notifyFoodOrderStatusUpdate,
  notifyFoodOrderCancelled,
  notifyWaiterCalled,
};

async function sendBookingReminder(booking, minutesLeft = 15) {
  try {
    const timeText = minutesLeft <= 0 ? 'now' : `in ${minutesLeft} minutes`;
    const user = booking.user_id;
    const entity = booking.entity_id;
    const bookingTimeFormatted = formatTimeIST(booking.starts_at);
    const bookingDateFormatted = formatDateIST(booking.starts_at);

    const entityName = entity?.business_name || entity?.name || 'WorkLeisure';
    const customerName = user?.name || 'Professional';

    // 1. Notify the customer (in-app)
    await createAndQueueNotification(
      user?._id || user,
      'BOOKING_REMINDER',
      'booking_reminder',
      { entityName },
      'Booking Reminder',
      `Your booking at ${entityName} starts ${timeText}.`,
      {
        bookingId: booking._id.toString(),
        entityId: entity._id.toString(),
        promptCommunityCheckIn: true,
        url: '/booking/my-bookings',
      },
      booking._id,
    );

    // Fetch Entity Data to ensure we have location and owner details
    let entityDoc = null;
    try {
      const Entity = require('../models/entity');
      entityDoc = await Entity.findById(entity._id || entity)
        .select('owner name business_name location address')
        .populate('owner');
    } catch (err) {
      logger.error('Failed to fetch entity details for reminder: %O', err);
    }

    // 2. Notify the entity owner (in-app + email)
    if (entityDoc?.owner) {
      try {
        await createAndQueueNotification(
          entityDoc.owner._id,
          'BOOKING_REMINDER',
          'booking_reminder',
          { entityName },
          'Upcoming Booking Reminder',
          `A booking by ${customerName} at ${entityName} starts ${timeText}.`,
          {
            bookingId: booking._id.toString(),
            customerId: (user?._id || user).toString(),
            url: '/entity-manager/all-bookings',
          },
          booking._id,
          // Email params for the entity owner
          `Reminder: Booking at ${entityName} starts soon`,
          'booking_reminder_owner_email',
          {
            ownerName: entityDoc.owner.name || 'Owner',
            customerName,
            entityName,
            bookingDate: bookingDateFormatted,
            bookingTime: bookingTimeFormatted,
          },
        );
      } catch (ownerErr) {
        logger.error('Entity owner reminder notification failed: %O', ownerErr);
      }
    }

    // 3. Send reminder email to the customer (with WiFi if available, basic otherwise)
    try {
      let wifi = null;
      try {
        wifi = await getWifiCredentials(entity._id || entity);
      } catch (wifiErr) {
        // WiFi not configured for this entity, continue with basic template
      }

      const lat = entityDoc?.location?.coordinates?.[1];
      const lng = entityDoc?.location?.coordinates?.[0];

      let googleMapLink = null;

      if (lat !== undefined && lng !== undefined) {
        googleMapLink = `https://www.google.com/maps?q=${lat},${lng}`;
      }

      if (user?.email) {
        if (wifi?.ssid && wifi?.password) {
          // Send email with WiFi details
          await sendEmail(
            user.email,
            `Reminder: Your booking at ${entityName} starts soon`,
            'bookingReminderWifi',
            {
              name: user.name,
              entityName,
              bookingTimeFormatted,
              bookingDateFormatted,
              minutesLeftText: timeText,
              wifiSSID: wifi.ssid,
              wifiPassword: wifi.password,
              googleMapLink,
            },
          );
        } else {
          // Send basic reminder email (no WiFi)
          await sendEmail(
            user.email,
            `Reminder: Your booking at ${entityName} starts soon`,
            'bookingReminderBasic',
            {
              name: user.name,
              entityName,
              bookingTimeFormatted,
              bookingDateFormatted,
              minutesLeftText: timeText,
              googleMapLink,
            },
          );
        }
      }
    } catch (emailErr) {
      logger.error('Reminder email failed: %O', emailErr);
    }
  } catch (error) {
    logger.error('Reminder notification error: %O', error);
    throw error;
  }
}

// ─── FOOD ORDER NOTIFICATIONS ─────────────────────────────────────────────────

const FOOD_STATUS_LABELS = {
  PLACED: 'placed',
  CONFIRMED: 'confirmed',
  PREPARING: 'being prepared',
  READY: 'ready for pickup',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
};

/**
 * Notify entity owner when a new food order is placed
 */
async function notifyFoodOrderPlaced(entityOwnerId, orderDetails = {}) {
  const {
    orderId,
    orderNumber = '',
    customerName = 'Customer',
    entityName = 'your workspace',
    itemCount = 0,
    totalAmount = 0,
    isScheduled = false,
    scheduledFor = null,
  } = orderDetails;

  let fcmTitle = '🔔 New Food Order!';
  let fcmBody = `${customerName} placed an order (${itemCount} item${itemCount !== 1 ? 's' : ''}) — ₹${totalAmount}`;

  if (isScheduled && scheduledFor) {
    const scheduledTime = new Date(scheduledFor).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const scheduledDate = new Date(scheduledFor).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
    });
    fcmTitle = '📅 Scheduled Food Order!';
    fcmBody = `${customerName} pre-ordered (${itemCount} item${itemCount !== 1 ? 's' : ''}) — ₹${totalAmount}. Prepare by ${scheduledTime}, ${scheduledDate}`;
  }

  // Notify entity owner (real-time + push + in-app)
  await createAndQueueNotification(
    entityOwnerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_placed_owner',
    {
      customerName,
      orderNumber,
      itemCount,
      totalAmount,
      isScheduled,
      scheduledFor: scheduledFor?.toString(),
    },
    fcmTitle,
    fcmBody,
    {
      orderId: orderId?.toString(),
      orderNumber,
      type: isScheduled ? 'food_order_scheduled' : 'food_order_new',
      isScheduled: isScheduled.toString(),
      scheduledFor: scheduledFor?.toISOString() || '',
      url: '/entity-manager/food-orders',
    },
    null, // no bookingId
    `${isScheduled ? 'Scheduled' : 'New'} Food Order #${orderNumber} – ${entityName}`,
    'food_order_placed_owner_email',
    {
      ownerName: 'Owner',
      customerName,
      orderNumber,
      itemCount,
      totalAmount,
      entityName,
      isScheduled,
      scheduledFor: scheduledFor ? new Date(scheduledFor).toLocaleString('en-IN') : '',
    },
  );
}

/**
 * Notify the entity owner that a seated customer is asking for a waiter.
 *
 * Urgent, in-venue and short-lived, so this deliberately ships FCM + socket + in-app only.
 * Email is skipped (`emailSubject`/`emailTemplateName` left null, which queue.js cleanly SKIPs) —
 * nobody reads email inside the ~60s this alert stays relevant.
 */
async function notifyWaiterCalled(entityOwnerId, details = {}) {
  const {
    bookingId,
    entityId,
    customerName = 'A customer',
    tableNo = '',
    entityName = 'your workspace',
  } = details;

  const tableLabel = tableNo ? `Table ${tableNo}` : 'an unassigned table';

  await createAndQueueNotification(
    entityOwnerId,
    NOTIFICATION_TYPES.CALL_WAITER,
    'call_waiter_owner',
    { customerName, tableNo, entityName },
    '🙋 Waiter Requested',
    `${customerName} at ${tableLabel} is asking for a waiter.`,
    {
      bookingId: bookingId?.toString(),
      entityId: entityId?.toString(),
      tableNo: String(tableNo || ''),
      type: 'call_waiter',
      url: '/entity-manager/all-bookings',
    },
    bookingId || null,
    null, // emailSubject — intentionally no email, see doc comment
    null, // emailTemplateName
  );
}

/**
 * Notify customer when their food order status changes
 */
async function notifyFoodOrderStatusUpdate(customerId, orderDetails = {}) {
  const {
    orderId,
    orderNumber = '',
    entityName = 'Workspace',
    newStatus = 'CONFIRMED',
    estimatedReadyTime = null,
  } = orderDetails;

  const statusLabel = FOOD_STATUS_LABELS[newStatus] || newStatus.toLowerCase();

  let fcmBody = `Your order #${orderNumber} at ${entityName} is ${statusLabel}.`;
  if (newStatus === 'READY') {
    fcmBody = `🎉 Your order #${orderNumber} at ${entityName} is ready for pickup!`;
  } else if (newStatus === 'PREPARING' && estimatedReadyTime) {
    const eta = new Date(estimatedReadyTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    fcmBody = `👨‍🍳 Your order #${orderNumber} is being prepared. Estimated ready by ${eta}.`;
  }

  await createAndQueueNotification(
    customerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_status_customer',
    { orderNumber, newStatus: statusLabel, entityName },
    'Order Update',
    fcmBody,
    {
      orderId: orderId?.toString(),
      orderNumber,
      newStatus,
      type: 'food_order_update',
      url: '/booking/my-bookings',
    },
  );
}

/**
 * Notify on food order cancellation (both parties)
 */
async function notifyFoodOrderCancelled(customerId, entityOwnerId, orderDetails = {}) {
  const {
    orderId,
    orderNumber = '',
    entityName = 'Workspace',
    customerName = 'Customer',
    cancelledBy = 'customer', // 'customer' or 'entity'
    reason = '',
    // { amount, timeline, status } — present when money is owed back to the customer.
    refund = null,
  } = orderDetails;

  const cancelledByRestaurant = cancelledBy === 'entity';
  const headline = cancelledByRestaurant
    ? `Your order #${orderNumber} at ${entityName} was rejected by the restaurant.`
    : `Your order #${orderNumber} at ${entityName} has been cancelled.`;

  // A paid order that is cancelled owes the customer money, and telling them how much and
  // by when is the whole point. Email args (9-11) are what unlock the refundNotification
  // template — without them src/utils/queue.js skips email entirely.
  const emailArgs =
    refund?.amount > 0
      ? buildRefundEmailArgs({ ...refund, customerName, headline, reason })
      : [
          'Food Order Cancelled - WorkLeisure',
          'food_order_cancelled_customer_email',
          {
            customerName: customerName || 'Customer',
            entityName: entityName || 'Workspace',
            orderNumber: orderNumber,
            headline: headline,
            reason: reason,
          },
        ];

  // Notify customer
  await createAndQueueNotification(
    customerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_cancelled_customer',
    { orderNumber, entityName, reason },
    'Order Cancelled',
    `${headline}${reason ? ` Reason: ${reason}` : ''}${
      refund?.amount > 0 ? ` A refund of ₹${refund.amount} has been initiated.` : ''
    }`,
    {
      orderId: orderId?.toString(),
      orderNumber,
      type: 'food_order_cancelled',
      // Direct user to food orders page where the Claim Refund button lives
      url: refund?.status === 'pending_user_choice' ? '/booking/food-orders' : '/booking/my-bookings',
      refundAmount: refund?.amount || 0,
      refundStatus: refund?.status || 'none',
      ...(refund?.status === 'pending_user_choice' && {
        refundOptions: ['credits', 'original'],
        refundChoicePrompt: 'Please choose how you would like to receive your refund.',
      }),
    },
    null,
    ...emailArgs,
  );

  // Notify entity owner. Venues onboarded by a referral partner have no owner — that must
  // not suppress the customer's notification above, which is the one carrying the refund.
  if (!entityOwnerId) return;

  await createAndQueueNotification(
    entityOwnerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_cancelled_owner',
    { orderNumber, customerName, reason },
    'Order Cancelled',
    `Order #${orderNumber} from ${customerName} has been cancelled.${reason ? ` Reason: ${reason}` : ''}`,
    {
      orderId: orderId?.toString(),
      orderNumber,
      type: 'food_order_cancelled',
      url: '/entity-manager/food-orders',
    },
    null,
    'Food Order Cancelled - WorkLeisure',
    'food_order_cancelled_owner_email',
    {
      ownerName: 'Owner',
      customerName,
      orderNumber,
      reason,
    }
  );
}

/**
 * Positional args 9-11 of createAndQueueNotification: emailSubject, emailTemplateName,
 * emailTemplateData. Kept in one place so the refund email cannot drift between callers.
 */
function buildRefundEmailArgs({ customerName, amount, timeline, headline, reason }) {
  const settlement =
    timeline === 'credits'
      ? 'The amount has been returned to your WorkLeisure credits and is available to use right away.'
      : timeline === 'pending_user_choice'
      ? 'Please check your orders dashboard to claim your refund to your preferred destination.'
      : `The amount will be returned to your original payment method within ${timeline}.`;

  return [
    'Refund Initiated - WorkLeisure',
    'refundNotification',
    {
      name: customerName || 'there',
      refundAmount: amount,
      reason: reason || headline,
      timeline: timeline === 'credits' ? 'Available now as credits' : timeline,
      message: `${headline} ${settlement}`,
    },
  ];
}
