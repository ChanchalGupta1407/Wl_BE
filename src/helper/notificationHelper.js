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



async function createBookingNotification(customerId, entityOwnerId, bookingId, bookingDetails = {}) {
  const {
    customerName = 'Customer',
    ownerName = 'Owner',
    entityName = 'Workspace',
    bookingDate = '',
    bookingTime = '',
    guests = 1,
    bookingType = 'Day',
    amount = 0,
  } = bookingDetails;

  // Notify the customer (in-app + email)
  await createAndQueueNotification(
    customerId,
    Booking,
    'booking_created_customer',
    {},
    'Booking Confirmation',
    'Your booking has been created.',
    { bookingId: bookingId.toString() },
    bookingId,
    // Email params for the customer
    `Booking Confirmed – ${entityName}`,
    'bookingCreatedConfirmation',
    {
      name: customerName,
      entityName,
      bookingDate,
      bookingTime,
    },
  );

  // Notify the entity owner (in-app + email)
  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_created_owner',
    {},
    'New Booking',
    'You have a new booking.',
    { bookingId: bookingId.toString(), customerId: customerId.toString() },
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

async function notifyBookingStatusChange(customerId, entityOwnerId, bookingId, newStatus) {
  let fcmTitleCustomer = 'Booking Status Update';
  let fcmTitleOwner = 'Booking Status Update';

  await createAndQueueNotification(
    customerId,
    Booking,
    'booking_status_customer',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleCustomer,
    `Your booking has been ${newStatus.toLowerCase()}.`,
    { bookingId: bookingId.toString(), newStatus: newStatus },
    bookingId,
  );

  return await createAndQueueNotification(
    entityOwnerId,
    Booking,
    'booking_status_owner',
    { newStatus: newStatus.toLowerCase() },
    fcmTitleOwner,
    `A booking has been ${newStatus.toLowerCase()} by the customer.`,
    { bookingId: bookingId.toString(), newStatus: newStatus, customerId: customerId.toString() },
    bookingId,
  );
}

// notify all professionals about new offers
const notifyProfessionals = async (professionals, title, body) => {
  try {
    for (const prof of professionals) {
      await sendNotification(prof._id, prof.fcmToken, title, body, {
        // Added prof._id
        msg: `Hi ${prof.name}, a new offer has been posted: ${title}`,
      });
    }
  } catch (err) {
    console.error(err.message);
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
  userObject = null,
) {
  try {
    // Create a notification document first
    const newNotification = new Notification({
      recipient: userId,
      type: type,
      message: fcmBody, // Using fcmBody as a general message for now
      templateName: templateName,
      templateData: templateData,
      fcm: {
        title: fcmTitle,
        body: fcmBody,
        data: fcmData,
      },
      // email fields can be added here if needed
    });
    await newNotification.save();

    await sendNotificationDirectly({
      notificationId: newNotification._id,
      userId: userId,
      type: type,
      message: fcmBody, // This will be the message for socket.io
      fcmTitle: fcmTitle,
      fcmBody: fcmBody,
      fcmData: fcmData,
      // emailSubject, emailTemplateName, emailTemplateData can be passed if needed
    });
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
};

async function sendBookingReminder(booking) {
  try {
    const user = booking.user_id;
    const entity = booking.entity_id;
    const bookingTimeFormatted = new Date(
      `1970-01-01T${booking.booking_start_time}:00`,
    ).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const bookingDateFormatted = new Date(booking.booking_start_date).toLocaleDateString('en-GB');

    const entityName = entity?.business_name || entity?.name || 'WorkLeisure';

    await createAndQueueNotification(
      user?._id || user,
      'BOOKING_REMINDER',
      'booking_reminder',
      { entityName },
      'Booking Reminder',
      `Your booking at ${entityName} starts in 15 minutes.`,
      { bookingId: booking._id.toString() },
      booking._id,
    );

    try {
      const wifi = await getWifiCredentials(entity._id);

      const lat = entity?.location?.coordinates?.[1];
      const lng = entity?.location?.coordinates?.[0];

      let googleMapLink = null;

      if (lat !== undefined && lng !== undefined) {
        googleMapLink = `https://www.google.com/maps?q=${lat},${lng}`;
      }

      if (user?.email && wifi?.ssid && wifi?.password) {
        await sendEmail(
          user.email,
          `Reminder: Your booking at ${entityName} starts soon`,
          'bookingReminderWifi',
          {
            name: user.name,
            entityName,
            bookingTimeFormatted,
            bookingDateFormatted,
            wifiSSID: wifi.ssid,
            wifiPassword: wifi.password,
            googleMapLink,
          },
        );
      }
    } catch (wifiErr) {
      console.error('WiFi reminder email failed:', wifiErr);
    }
  } catch (error) {
    console.error('Reminder notification error:', error);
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
  } = orderDetails;

  // Notify entity owner (real-time + push + in-app)
  await createAndQueueNotification(
    entityOwnerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_placed_owner',
    { customerName, orderNumber, itemCount, totalAmount },
    '🔔 New Food Order!',
    `${customerName} placed an order (${itemCount} item${itemCount !== 1 ? 's' : ''}) — ₹${totalAmount}`,
    {
      orderId: orderId?.toString(),
      orderNumber,
      type: 'food_order_new',
    },
    null, // no bookingId
    `New Food Order #${orderNumber} – ${entityName}`,
    'food_order_placed_owner_email',
    {
      ownerName: 'Owner',
      customerName,
      orderNumber,
      itemCount,
      totalAmount,
      entityName,
    },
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
      hour: '2-digit', minute: '2-digit', hour12: true,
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
  } = orderDetails;

  // Notify customer
  await createAndQueueNotification(
    customerId,
    NOTIFICATION_TYPES.FOOD_ORDER,
    'food_order_cancelled_customer',
    { orderNumber, entityName, reason },
    'Order Cancelled',
    `Your order #${orderNumber} at ${entityName} has been cancelled.${reason ? ` Reason: ${reason}` : ''}`,
    {
      orderId: orderId?.toString(),
      orderNumber,
      type: 'food_order_cancelled',
    },
  );

  // Notify entity owner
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
    },
  );
}

