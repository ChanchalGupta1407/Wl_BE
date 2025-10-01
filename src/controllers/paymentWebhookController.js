const crypto = require('crypto');
const ActiveSubscription = require('../models/activeSubscription');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

/**
 * @description Handles incoming webhooks from Razorpay to manage subscription lifecycle.
 * @route POST /api/v1/webhooks/razorpay
 * @access Public (Secured by webhook signature)
 */
exports.handleRazorpayWebhook = asyncErrorHandler(async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];

    // 1. Validate the webhook signature
    try {
        const shasum = crypto.createHmac('sha256', secret);
        shasum.update(JSON.stringify(req.body));
        const digest = shasum.digest('hex');

        if (digest !== signature) {
            return error(res, 400, 'Invalid signature.');
        }
    } catch (err) {
        return error(res, 500, 'Error validating webhook signature.', { error: err.message });
    }

    // 2. Process the event
    const event = req.body.event;
    const payload = req.body.payload;

    console.log(`Received Razorpay webhook event: ${event}`);

    switch (event) {
        case 'subscription.charged':
            // This event occurs when a recurring payment is successfully charged.
            const subscriptionId = payload.subscription.id;
            const paymentDetails = payload.payment.entity;

            const subscription = await ActiveSubscription.findOne({ paymentGatewaySubscriptionId: subscriptionId });

            if (subscription) {
                // Update the subscription period and last payment details
                const newEndDate = new Date(); // This should be calculated based on the plan's period
                // Example for a monthly plan:
                newEndDate.setMonth(newEndDate.getMonth() + 1);

                subscription.status = 'active';
                subscription.endDate = newEndDate;
                subscription.nextBillingDate = newEndDate; // Or as provided by Razorpay
                subscription.lastPayment = {
                    paymentId: paymentDetails.id,
                    amount: paymentDetails.amount / 100, // Convert from paise to rupees
                    date: new Date(paymentDetails.created_at * 1000),
                };
                await subscription.save();
                console.log(`Subscription ${subscription._id} renewed successfully.`);
            } else {
                console.warn(`Webhook Warning: Received 'subscription.charged' for unknown subscription ID: ${subscriptionId}`);
            }
            break;

        case 'subscription.cancelled':
            // This event occurs when a subscription is cancelled from Razorpay's dashboard or via API.
            const cancelledSubscriptionId = payload.subscription.id;
            await ActiveSubscription.findOneAndUpdate(
                { paymentGatewaySubscriptionId: cancelledSubscriptionId },
                { status: 'cancelled' }
            );
            console.log(`Subscription with gateway ID ${cancelledSubscriptionId} marked as cancelled.`);
            break;

        // Add other cases as needed, e.g., 'payment.failed', 'subscription.halted'
        default:
            console.log(`Unhandled Razorpay event type: ${event}`);
    }

    // Acknowledge receipt of the webhook
    success(res, 200, 'Webhook received successfully', { status: 'received' });
});
