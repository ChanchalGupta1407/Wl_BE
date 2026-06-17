const crypto = require('crypto');
const mongoose = require('mongoose');
const ActiveSubscription = require('../models/activeSubscription');
const WalletTransaction = require('../models/walletTransaction');
const PaymentTransaction = require('../models/paymentTransaction');
const EventRegistration = require('../models/eventRegistration');
const Event = require('../models/event');
const Entity = require('../models/entity');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const emailService = require('../helper/emailService');
const razorpayService = require('../services/razorpayService');
const pricingService = require('../services/pricingService');
const logger = require('../utils/logger');
const { syncEventRemainingSeats, reserveEventSeats } = require('../utils/eventSeatUtils');
const {
  assertEventPricingIntegrity,
  maybeNotifyEventJoin,
} = require('../utils/eventWorkflowUtils');

/**
 * @description Handles incoming webhooks from Razorpay to manage subscription lifecycle.
 * @route POST /api/v1/webhooks/razorpay
 * @access Public (Secured by webhook signature)
 */
exports.handleRazorpayWebhook = asyncErrorHandler(async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers['x-razorpay-signature'];

  // Add transaction logging immediately
  logger.info(
    `[TRANSACTION] [${new Date().toISOString()}] Action: handleRazorpayWebhook | Details: Received event ${req.body?.event || 'unknown'}`,
  );

  // 1. Validate the webhook signature
  try {
    const isValidSignature = razorpayService.verifyWebhookSignature(req.body, signature, secret);
    if (!isValidSignature) {
      return error(res, 400, 'Invalid signature.');
    }
  } catch (err) {
    return error(res, 500, 'Error validating webhook signature.', {
      error: err.message,
    });
  }

  // 2. Process the event
  const event = req.body.event;
  const payload = req.body.payload;

  switch (event) {
    case 'subscription.charged': {
      // This event occurs when a recurring payment is successfully charged.
      const subscriptionId = payload.subscription.entity.id;
      const paymentDetails = payload.payment.entity; // Correctly extract payment details

      const subscription = await ActiveSubscription.findOne({
        paymentGatewaySubscriptionId: subscriptionId,
      })
        .populate('subscriber') // Let refPath resolve the model (User, Entity, or Organisation)
        .populate('plan'); // Dynamically populate subscriber model

      if (subscription) {
        // Update the subscription period and last payment details
        const newEndDate = new Date(subscription.startDate);
        if (subscription.plan.period === 'day') {
          newEndDate.setDate(newEndDate.getDate() + 1);
        } else if (subscription.plan.period === 'week') {
          newEndDate.setDate(newEndDate.getDate() + 7);
        } else if (subscription.plan.period === 'month') {
          newEndDate.setMonth(newEndDate.getMonth() + 1);
        } else if (subscription.plan.period === 'year') {
          newEndDate.setFullYear(newEndDate.getFullYear() + 1);
        }

        subscription.status = 'active';
        subscription.endDate = newEndDate;
        subscription.nextBillingDate = newEndDate; // Assuming next billing is end of current period

        // Reset hour quota for the new billing cycle but carry over any excess un-used hours
        const quota = pricingService.getQuotaForPlan(subscription.plan.period);
        const totalHours = quota ? quota.maxHours : 0;
        subscription.usedHours = Math.max(0, (subscription.usedHours || 0) - totalHours);

        subscription.lastPayment = {
          paymentId: paymentDetails.id,
          amount: paymentDetails.amount / 100, // Convert from paise to rupees
          date: new Date(paymentDetails.created_at * 1000),
        };

        // Push this payment into payment history
        subscription.paymentHistory.push({
          paymentId: paymentDetails.id,
          amount: paymentDetails.amount / 100,
          currency: paymentDetails.currency,
          method: paymentDetails.method,
          status: 'captured',
          date: new Date(paymentDetails.created_at * 1000),
        });

        await subscription.save();

        let subscriberEmail;
        if (subscription.subscriberType === 'User') {
          subscriberEmail = subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Entity') {
          subscriberEmail =
            subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Organisation') {
          subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
        }

        if (subscriberEmail) {
          await emailService.sendEmail(
            subscriberEmail,
            'Subscription Payment Successful',
            'subscription_notification',
            {
              title: 'Subscription Payment Successful',
              name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
              message: `Your subscription payment of ${paymentDetails.amount / 100} INR was successful.`,
              planName: subscription.plan?.name || 'Subscription',
              year: new Date().getFullYear(),
              logo: process.env.LOGO_URL,
              roundLogo: process.env.ROUND_LOGO,
            },
          );
        }
      } else {
        logger.warn(
          "Webhook Warning: Received 'subscription.charged' for unknown subscription ID: %s",
          subscriptionId,
        );
      }
      break;
    }

    case 'subscription.cancelled': {
      // This event occurs when a subscription is cancelled from Razorpay's dashboard or via API.
      const cancelledSubscriptionId = payload.subscription.id;
      const subscription = await ActiveSubscription.findOneAndUpdate(
        { paymentGatewaySubscriptionId: cancelledSubscriptionId },
        { status: 'cancelled' },
        { new: true },
      )
        .populate('subscriber')
        .populate('plan');

      if (subscription) {
        let subscriberEmail;
        if (subscription.subscriberType === 'User') {
          subscriberEmail = subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Entity') {
          subscriberEmail =
            subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Organisation') {
          subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
        }

        if (subscriberEmail) {
          await emailService.sendEmail(
            subscriberEmail,
            'Subscription Cancelled',
            'subscription_notification',
            {
              title: 'Subscription Cancelled',
              name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
              message: 'Your subscription has been cancelled.',
              planName: subscription.plan?.name || 'Subscription',
              year: new Date().getFullYear(),
              logo: process.env.LOGO_URL,
              roundLogo: process.env.ROUND_LOGO,
            },
          );
        }
      }

      break;
    }

    case 'payment.failed': {
      const subscriptionId = payload.payment.entity.subscription_id;
      if (subscriptionId) {
        const subscription = await ActiveSubscription.findOne({
          paymentGatewaySubscriptionId: subscriptionId,
        })
          .populate('subscriber')
          .populate('plan');

        if (subscription) {
          subscription.status = 'past_due';
          await subscription.save();

          let subscriberEmail;
          if (subscription.subscriberType === 'User') {
            subscriberEmail = subscription.subscriber.email;
          } else if (subscription.subscriberType === 'Entity') {
            subscriberEmail =
              subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
          } else if (subscription.subscriberType === 'Organisation') {
            subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
          }

          if (subscriberEmail) {
            await emailService.sendEmail(
              subscriberEmail,
              'Subscription Payment Failed',
              'subscription_notification',
              {
                title: 'Subscription Payment Failed',
                name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
                message: 'Your subscription payment failed. Please update your payment method.',
                planName: subscription.plan?.name || 'Subscription',
                year: new Date().getFullYear(),
                logo: process.env.LOGO_URL,
                roundLogo: process.env.ROUND_LOGO,
              },
            );
          }
        }
      }
      break;
    }

    case 'subscription.halted': {
      const subscriptionId = payload.subscription.id;
      const subscription = await ActiveSubscription.findOne({
        paymentGatewaySubscriptionId: subscriptionId,
      })
        .populate('subscriber')
        .populate('plan');

      if (subscription) {
        subscription.status = 'past_due';
        await subscription.save();

        let subscriberEmail;
        if (subscription.subscriberType === 'User') {
          subscriberEmail = subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Entity') {
          subscriberEmail =
            subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Organisation') {
          subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
        }

        if (subscriberEmail) {
          await emailService.sendEmail(
            subscriberEmail,
            'Subscription Halted',
            'subscription_notification',
            {
              title: 'Subscription Halted',
              name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
              message: 'Your subscription has been halted due to payment failure. Please update your payment method.',
              planName: subscription.plan?.name || 'Subscription',
              year: new Date().getFullYear(),
              logo: process.env.LOGO_URL,
              roundLogo: process.env.ROUND_LOGO,
            },
          );
        }
      }
      break;
    }

    case 'subscription.resumed': {
      const subscriptionId = payload.subscription.id;
      const subscription = await ActiveSubscription.findOne({
        paymentGatewaySubscriptionId: subscriptionId,
      })
        .populate('subscriber')
        .populate('plan');

      if (subscription) {
        subscription.status = 'active';
        await subscription.save();

        let subscriberEmail;
        if (subscription.subscriberType === 'User') {
          subscriberEmail = subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Entity') {
          subscriberEmail =
            subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Organisation') {
          subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
        }

        if (subscriberEmail) {
          await emailService.sendEmail(
            subscriberEmail,
            'Subscription Resumed',
            'subscription_notification',
            {
              title: 'Subscription Resumed',
              name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
              message: 'Your subscription has been resumed.',
              planName: subscription.plan?.name || 'Subscription',
              year: new Date().getFullYear(),
              logo: process.env.LOGO_URL,
              roundLogo: process.env.ROUND_LOGO,
            },
          );
        }
      }
      break;
    }

    case 'payment.captured': {
      const paymentId = payload.payment.entity.id;
      const orderId = payload.payment.entity.order_id;
      const subscriptionId = payload.payment.entity.subscription_id;

      let subscriptionQuery = {
        status: { $in: ['pending_payment', 'pending_capture'] },
      };

      if (subscriptionId) {
        subscriptionQuery.paymentGatewaySubscriptionId = subscriptionId;
      } else if (orderId) {
        subscriptionQuery.paymentGatewayOrderId = orderId;
      } else {
        subscriptionQuery['paymentDetails.paymentId'] = paymentId;
      }

      const subscription = await ActiveSubscription.findOne(subscriptionQuery)
        .populate('subscriber')
        .populate('plan');

      if (subscription) {
        subscription.status = 'active';
        subscription.paymentDetails.status = 'captured';

        const paymentEntity = payload.payment.entity;
        subscription.paymentHistory.push({
          paymentId: paymentEntity.id,
          amount: paymentEntity.amount / 100,
          currency: paymentEntity.currency,
          method: paymentEntity.method,
          status: 'captured',
          date: new Date(paymentEntity.created_at * 1000),
        });

        await subscription.save();

        let subscriberEmail;
        if (subscription.subscriberType === 'User') {
          subscriberEmail = subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Entity') {
          subscriberEmail =
            subscription.subscriber.contactPersonEmail || subscription.subscriber.email;
        } else if (subscription.subscriberType === 'Organisation') {
          subscriberEmail = subscription.subscriber.contactEmail || subscription.subscriber.email;
        }

        if (subscriberEmail) {
          await emailService.sendEmail(
            subscriberEmail,
            'Subscription Activated',
            'subscription_notification',
            {
              title: 'Subscription Activated',
              name: subscription.subscriber.name || subscription.subscriber.companyName || 'User',
              message: 'Your subscription has been successfully activated!',
              planName: subscription.plan ? subscription.plan.name : 'Subscription',
              year: new Date().getFullYear(),
              logo: process.env.LOGO_URL,
              roundLogo: process.env.ROUND_LOGO,
            },
          );
        }
      } else {
        // Fallback: Check if this is an event registration, booking, or wallet purchase payment
        const transactionQuery = orderId ? { orderId } : { paymentId };
        const transaction = await PaymentTransaction.findOne(transactionQuery);
        
        // If not found in PaymentTransaction, try WalletTransaction
        let walletTransaction = null;
        if (!transaction) {
          walletTransaction = await WalletTransaction.findOne(transactionQuery);
        }

        if (transaction && transaction.status !== 'completed') {
          if (transaction.type === 'event_registration') {
            logger.info(`[Webhook] Found event_registration transaction for payment ${paymentId}. Processing fallback registration.`);
            const session = await mongoose.startSession();
            try {
              await session.withTransaction(async (session) => {
                const t = await PaymentTransaction.findById(transaction._id).session(session);
                const eventId = t.metadata?.eventId;
                const userId = t.user;
                const bookedSeats = Number(t.metadata?.bookedSeats || 1);

                const existingRegistration = await EventRegistration.findOne({
                  eventId,
                  userId,
                }).session(session);
                if (!existingRegistration) {
                  const event = await Event.findById(eventId).session(session);
                  if (event) {
                    await assertEventPricingIntegrity(event, t, bookedSeats);
                    await syncEventRemainingSeats(event, session);

                    if (event.remainingSeats >= bookedSeats) {
                      const registration = new EventRegistration({
                        eventId: event._id,
                        userId,
                        bookedSeats,
                        totalAmount: t.amount,
                        seatPrice: Number(t.metadata?.seatPrice || 0),
                        subtotal: Number(t.metadata?.subtotal || 0),
                        couponCode: t.metadata?.couponCode || '',
                        couponDiscount: Number(t.metadata?.couponDiscount || 0),
                        groupOfferPeople: t.metadata?.groupOfferPeople || null,
                        paymentStatus: 'Paid',
                        paymentMethod: 'online',
                        orderId: t.orderId,
                        paymentId: paymentId,
                        rawRazorpayDetails: payload.payment.entity,
                        paidAmount: Number(t.amount || 0),
                        joinedStatus: 'Confirmed',
                      });

                      await registration.save({ session });
                      await reserveEventSeats(event, bookedSeats, session);

                      t.status = 'completed';
                      t.paymentId = paymentId;
                      t.completedAt = new Date();
                      await t.save({ session });

                      logger.info(
                        `[Webhook] Successfully processed event registration via fallback for user ${userId} and event ${eventId}`,
                      );

                      const notificationResult = {
                        success: true,
                        message: 'Event registration completed successfully',
                        data: { registration },
                      };
                      maybeNotifyEventJoin(notificationResult, userId);
                    } else {
                      logger.error(
                        `[Webhook] Fallback failed: Not enough seats for event ${eventId}`,
                      );
                      t.status = 'payment_captured_booking_failed';
                      await t.save({ session });
                    }
                  }
                } else {
                  logger.info(
                    `[Webhook] Registration already exists for user ${userId} and event ${eventId}. Marking transaction as completed.`,
                  );
                  t.status = 'completed';
                  t.paymentId = paymentId;
                  t.completedAt = new Date();
                  await t.save({ session });
                }
              });
            } catch (err) {
              logger.error(`[Webhook] Error in event registration fallback: ${err.message}`);
            } finally {
              await session.endSession();
            }
          } else if (transaction.type === 'booking') {
            logger.info(`[Webhook] Found booking transaction for payment ${paymentId}. Processing fallback creation.`);
            const { finalizeBookingTransaction } = require('../services/bookingFinalizationService');
            const result = await finalizeBookingTransaction(transaction._id, {
              payment: payload.payment.entity,
              isFreeBooking: transaction.finalAmount === 0,
              skipSignatureValidation: true
            });

            if (result.success) {
              logger.info(`[Webhook] ✅ Booking created successfully via fallback for transaction ${transaction._id}`);
            } else {
              logger.error(`[Webhook] Booking creation failed via fallback for transaction ${transaction._id}: ${result.reason}`);
            }
          }
        } else if (walletTransaction && walletTransaction.status !== 'completed') {
          logger.info(`[Webhook] Found wallet transaction for payment ${paymentId}. Processing fallback completion.`);
          const { finalizeWalletTransaction } = require('../services/walletFinalizationService');
          const result = await finalizeWalletTransaction(walletTransaction._id, {
            payment: payload.payment.entity,
            isFreeBooking: false
          });

          if (result.success) {
            logger.info(`[Webhook] ✅ Wallet transaction completed successfully via fallback for transaction ${walletTransaction._id}`);
          } else {
            logger.error(`[Webhook] Wallet transaction failed via fallback for transaction ${walletTransaction._id}: ${result.reason}`);
          }
        } else {
          logger.warn(
            "Webhook Warning: Received 'payment.captured' for unknown or already processed payment ID: %s",
            paymentId,
          );
        }
      }
      break;
    }

    case 'payout.processed': {
      const payoutId = payload.payout.entity.id;
      const walletTransaction = await WalletTransaction.findOne({ payoutId });

      if (walletTransaction) {
        if (walletTransaction.status !== 'completed') {
          walletTransaction.status = 'completed';
          await walletTransaction.save();
          logger.info(
            '[Webhook] Payout %s processed. Transaction %s marked as completed.',
            payoutId,
            walletTransaction._id,
          );
        }
      } else {
        logger.warn("[Webhook] Received 'payout.processed' for unknown payout ID: %s", payoutId);
      }
      break;
    }

    case 'payout.failed':
    case 'payout.reversed': {
      const payoutId = payload.payout.entity.id;
      const failureReason = payload.payout.entity.failure_reason || 'Payout reversed';

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        const walletTransaction = await WalletTransaction.findOne({ payoutId }).session(session);

        if (walletTransaction) {
          if (walletTransaction.status !== 'failed' && walletTransaction.status !== 'reversed') {
            walletTransaction.status = event === 'payout.failed' ? 'failed' : 'reversed';
            walletTransaction.failureReason = failureReason;
            await walletTransaction.save({ session });

            // Refund the amount to Entity Wallet
            await Entity.findByIdAndUpdate(
              walletTransaction.entityId,
              { $inc: { walletBalance: walletTransaction.amount } },
              { session },
            );

            logger.info(
              '[Webhook] Payout %s %s. Transaction %s marked as %s and refunded.',
              payoutId,
              event.split('.')[1],
              walletTransaction._id,
              walletTransaction.status,
            );
          }
        } else {
          logger.warn("[Webhook] Received '%s' for unknown payout ID: %s", event, payoutId);
        }
        await session.commitTransaction();
      } catch (error) {
        await session.abortTransaction();
        logger.error("[Webhook] Error processing '%s' for payout %s: %O", event, payoutId, error);
      } finally {
        session.endSession();
      }
      break;
    }

    default:
  }

  // Acknowledge receipt of the webhook
  success(res, 200, 'Webhook received successfully', { status: 'received' });
});
