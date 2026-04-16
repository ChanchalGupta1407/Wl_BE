const { runBookingCompletion } = require('../cron/bookingCompletionCron');
const { runBookingReminder } = require('../cron/bookingReminderCron');
const { runCreditExpiryCheck } = require('../cron/creditExpiryCron');
const { runSubscriptionExpiryCheck } = require('../cron/subscriptionExpiryCron');
const { runPaymentRecovery } = require('../cron/paymentRecoveryCron');
const { runSubscriptionRecovery } = require('../cron/subscriptionRecoveryCron');
const { runWalletTransactionExpiry } = require('../cron/walletTransactionExpiryCron');
const { runVendorPaymentReminder } = require('../cron/vendorPaymentReminderCron');
const logger = require('../utils/logger');

const cronJobs = [
  {
    id: 'bookingCompletion',
    name: 'Booking Completion',
    description: 'Marks bookings as COMPLETED if they have ended.',
    schedule: '0 * * * * (Every Hour)',
  },
  {
    id: 'bookingReminder',
    name: 'Booking Reminder',
    description: 'Sends reminders for bookings starting in ~15 minutes.',
    schedule: '* * * * * (Every Minute)',
  },
  {
    id: 'creditExpiry',
    name: 'Credit Point Expiry',
    description: 'Warns users of expiring credits and marks expired ones.',
    schedule: '0 9 * * * (Daily 9AM)',
  },
  {
    id: 'subscriptionExpiry',
    name: 'Subscription Expiry',
    description: 'Marks active subscriptions as expired if end date passed.',
    schedule: '0 * * * * (Every Hour)',
  },
  {
    id: 'paymentRecovery',
    name: 'Payment Recovery',
    description: 'Recovers orphaned payments: retries booking creation or issues auto-refund.',
    schedule: '*/5 * * * * (Every 5 Minutes)',
  },
  {
    id: 'subscriptionRecovery',
    name: 'Subscription Recovery',
    description:
      'Auto-activates stuck subscriptions where payment was captured but activation failed.',
    schedule: '*/10 * * * * (Every 10 Minutes)',
  },
  {
    id: 'walletTransactionExpiry',
    name: 'Wallet Transaction Expiry',
    description:
      'Recovers orphaned Send Money (QR) payments: completes transaction or issues auto-refund.',
    schedule: '*/15 * * * * (Every 15 Minutes)',
  },
  {
    id: 'vendorPaymentReminder',
    name: 'Vendor Payment Reminder',
    description: 'Reminds admins about weekly vendor payments for entities with positive balance.',
    schedule: '0 10 * * 1 (Mondays 10AM)',
  },
];

const listCrons = (req, res) => {
  res.status(200).json({ success: true, data: cronJobs });
};

const triggerCron = async (req, res) => {
  const { cronId } = req.body;

  try {
    let result;
    switch (cronId) {
      case 'bookingCompletion':
        result = await runBookingCompletion();
        break;
      case 'bookingReminder':
        result = await runBookingReminder();
        break;
      case 'creditExpiry':
        result = await runCreditExpiryCheck();
        break;
      case 'subscriptionExpiry':
        result = await runSubscriptionExpiryCheck();
        break;
      case 'paymentRecovery':
        result = await runPaymentRecovery();
        break;
      case 'subscriptionRecovery':
        result = await runSubscriptionRecovery();
        break;
      case 'walletTransactionExpiry':
        result = await runWalletTransactionExpiry();
        break;
      case 'vendorPaymentReminder':
        result = await runVendorPaymentReminder();
        break;
      default:
        return res.status(400).json({ success: false, message: 'Invalid Cron ID' });
    }

    res
      .status(200)
      .json({ success: true, message: `Cron ${cronId} triggered successfully.`, result });
  } catch (error) {
    logger.error('Error triggering cron %s: %O', cronId, error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to trigger cron job.', error: error.message });
  }
};

module.exports = {
  listCrons,
  triggerCron,
};
