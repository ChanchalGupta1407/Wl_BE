const mongoose = require('mongoose');
const PaymentTransaction = require('../models/paymentTransaction');
const Booking = require('../models/booking');
const CreditPoint = require('../models/creditpoint');
const Table = require('../models/tables');
const PromoCode = require('../models/promoCodes');
const razorpayService = require('../services/razorpayService');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { sendEmail } = require('../helper/emailService');
const User = require('../models/user');
const Entity = require('../models/entity');
const { createBookingNotification } = require('../helper/notificationHelper');
const { formatTimeIST, formatDateIST } = require('../utils/dateFormatters');
const { calculateFinalBookingPrice, calculatePointsEarned } = require('../services/pricingService');
const {
  calculateRedeemValueInr,
  calculateCreditsToRedeem,
} = require('../config/creditConfig');
const { getAvailableCreditBalance } = require('../helper/creditPointHelpers');
const ActiveSubscription = require('../models/activeSubscription');
const logger = require('../utils/logger');

const toDateOnlyUtc = (d) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Authoritative booking payable BEFORE credits.
 * New bookings: always reprice via pricingService.
 * Extensions: keep quoted FE base (extension window math differs) — credits still server-side.
 */
const resolveAuthoritativeBookingAmount = async ({
  userId,
  bookingData,
  bookingType,
  isExtension,
  frontendOriginalAmount,
  frontendAmount,
}) => {
  const feFallback = () => {
    const safeOriginal = Number(frontendOriginalAmount);
    return {
      baseAmount: Number.isFinite(safeOriginal) ? safeOriginal : Number(frontendAmount) || 0,
      promoApplied: null,
      promoError: null,
    };
  };

  // Extension quotes come from calculate-price with extension-specific rules.
  // Repricing full start→newEnd would overcharge — trust the quoted base for extensions only.
  if (isExtension) {
    return feFallback();
  }

  if (!bookingData?.entity_id || !bookingData?.starts_at || !bookingData?.ends_at) {
    return feFallback();
  }

  const entity = await Entity.findById(bookingData.entity_id);
  if (!entity) {
    const err = new Error('Entity not found');
    err.statusCode = 404;
    throw err;
  }

  const startsAt = new Date(bookingData.starts_at);
  const endsAt = new Date(bookingData.ends_at);
  if (isNaN(startsAt) || isNaN(endsAt) || endsAt <= startsAt) {
    const err = new Error('Invalid booking time range');
    err.statusCode = 400;
    throw err;
  }

  const durationHours = (endsAt - startsAt) / (1000 * 60 * 60);
  const resolvedType = bookingData.booking_type || bookingType || 'Day';
  const guests = bookingData.no_of_guests || 1;

  const pricingResult = await calculateFinalBookingPrice(
    userId,
    resolvedType,
    startsAt,
    endsAt,
    durationHours,
    guests,
    entity.weeklyAvailability,
    bookingData.promo_code,
    bookingData.entity_id,
    entity.address?.city,
  );

  if (bookingData.promo_code && pricingResult.promoError) {
    const err = new Error(pricingResult.promoError);
    err.statusCode = 400;
    throw err;
  }

  let payableAmount = pricingResult.finalAmount;

  const diffDays =
    Math.round((toDateOnlyUtc(endsAt) - toDateOnlyUtc(startsAt)) / (24 * 60 * 60 * 1000)) + 1;
  if (resolvedType === 'Day' && diffDays > 1) {
    payableAmount *= diffDays;
  }

  const serverAmount = Math.round(Math.max(0, payableAmount));
  const feOriginal = Number(frontendOriginalAmount);
  if (Number.isFinite(feOriginal) && Math.abs(feOriginal - serverAmount) > 0.05) {
    logger.warn(
      `[createPaymentOrder] FE originalAmount ${feOriginal} != server ${serverAmount} (user=${userId}). Using server price.`,
    );
  }

  return {
    baseAmount: serverAmount,
    promoApplied: pricingResult.promoApplied || null,
    promoError: pricingResult.promoError || null,
  };
};

// Create payment order (first step)
exports.createPaymentOrder = asyncErrorHandler(async (req, res) => {
  try {
    const {
      amount, // FE hint only — not trusted
      originalAmount, // FE hint only — not trusted when bookingData present
      currency = 'INR',
      workspace,
      bookingType,
      durationType,
      bookingData: rawData,
      pointsToRedeem = 0,
    } = req.body;
    const isExtension = !!req.body.isExtension;

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${req.user?.user_id || 'unknown'} | Details: Initiating payment order for amount ${req.body.amount} ${currency}`,
    );

    const userId = req.user?.user_id;
    if (!userId) {
      logger.error('Authentication error - User ID not found in request: %O', req.user);
      return res.status(401).json({
        success: false,
        message: 'User not authenticated. Please log in again.',
      });
    }

    const bookingData = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

    // --- Validate Table Availability Before Payment ---
    if (
      bookingData &&
      bookingData.starts_at &&
      bookingData.ends_at &&
      bookingData.entity_id &&
      bookingData.table_no &&
      !isExtension
    ) {
      const startsAt = new Date(bookingData.starts_at);
      const endsAt = new Date(bookingData.ends_at);
      let tableNos = [];

      if (Array.isArray(bookingData.table_no)) {
        tableNos = bookingData.table_no.map((id) => new mongoose.Types.ObjectId(id));
      } else {
        tableNos = [new mongoose.Types.ObjectId(bookingData.table_no)];
      }

      if (tableNos.length > 0) {
        const conflictingBooking = await Booking.findOne({
          entity_id: bookingData.entity_id,
          booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
          table_no: { $in: tableNos },
          starts_at: { $lt: endsAt },
          ends_at: { $gt: startsAt },
        });

        if (conflictingBooking) {
          logger.warn(
            `[TRANSACTION] createPaymentOrder | User: ${userId} | Status: Blocked | Details: Table already booked`,
          );
          return res.status(409).json({
            success: false,
            message:
              'This table is already booked for the selected date and time. Please choose another table or time.',
          });
        }
      }
    }

    const { baseAmount: baseForCredits, promoApplied: serverPromo } =
      await resolveAuthoritativeBookingAmount({
        userId,
        bookingData,
        bookingType,
        isExtension,
        frontendOriginalAmount: originalAmount,
        frontendAmount: amount,
      });

    // Keep server-resolved promo code only when the user actually applied one
    if (serverPromo?.promo_code && bookingData && !isExtension && bookingData.promo_code) {
      bookingData.promo_code = serverPromo.promo_code;
    }

    const requestedCredits = Number(pointsToRedeem) || 0;
    if (requestedCredits > 0) {
      const available = await getAvailableCreditBalance(userId);
      if (requestedCredits > available) {
        return res.status(400).json({
          success: false,
          message: `Insufficient credits. You have ${available} available.`,
        });
      }
    }

    const creditsRedeemed = calculateCreditsToRedeem(requestedCredits, baseForCredits);
    const redeemPointsValue = calculateRedeemValueInr(creditsRedeemed, baseForCredits);
    const finalAmount = Math.max(
      0,
      Math.round((baseForCredits - redeemPointsValue) * 100) / 100,
    );

    const frontendAmount = Number(amount);
    if (Number.isFinite(frontendAmount) && Math.abs(frontendAmount - finalAmount) > 0.05) {
      logger.warn(
        `[createPaymentOrder] Frontend amount ${frontendAmount} differs from expected ${finalAmount} (base=${baseForCredits}, credits=${creditsRedeemed}). Using server value.`,
      );
    }

    let order;
    let transactionStatus = 'pending';

    if (finalAmount > 0) {
      order = await razorpayService.createRazorpayOrder(finalAmount, currency);
    } else {
      order = {
        id: `order_free_${Date.now()}`,
        amount: 0,
        currency: currency,
        status: 'captured',
      };
      transactionStatus = 'completed';
    }

    const transaction = await PaymentTransaction.create({
      orderId: order.id,
      amount: baseForCredits,
      finalAmount: finalAmount,
      currency,
      status: transactionStatus,
      workspace,
      bookingType,
      durationType,
      user: userId,
      type: isExtension ? 'extension' : 'booking',
      pointsRedeemed: creditsRedeemed,
      redeemPointsValueInINR: redeemPointsValue,
      bookingData: isExtension
        ? {
            ...bookingData,
            bookingId: req.body.bookingId,
            extendedHours: req.body.extendedHours,
            newEndTime: req.body.newEndTime,
            newEndDate: req.body.newEndDate,
          }
        : bookingData,
    });

    logger.info(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${userId} | Status: Success | Details: Order created with ID ${order.id}`,
    );

    try {
      const { agenda } = require('../agenda/agendaManager');
      if (agenda) {
        agenda.schedule('in 15 minutes', 'recover_payment', { transactionId: transaction._id });
        logger.info(`[Agenda] Scheduled recover_payment for transaction ${transaction._id}`);
      }
    } catch (agendaErr) {
      logger.error(
        `[Agenda] Failed to schedule recover_payment for transaction ${transaction._id}:`,
        agendaErr.message,
      );
    }

    res.json({
      success: true,
      order,
      transactionId: transaction._id,
      finalAmount,
      originalAmount: baseForCredits,
      redeemPointsValueInINR: redeemPointsValue,
      pointsRedeemed: creditsRedeemed,
    });
  } catch (error) {
    logger.error(
      `[TRANSACTION] [${new Date().toISOString()}] Action: createPaymentOrder | User: ${req.user?.user_id || 'unknown'} | Status: Error | Details: ${error.message}`,
    );
    logger.error('Error creating payment order: %O', error);
    const status = error.statusCode || 500;
    res.status(status).json({
      success: false,
      message: error.statusCode ? error.message : 'Error creating payment order',
    });
  }
});

// Create event creation fee order
exports.createEventCreationOrder = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  // Retrieve platform fee config or default to 99
  const MasterData = require('../models/masterData');
  const feeConfig = await MasterData.findOne({ type: 'Config', value: 'EVENT_CREATION_FEE_INR' });
  const platformFee = feeConfig && !isNaN(Number(feeConfig.description)) ? Number(feeConfig.description) : 99;

  const amountInPaise = Math.round(platformFee * 100);

  if (amountInPaise <= 0) {
    return res.status(200).json({
      success: true,
      order: { id: `free_event_order_${Date.now()}` },
      finalAmount: 0,
    });
  }

  const order = await razorpayService.createRazorpayOrder(amountInPaise / 100, 'INR');

  res.status(200).json({
    success: true,
    order,
    finalAmount: platformFee,
  });
});

// ✅ Verify payment & create booking (Step 2)
exports.verifyPaymentAndCreateBooking = asyncErrorHandler(async (req, res) => {
  const { orderId, paymentId, signature, transactionId } = req.body;

  // 1. Validate payment signature outside of transaction
  const isFreeBooking = paymentId === 'CREDIT_ONLY' || paymentId === 'PROMO_FREE';
  if (orderId && paymentId && signature && !isFreeBooking) {
    const isValid = razorpayService.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid)
      return res.status(400).json({ success: false, message: 'Invalid payment signature' });
  }

  const { finalizeBookingTransaction } = require('../services/bookingFinalizationService');

  const result = await finalizeBookingTransaction(transactionId, {
    orderId,
    paymentId,
    signature,
    isFreeBooking,
  });

  if (result.success) {
    return res.json({
      success: true,
      message: result.isDuplicate
        ? 'Booking already exists!'
        : 'Payment successful and booking created!',
      booking: result.booking,
      transaction: result.transaction,
    });
  } else {
    // If it failed, let's mark it as payment_captured_booking_failed for recovery
    try {
      if (transactionId && paymentId && !isFreeBooking) {
        const transaction = await PaymentTransaction.findById(transactionId);
        if (transaction && transaction.status === 'pending' && !transaction.bookingId) {
          // Verify with Razorpay that payment was actually captured
          const payment = await razorpayService.fetchPayment(paymentId).catch(() => null);
          if (payment && payment.status === 'captured') {
            transaction.status = 'payment_captured_booking_failed';
            transaction.paymentId = paymentId;
            await transaction.save();
            logger.error(
              '[CRITICAL] Payment %s captured but booking failed. Transaction %s marked for recovery.',
              paymentId,
              transactionId,
            );
          }
        }
      }
    } catch (recoveryMarkErr) {
      logger.error('Failed to mark transaction for recovery: %O', recoveryMarkErr);
    }

    return res.status(400).json({
      success: false,
      message: result.reason || 'Booking creation failed',
      code: 'BOOKING_CONFLICT_OR_PAYMENT_ERROR',
    });
  }
});

// Get transaction history
exports.getTransactionHistory = async (req, res) => {
  try {
    const userId = req.user.user_id;
    const { page = 1, limit = 10 } = req.query;

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);

    const mongoose = require('mongoose');
    const FoodOrder = require('../models/FoodOrder');

    const transactions = await PaymentTransaction.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(userId), status: { $ne: 'failed' } } },
      {
        $unionWith: {
          coll: 'wallettransactions',
          pipeline: [
            {
              $match: {
                professionalId: new mongoose.Types.ObjectId(userId),
                status: { $ne: 'failed' },
              },
            },
            {
              $addFields: {
                user: '$professionalId',
                isWalletTransaction: true,
                amount: { $divide: ['$amount', 100] },
              },
            },
          ],
        },
      },
      {
        $unionWith: {
          coll: 'foodorders',
          pipeline: [
            {
              $match: {
                customer: new mongoose.Types.ObjectId(userId),
                paymentStatus: { $in: ['PAID', 'REFUNDED'] },
              },
            },
            {
              $project: {
                _id: 1,
                customer: 1,
                entity: 1,
                totalAmount: 1,
                finalAmount: 1,
                refundAmount: 1,
                paymentStatus: 1,
                createdAt: 1,
                updatedAt: 1,
                cancelledAt: 1,
                orderNumber: 1,
                paymentMethod: 1,
                refundMode: 1,
                cancellationReason: 1,
                events: {
                  $cond: {
                    if: { $eq: ['$paymentStatus', 'REFUNDED'] },
                    then: [
                      { type: 'food_order', status: 'completed', amount: '$totalAmount', finalAmount: '$finalAmount', isRefundEvent: false, displayDate: '$createdAt' },
                      { type: 'food_order_refund', status: 'completed', amount: '$refundAmount', finalAmount: '$refundAmount', isRefundEvent: true, displayDate: { $ifNull: ['$cancelledAt', '$updatedAt'] } }
                    ],
                    else: [
                      { type: 'food_order', status: 'completed', amount: '$totalAmount', finalAmount: '$finalAmount', isRefundEvent: false, displayDate: '$createdAt' }
                    ]
                  }
                }
              }
            },
            { $unwind: '$events' },
            {
              $addFields: {
                user: '$customer',
                isFoodOrder: true,
                type: '$events.type',
                amount: '$events.amount',
                finalAmount: '$events.finalAmount',
                status: '$events.status',
                isRefundEvent: '$events.isRefundEvent',
                createdAt: '$events.displayDate'
              },
            },
            { $project: { events: 0 } }
          ],
        },
      },
      { $sort: { createdAt: -1 } },
      { $skip: (pageNum - 1) * limitNum },
      { $limit: limitNum },
      {
        $lookup: {
          from: 'bookings',
          localField: 'bookingId',
          foreignField: '_id',
          as: 'bookingId',
        },
      },
      { $unwind: { path: '$bookingId', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'entities',
          localField: 'entityId',
          foreignField: '_id',
          as: 'entityId',
        },
      },
      {
        $lookup: {
          from: 'entities',
          localField: 'entity',
          foreignField: '_id',
          as: 'foodEntity',
        },
      },
      { $unwind: { path: '$entityId', preserveNullAndEmptyArrays: true } },
      { $unwind: { path: '$foodEntity', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'users',
          localField: 'user',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          'user.password': 0,
          'user.tokens': 0,
          'user.__v': 0,
          'user.createdAt': 0,
          'user.updatedAt': 0,
        },
      },
    ]);

    // To get the total count for pagination, we need to count all three collections
    const WalletTransaction = require('../models/walletTransaction');
    const countPayment = await PaymentTransaction.countDocuments({
      user: userId,
      status: { $ne: 'failed' },
    });
    const countWallet = await WalletTransaction.countDocuments({
      professionalId: userId,
      status: { $ne: 'failed' },
    });
    const countFoodOrders = await FoodOrder.countDocuments({
      customer: userId,
      paymentStatus: { $in: ['PAID', 'REFUNDED'] },
    });
    const count = countPayment + countWallet + countFoodOrders;

    res.json({
      success: true,
      data: transactions,
      totalPages: Math.ceil(count / limitNum),
      currentPage: pageNum,
    });
  } catch (error) {
    logger.error('Error fetching transaction history: %O', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching transaction history',
    });
  }
};

// Handle Razorpay callback redirect for mobile UPI support
exports.handleRazorpayCallback = asyncErrorHandler(async (req, res) => {
  const { razorpay_payment_id, razorpay_order_id, razorpay_subscription_id, razorpay_signature } =
    req.body;
  const redirect_url =
    req.query.redirect_url || process.env.FRONTEND_URL || 'https://workleisure.in';

  logger.info(
    `[Callback] Received Razorpay callback for payment ${razorpay_payment_id}. redirect_url: ${redirect_url}`,
  );

  try {
    // 1. If it's an Order (Booking, Extension, Event, Food, Wallet, Onboarding)
    if (razorpay_order_id) {
      const isValid = razorpayService.verifyPaymentSignature(
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      );
      if (isValid) {
        // We let the webhook finalize it but also attempt synchronous finalization for instant frontend response
        const transaction = await PaymentTransaction.findOne({ orderId: razorpay_order_id });

        if (transaction && transaction.status !== 'completed') {
          if (transaction.type === 'booking') {
            const {
              finalizeBookingTransaction,
            } = require('../services/bookingFinalizationService');
            await finalizeBookingTransaction(transaction._id, {
              orderId: razorpay_order_id,
              paymentId: razorpay_payment_id,
              signature: razorpay_signature,
              isFreeBooking: false,
            });
            logger.info(
              `[Callback] ✅ Synchronously finalized booking for order ${razorpay_order_id}`,
            );
          } else if (transaction.type === 'extension') {
            const {
              finalizeExtensionTransaction,
            } = require('../services/extensionFinalizationService');
            await finalizeExtensionTransaction(transaction, razorpay_payment_id);
            logger.info(
              `[Callback] ✅ Synchronously finalized extension for order ${razorpay_order_id}`,
            );
          } else if (transaction.type === 'event_registration') {
            const { finalizeEventTransaction } = require('../services/eventFinalizationService');
            await finalizeEventTransaction(transaction._id, {
              orderId: razorpay_order_id,
              paymentId: razorpay_payment_id,
              signature: razorpay_signature,
            });
            logger.info(
              `[Callback] ✅ Synchronously finalized event registration for order ${razorpay_order_id}`,
            );
          }
        } else if (!transaction) {
          // Check WalletTransaction (Send Money)
          const WalletTransaction = require('../models/walletTransaction');
          const walletTx = await WalletTransaction.findOne({ orderId: razorpay_order_id });
          if (walletTx && walletTx.status !== 'completed') {
            const { finalizeWalletTransaction } = require('../services/walletFinalizationService');
            await finalizeWalletTransaction(walletTx._id, {
              orderId: razorpay_order_id,
              paymentId: razorpay_payment_id,
              signature: razorpay_signature,
              isFreeBooking: false,
            });
            logger.info(
              `[Callback] ✅ Synchronously finalized wallet transaction for order ${razorpay_order_id}`,
            );
          } else if (!walletTx) {
            // Check FoodOrder
            const FoodOrder = require('../models/FoodOrder');
            const foodOrder = await FoodOrder.findOne({ paymentId: razorpay_order_id }); // Razorpay order stored in paymentId initially
            if (foodOrder && foodOrder.paymentStatus !== 'PAID') {
              const {
                finalizeFoodOrderTransaction,
              } = require('../services/foodOrderFinalizationService');
              await finalizeFoodOrderTransaction(razorpay_order_id, {
                paymentId: razorpay_payment_id,
                signature: razorpay_signature,
                isFreeBooking: false,
              });
              logger.info(
                `[Callback] ✅ Synchronously finalized food order for order ${razorpay_order_id}`,
              );
            } else if (!foodOrder) {
              // Check Entity Onboarding Payment
              const entity = await Entity.findOne({
                'onboardingPayment.orderId': razorpay_order_id,
              });
              if (entity && entity.onboardingPayment?.status !== 'completed') {
                const {
                  finalizeOnboardingPayment,
                } = require('../services/onboardingFinalizationService');
                await finalizeOnboardingPayment(razorpay_order_id, {
                  paymentId: razorpay_payment_id,
                  signature: razorpay_signature,
                });
                logger.info(
                  `[Callback] ✅ Synchronously finalized entity onboarding for order ${razorpay_order_id}`,
                );
              } else if (!entity) {
                // Check ActiveSubscription one_time plan
                const ActiveSubscription = require('../models/activeSubscription');
                const activeSub = await ActiveSubscription.findOne({
                  paymentGatewayOrderId: razorpay_order_id,
                }).populate('plan');
                if (activeSub && activeSub.status === 'pending_payment') {
                  const {
                    finalizeSubscription,
                  } = require('../services/subscriptionFinalizationService');
                  const session = await mongoose.startSession();
                  session.startTransaction();
                  try {
                    const payment = await razorpayService.fetchPayment(razorpay_payment_id);
                    await finalizeSubscription({
                      subscription: activeSub,
                      plan: activeSub.plan,
                      paymentDetails: {
                        paymentId: razorpay_payment_id,
                        orderId: razorpay_order_id,
                        signature: razorpay_signature,
                        amount: payment.amount / 100,
                        currency: payment.currency,
                        method: payment.method,
                        created_at: new Date(payment.created_at * 1000),
                      },
                      session,
                    });
                    await session.commitTransaction();

                    const { agenda } = require('../agenda/agendaManager');
                    if (agenda) {
                      await agenda.cancel({
                        name: 'subscription_recovery',
                        'data.subscriptionId': activeSub._id,
                      });
                    }

                    logger.info(
                      `[Callback] ✅ Synchronously finalized one-time subscription for order ${razorpay_order_id}`,
                    );
                  } catch (err) {
                    await session.abortTransaction();
                    logger.error(
                      `[Callback] Error synchronously finalizing one-time subscription ${activeSub._id}: ${err.message}`,
                    );
                  } finally {
                    session.endSession();
                  }
                }
              }
            }
          }
        }
      } else {
        logger.error(`[Callback] Invalid signature for order ${razorpay_order_id}`);
      }
    }
    // 2. If it's a Recurring Subscription (has subscription_id)
    else if (razorpay_subscription_id) {
      const isValid = razorpayService.verifySubscriptionPaymentSignature(
        razorpay_payment_id,
        razorpay_subscription_id,
        razorpay_signature,
      );
      if (isValid) {
        const ActiveSubscription = require('../models/activeSubscription');
        const activeSub = await ActiveSubscription.findOne({
          paymentGatewaySubscriptionId: razorpay_subscription_id,
        }).populate('plan');
        if (activeSub && activeSub.status === 'pending_payment') {
          const { finalizeSubscription } = require('../services/subscriptionFinalizationService');
          const session = await mongoose.startSession();
          session.startTransaction();
          try {
            const payment = await razorpayService.fetchPayment(razorpay_payment_id);
            await finalizeSubscription({
              subscription: activeSub,
              plan: activeSub.plan,
              paymentDetails: {
                paymentId: razorpay_payment_id,
                subscriptionId: razorpay_subscription_id,
                signature: razorpay_signature,
                amount: payment.amount / 100,
                currency: payment.currency,
                method: payment.method,
                created_at: new Date(payment.created_at * 1000),
              },
              session,
            });
            await session.commitTransaction();

            const { agenda } = require('../agenda/agendaManager');
            if (agenda) {
              await agenda.cancel({
                name: 'subscription_recovery',
                'data.subscriptionId': activeSub._id,
              });
            }

            logger.info(
              `[Callback] ✅ Synchronously finalized recurring subscription ${razorpay_subscription_id}.`,
            );
          } catch (err) {
            await session.abortTransaction();
            logger.error(
              `[Callback] Error synchronously finalizing recurring subscription ${activeSub._id}: ${err.message}`,
            );
          } finally {
            session.endSession();
          }
        }
      } else {
        logger.error(`[Callback] Invalid signature for subscription ${razorpay_subscription_id}`);
      }
    }
  } catch (error) {
    logger.error(`[Callback] Error processing callback: ${error.message}`);
  }

  if (req.headers.accept && req.headers.accept.includes('application/json')) {
    return res.json({ success: true, message: 'Payment callback processed successfully' });
  }

  // Always redirect the user back to the frontend
  return res.redirect(redirect_url);
});
