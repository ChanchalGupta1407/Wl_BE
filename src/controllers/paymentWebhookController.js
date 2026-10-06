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
const ProcessedWebhookEvent = require('../models/ProcessedWebhookEvent');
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

  // 2. Event Idempotency Check
  const event = req.body.event;
  // Use event_id from headers (or body depending on webhook structure)
  const webhookEventId =
    req.headers['x-razorpay-event-id'] ||
    req.body.event_id ||
    `${req.body.account_id}_${event}_${Date.now()}`;

  if (webhookEventId && !webhookEventId.includes('undefined')) {
    try {
      await ProcessedWebhookEvent.create({ eventId: webhookEventId, eventType: event });
    } catch (err) {
      if (err.code === 11000) {
        // Duplicate key error - event already processed
        logger.info(`[Webhook] Duplicate event ${webhookEventId} ignored.`);
        return success(res, 200, 'Webhook already processed', { status: 'duplicate' });
      }
      throw err; // Re-throw other database errors
    }
  }

  // 3. Process the event
  const payload = req.body.payload;

  switch (event) {
    case 'subscription.charged': {
      // This event occurs when a recurring payment is successfully charged.
      const subscriptionId = payload.subscription.entity.id;
      const paymentDetails = payload.payment.entity; // Correctly extract payment details

      const session = await mongoose.startSession();
      session.startTransaction();

      try {
        const subscription = await ActiveSubscription.findOne({
          paymentGatewaySubscriptionId: subscriptionId,
        })
          .session(session)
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
          const quota = pricingService.getQuotaForPlan(subscription.plan);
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

          await subscription.save({ session });
          await session.commitTransaction();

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
          await session.abortTransaction();
          logger.warn(
            "Webhook Warning: Received 'subscription.charged' for unknown subscription ID: %s",
            subscriptionId,
          );
        }
      } catch (err) {
        await session.abortTransaction();
        logger.error(`[Webhook] Error in subscription.charged handler: ${err.message}`);
        throw err;
      } finally {
        session.endSession();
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
              message:
                'Your subscription has been halted due to payment failure. Please update your payment method.',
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
        const session = await mongoose.startSession();
        session.startTransaction();
        try {
          const { finalizeSubscription } = require('../services/subscriptionFinalizationService');
          const paymentEntity = payload.payment.entity;

          let plan = subscription.plan;
          if (subscription.pricingOptionId && plan.pricingOptions && plan.pricingOptions.length > 0) {
            const selectedOption = plan.pricingOptions.id(subscription.pricingOptionId);
            if (selectedOption) {
              plan = { ...plan.toObject() };
              const { resolveTrialEndDate } = require('../services/freeTrialOfferService');
              const resolvedEnd = resolveTrialEndDate(new Date(), plan, selectedOption._id);
              if (resolvedEnd) {
                plan._customExpiryDate = resolvedEnd;
              } else if (selectedOption.duration) {
                const months = parseInt(selectedOption.duration, 10);
                if (!isNaN(months)) {
                  plan.period = `${months} months`;
                }
              }
            }
          }

          await finalizeSubscription({
            subscription,
            plan,
            paymentDetails: {
              paymentId: paymentEntity.id,
              orderId: paymentEntity.order_id,
              amount: paymentEntity.amount / 100,
              currency: paymentEntity.currency,
              method: paymentEntity.method,
              created_at: new Date(paymentEntity.created_at * 1000),
            },
            session,
          });

          await session.commitTransaction();

          // Cancel agenda recovery job since we successfully processed it here
          const { agenda } = require('../agenda/agendaManager');
          if (agenda) {
            await agenda.cancel({
              name: 'subscription_recovery',
              'data.subscriptionId': subscription._id,
            });
          }

          logger.info(
            `[Webhook] ✅ Subscription ${subscription._id} activated successfully via payment.captured webhook`,
          );
        } catch (err) {
          await session.abortTransaction();
          logger.error(
            `[Webhook] Error finalizing subscription ${subscription._id}: ${err.message}`,
          );
          throw err;
        } finally {
          session.endSession();
        }
      } else {
        const transactionQuery = orderId ? { orderId } : { paymentId };
        const transaction = await PaymentTransaction.findOne(transactionQuery);

        let walletTransaction = null;
        let foodOrder = null;
        let onboardingEntity = null;

        if (!transaction) {
          walletTransaction = await WalletTransaction.findOne(transactionQuery);
          if (!walletTransaction) {
            const FoodOrder = require('../models/FoodOrder');
            if (orderId) {
              foodOrder = await FoodOrder.findOne({ paymentId: orderId });
            }
            if (!foodOrder) {
              const Entity = require('../models/entity');
              if (payload.payment.entity.notes?.entityId) {
                onboardingEntity = await Entity.findById(payload.payment.entity.notes.entityId);
              } else if (orderId) {
                onboardingEntity = await Entity.findOne({ 'onboardingPayment.orderId': orderId });
              }
            }
          }
        }

        if (transaction && transaction.status !== 'completed') {
          if (transaction.type === 'event_registration') {
            logger.info(
              `[Webhook] Found event_registration transaction for payment ${paymentId}. Processing fallback registration.`,
            );
            const { finalizeEventTransaction } = require('../services/eventFinalizationService');
            // Webhook authenticity is established by the webhook signature check upstream, so no
            // client payment signature is available. The payment entity comes from Razorpay, and
            // the finalizer still binds it to this order, amount and currency.
            const result = await finalizeEventTransaction(transaction._id, {
              paymentId,
              payment: payload.payment.entity,
              skipSignatureValidation: true,
            });
            if (result.success) {
              logger.info(
                `[Webhook] ✅ Event registration completed successfully via fallback for transaction ${transaction._id}`,
              );
            } else {
              logger.error(
                `[Webhook] Event registration failed via fallback for transaction ${transaction._id}: ${result.reason}`,
              );
            }
          } else if (transaction.type === 'booking') {
            logger.info(
              `[Webhook] Found booking transaction for payment ${paymentId}. Processing fallback creation.`,
            );
            const {
              finalizeBookingTransaction,
            } = require('../services/bookingFinalizationService');
            const result = await finalizeBookingTransaction(transaction._id, {
              payment: payload.payment.entity,
              isFreeBooking: transaction.finalAmount === 0,
              skipSignatureValidation: true,
            });

            if (result.success) {
              logger.info(
                `[Webhook] ✅ Booking created successfully via fallback for transaction ${transaction._id}`,
              );
            } else {
              logger.error(
                `[Webhook] Booking creation failed via fallback for transaction ${transaction._id}: ${result.reason}`,
              );
            }
          } else if (transaction.type === 'extension') {
            logger.info(
              `[Webhook] Found extension transaction for payment ${paymentId}. Processing fallback extension.`,
            );
            const {
              finalizeExtensionTransaction,
            } = require('../services/extensionFinalizationService');
            const result = await finalizeExtensionTransaction(transaction, paymentId);

            if (result.success) {
              logger.info(
                `[Webhook] ✅ Extension processed successfully via fallback for transaction ${transaction._id}`,
              );
            } else {
              logger.error(
                `[Webhook] Extension failed via fallback for transaction ${transaction._id}: ${result.reason}`,
              );
            }
          }
        } else if (walletTransaction && walletTransaction.status !== 'completed') {
          logger.info(
            `[Webhook] Found wallet transaction for payment ${paymentId}. Processing fallback completion.`,
          );
          const { finalizeWalletTransaction } = require('../services/walletFinalizationService');
          const result = await finalizeWalletTransaction(walletTransaction._id, {
            payment: payload.payment.entity,
            isFreeBooking: false,
          });

          if (result.success) {
            logger.info(
              `[Webhook] ✅ Wallet transaction completed successfully via fallback for transaction ${walletTransaction._id}`,
            );
          } else {
            logger.error(
              `[Webhook] Wallet transaction failed via fallback for transaction ${walletTransaction._id}: ${result.reason}`,
            );
          }
        } else if (foodOrder && foodOrder.paymentStatus !== 'PAID') {
          logger.info(
            `[Webhook] Found food order for payment ${paymentId}. Processing fallback completion.`,
          );
          const {
            finalizeFoodOrderTransaction,
          } = require('../services/foodOrderFinalizationService');
          const result = await finalizeFoodOrderTransaction(orderId, {
            paymentId: paymentId,
            skipSignatureValidation: true,
          });
          if (result.success) {
            logger.info(
              `[Webhook] ✅ Food order completed successfully via fallback for order ${orderId}`,
            );
          } else {
            logger.error(
              `[Webhook] Food order failed via fallback for order ${orderId}: ${result.reason}`,
            );
          }
        } else if (onboardingEntity && onboardingEntity.onboardingPayment?.status !== 'completed') {
          logger.info(
            `[Webhook] Found entity onboarding for payment ${paymentId}. Processing fallback completion.`,
          );
          const {
            finalizeOnboardingPayment,
          } = require('../services/onboardingFinalizationService');
          const result = await finalizeOnboardingPayment(onboardingEntity._id, {
            paymentId: paymentId,
            skipSignatureValidation: true,
          });
          if (result.success) {
            logger.info(
              `[Webhook] ✅ Entity onboarding completed successfully via fallback for entity ${onboardingEntity._id}`,
            );
          } else {
            logger.error(
              `[Webhook] Entity onboarding failed via fallback for entity ${onboardingEntity._id}: ${result.reason}`,
            );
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
