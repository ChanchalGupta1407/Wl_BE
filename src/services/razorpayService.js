const razorpay = require('../controllers/wallets_and_payments/app');
const crypto = require('crypto');
const axios = require('axios');
const logger = require('../utils/logger');

class RazorpayService {
  constructor() {
    this.razorpay = razorpay;
    // RazorpayX API base URL
    this.razorpayXBaseUrl = 'https://api.razorpay.com/v1';
    // Auth header for RazorpayX API
    this.getAuthHeader = () => {
      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      return `Basic ${auth}`;
    };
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
      logger.error('Error creating Razorpay plan: %O', error);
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
      logger.error('Error creating Razorpay subscription: %O', error);
      throw error;
    }
  }

  async cancelSubscription(subscriptionId, cancelAtCycleEnd = false) {
    try {
      const subscription = await this.razorpay.subscriptions.cancel(
        subscriptionId,
        cancelAtCycleEnd,
      );
      return subscription;
    } catch (error) {
      logger.error('Error canceling Razorpay subscription: %O', error);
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
      logger.error('Error updating Razorpay subscription: %O', error);
      throw error;
    }
  }

  async createRazorpayOrder(amount, currency = 'INR') {
    try {
      const options = {
        amount: Math.round(amount * 100), // Convert to paise
        currency: currency,
        receipt: `receipt_${Date.now()}`,
        payment_capture: 1, // Enable auto-capture for BNPL/EMI methods
      };
      const order = await this.razorpay.orders.create(options);
      return order;
    } catch (error) {
      logger.error('Error creating Razorpay order: %O', error);
      throw error;
    }
  }

  async fetchPayment(paymentId) {
    try {
      const payment = await this.razorpay.payments.fetch(paymentId);
      return payment;
    } catch (error) {
      logger.error('Error fetching Razorpay payment: %O', error);
      throw error;
    }
  }

  async createPaymentLink(amount, currency = 'INR', customerDetails, description, callbackUrl, referenceId, notes = {}) {
    try {
      const options = {
        amount: Math.round(amount * 100), // Convert to paise
        currency,
        accept_partial: false,
        description,
        reference_id: referenceId,
        notes,
        customer: {
          name: customerDetails.name,
          email: customerDetails.email,
          contact: customerDetails.contact,
        },
        notify: {
          sms: true,
          email: true,
        },
        reminder_enable: true,
        callback_url: callbackUrl,
        callback_method: 'get'
      };
      const paymentLink = await this.razorpay.paymentLink.create(options);
      return paymentLink;
    } catch (error) {
      logger.error('Error creating Razorpay payment link: %O', error);
      throw error;
    }
  }

  async capturePayment(paymentId, amount, currency = 'INR') {
    try {
      const payment = await this.razorpay.payments.capture(
        paymentId,
        Math.round(amount * 100),
        currency,
      );
      return payment;
    } catch (error) {
      logger.error('Error capturing Razorpay payment: %O', error);
      throw error;
    }
  }

  async fetchOrder(orderId) {
    try {
      const order = await this.razorpay.orders.fetch(orderId);
      return order;
    } catch (error) {
      logger.error('Error fetching Razorpay order: %O', error);
      throw error;
    }
  }

  async fetchOrderPayments(orderId) {
    try {
      const payments = await this.razorpay.orders.fetchPayments(orderId);
      return payments;
    } catch (error) {
      logger.error('Error fetching Razorpay order payments: %O', error);
      throw error;
    }
  }

  async fetchSubscription(subscriptionId) {
    try {
      const subscription = await this.razorpay.subscriptions.fetch(subscriptionId);
      return subscription;
    } catch (error) {
      logger.error('Error fetching Razorpay subscription: %O', error);
      throw error;
    }
  }

  verifySubscriptionPaymentSignature(paymentId, subscriptionId, signature) {
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(paymentId + '|' + subscriptionId);
    const generatedSignature = hmac.digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(generatedSignature, 'hex'),
        Buffer.from(signature, 'hex'),
      );
    } catch {
      return false;
    }
  }

  verifyPaymentSignature(orderId, paymentId, signature) {
    const hmac = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET);
    hmac.update(`${orderId}|${paymentId}`);
    const generatedSignature = hmac.digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(generatedSignature, 'hex'),
        Buffer.from(signature, 'hex'),
      );
    } catch {
      return false;
    }
  }

  verifyWebhookSignature(body, signature, secret) {
    const shasum = crypto.createHmac('sha256', secret);
    shasum.update(JSON.stringify(body));
    const digest = shasum.digest('hex');
    try {
      return crypto.timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(signature, 'hex'));
    } catch {
      return false;
    }
  }

  /**
   * Create a refund for a captured payment.
   * @param {string} paymentId - The Razorpay payment ID to refund
   * @param {number} amount - Amount to refund in rupees (partial or full). If omitted, full refund.
   * @param {object} [notes] - Optional notes for the refund
   * @returns {Promise<object>} Razorpay refund object
   */
  async createRefund(paymentId, amount, notes = {}) {
    try {
      const refundOptions = { notes };
      if (amount) {
        refundOptions.amount = Math.round(amount * 100); // Convert to paise
      }
      const refund = await this.razorpay.payments.refund(paymentId, refundOptions);
      return refund;
    } catch (error) {
      logger.error('Error creating Razorpay refund: %O', error);
      throw error;
    }
  }

  // RazorpayX Payout Methods

  async createContact(name, email, contact, type = 'vendor', referenceId) {
    try {
      const contactData = {
        name,
        email,
        contact,
        type,
        reference_id: referenceId,
      };
      const response = await axios.post(`${this.razorpayXBaseUrl}/contacts`, contactData, {
        headers: {
          Authorization: this.getAuthHeader(),
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      logger.error('Error creating Razorpay contact: %O', error.response?.data || error.message);
      throw new Error(error.response?.data?.error?.description || error.message);
    }
  }

  async createFundAccount(contactId, accountType = 'bank_account', bankAccountDetails) {
    try {
      const fundAccountData = {
        contact_id: contactId,
        account_type: accountType,
        bank_account: bankAccountDetails,
      };
      const response = await axios.post(`${this.razorpayXBaseUrl}/fund_accounts`, fundAccountData, {
        headers: {
          Authorization: this.getAuthHeader(),
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      logger.error(
        'Error creating Razorpay fund account: %O',
        error.response?.data || error.message,
      );
      throw new Error(error.response?.data?.error?.description || error.message);
    }
  }

  async createPayout(
    accountNumber,
    fundAccountId,
    amount,
    currency = 'INR',
    mode = 'IMPS',
    purpose = 'payout',
    queueIfLowBalance = true,
    referenceId,
  ) {
    try {
      const payoutData = {
        account_number: accountNumber,
        fund_account_id: fundAccountId,
        amount: Math.round(amount * 100), // Convert to paise
        currency,
        mode,
        purpose,
        queue_if_low_balance: queueIfLowBalance,
        reference_id: referenceId,
      };

      // Check if we're in test mode (RazorpayX is not available with standard test keys)
      const isTestMode =
        process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ||
        process.env.RAZORPAY_TEST_MODE === 'true';

      if (isTestMode) {
        logger.info('[RazorpayX] Test mode - simulating payout: %O', payoutData);
        // Return a simulated successful payout response
        return {
          id: `pout_test_${Date.now()}`,
          entity: 'payout',
          fund_account_id: fundAccountId,
          amount: payoutData.amount,
          currency: currency,
          mode: mode,
          purpose: purpose,
          status: 'processed', // Simulated as processed
          reference_id: referenceId,
          created_at: Math.floor(Date.now() / 1000),
          test_mode: true,
        };
      }

      const response = await axios.post(`${this.razorpayXBaseUrl}/payouts`, payoutData, {
        headers: {
          Authorization: this.getAuthHeader(),
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      logger.error('Error creating Razorpay payout: %O', error.response?.data || error.message);
      throw new Error(error.response?.data?.error?.description || error.message);
    }
  }
}

module.exports = new RazorpayService();
