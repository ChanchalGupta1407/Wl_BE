const CreditPoint = require('../../models/creditpoint');
const User = require('../../models/user');
const notificationService = require('../../services/notificationService');
const { NOTIFICATION_TYPES } = require('../../config/notificationTypes');
const logger = require('../../utils/logger');
const { formatDateIST } = require('../../utils/dateFormatters');
const mongoose = require('mongoose');

module.exports = function (agenda) {
  agenda.define('send_credit_expiry_warning', async (job) => {
    const { creditId } = job.attrs.data;
    logger.info(`[Agenda] Running send_credit_expiry_warning for credit ${creditId}...`);
    try {
      const credit = await CreditPoint.findById(creditId).populate({
        path: 'userId',
        match: { role: { $ne: 'entity_manager' } },
      });

      if (
        !credit ||
        !credit.userId ||
        credit.status !== 'ACTIVE' ||
        credit.points <= 0 ||
        credit.expiryWarningSent
      ) {
        logger.info(
          `[Agenda] Credit ${creditId} warning skipped (inactive, no points, or already sent).`,
        );
        return;
      }

      await notificationService.createAndQueueNotification(
        credit.userId._id,
        NOTIFICATION_TYPES.CREDIT_EXPIRY || 'CREDIT_EXPIRY',
        'credit_expiry_warning',
        { points: credit.points, expiryDate: formatDateIST(credit.expiryDate) },
        'Credits Expiring Soon! ⏳',
        `Your ${credit.points} credit points will expire on ${formatDateIST(credit.expiryDate)}. Use them now!`,
        { creditId: credit._id.toString() },
        null,
      );

      credit.expiryWarningSent = true;
      await credit.save();
      logger.info(`[Agenda] Sent expiry warning for credit ${creditId}`);
    } catch (err) {
      logger.error(`[Agenda] Error in send_credit_expiry_warning job for credit ${creditId}:`, err);
      throw err;
    }
  });

  agenda.define('expire_credit_points', async (job) => {
    const { creditId } = job.attrs.data;
    logger.info(`[Agenda] Running expire_credit_points for credit ${creditId}...`);
    try {
      const credit = await CreditPoint.findById(creditId);

      if (!credit || credit.status !== 'ACTIVE' || credit.points <= 0) {
        logger.info(`[Agenda] Credit ${creditId} expiry skipped (inactive or no points).`);
        return;
      }

      // Check if user is entity manager (entity managers don't expire)
      const user = await User.findById(credit.userId).select('role');
      if (user && user.role === 'entity_manager') {
        logger.info(`[Agenda] Credit ${creditId} expiry skipped for entity_manager.`);
        return;
      }

      credit.status = 'EXPIRED';
      await credit.save();
      logger.info(`[Agenda] Marked credit ${creditId} as EXPIRED.`);
    } catch (err) {
      logger.error(`[Agenda] Error in expire_credit_points job for credit ${creditId}:`, err);
      throw err;
    }
  });
};
