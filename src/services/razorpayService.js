const razorpay = require('../controllers/wallets_and_payments/app');
const crypto = require('crypto');

class RazorpayService {
  constructor() {
    this.razorpay = razorpay;
  }

  async createPlan(planDetails) {
    try {
      const { period, interval, item, notes } = planDetails;
      const plan = await this.razorpay.plans.create({
        period,
        interval,
        item,
        notes,
      });
      return plan;
    } catch (error) {
      console.error('Error creating Razorpay plan:', error);
      throw error;
    }
  }

  async createSubscription(planId, customerDetails) {
    try {
      const { customer_notify, total_count, notes } = customerDetails;
      const subscription = await this.razorpay.subscriptions.create({
        plan_id: planId,
        customer_notify,
        total_count,
        notes,
      });
      return subscription;
    } catch (error) {
      console.error('Error creating Razorpay subscription:', error);
      throw error;
    }
  }

  async cancelSubscription(subscriptionId) {
    try {
      const subscription = await this.razorpay.subscriptions.cancel(subscriptionId);
      return subscription;
    } catch (error) {
      console.error('Error canceling Razorpay subscription:', error);
      throw error;
    }
  }

  async updateSubscription(subscriptionId, newPlanId) {
    try {
      const subscription = await this.razorpay.subscriptions.update(subscriptionId, {
        plan_id: newPlanId,
      });
      return subscription;
    } catch (error) {
      console.error('Error updating Razorpay subscription:', error);
      throw error;
    }
  }

  async createRazorpayOrder(amount, currency = 'INR') {
    try {
      const options = {
        amount: amount * 100, // Convert to paise
        currency: currency,
        receipt: `receipt_${Date.now()}`,
      };
      const order = await this.razorpay.orders.create(options);
      return order;
    } catch (error) {
      console.error('Error creating Razorpay order:', error);
      throw error;
    }
  }

  async fetchPayment(paymentId) {
    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      console.error('Error fetching Razorpay payment:', error);
      throw error;
    }
  }

  async fetchSubscription(subscriptionId) {
    try {
      const subscription = await this.razorpay.subscriptions.fetch(subscriptionId);
      return subscription;
    } catch (error) {
      console.error('Error fetching Razorpay subscription:', error);
      throw error;
    }
  }

  verifySubscriptionPaymentSignature(paymentId, subscriptionId, signature) {
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(paymentId + '|' + subscriptionId);
    const generatedSignature = hmac.digest('hex');
    return generatedSignature === signature;
  }

  verifyPaymentSignature(orderId, paymentId, signature) {
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(`${orderId}|${paymentId}`);
    const generatedSignature = hmac.digest('hex');
    return generatedSignature === signature;
  }

  verifyWebhookSignature(body, signature, secret) {
    const shasum = crypto.createHmac('sha256', secret);
    shasum.update(JSON.stringify(body));
    const digest = shasum.digest('hex');
    return digest === signature;
  }
}

module.exports = new RazorpayService();
