const { extendBookingHours } = require('../controllers/booking');
const logger = require('../utils/logger');

const finalizeExtensionTransaction = async (transaction, paymentId) => {
  try {
    const bookingData = transaction.bookingData;

    // Mock req and res to call the existing controller
    const reqMock = {
      params: { bookingId: bookingData.bookingId },
      body: {
        extendedHours: bookingData.extendedHours,
        newEndDate: bookingData.newEndDate,
        newEndTime: bookingData.newEndTime,
        paid_amount: transaction.amount, // originalAmount is passed, which is what we need
        payment_method: 'RAZORPAY',
        paymentId: paymentId,
        points_redeemed: transaction.pointsRedeemed || 0,
      },
      user: { user_id: transaction.user, role: 'user' }, // Ensure user has access
    };

    let responseData = null;
    let statusCode = 200;

    const resMock = {
      status: function (code) {
        statusCode = code;
        return this;
      },
      json: function (data) {
        responseData = data;
        return data;
      },
    };

    await extendBookingHours(reqMock, resMock);

    if (statusCode >= 200 && statusCode < 300 && responseData && responseData.success !== false) {
      transaction.status = 'completed';
      transaction.paymentId = paymentId;
      await transaction.save();
      return { success: true };
    } else {
      logger.error(
        `[ExtensionService] Failed to finalize extension. Status: ${statusCode}, Response: %O`,
        responseData,
      );
      return { success: false, reason: responseData?.message || 'Unknown error during extension' };
    }
  } catch (error) {
    logger.error(`[ExtensionService] Error finalizing extension: ${error.message}`);
    return { success: false, reason: error.message };
  }
};

module.exports = { finalizeExtensionTransaction };
