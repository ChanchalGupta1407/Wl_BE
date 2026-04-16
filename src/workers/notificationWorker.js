// src/workers/notificationWorker.js
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { sqsClient, NOTIFICATION_SQS_QUEUE_URL } = require('../config/aws');
const logger = require('../utils/logger');
const { sendNotificationDirectly } = require('../utils/queue'); // Keep the original sendNotificationDirectly logic
const Notification = require('../models/notification'); // Import Notification model for status updates
const Campaign = require('../models/campaign'); // Import Campaign model for metrics
const mongoose = require('mongoose'); // For ObjectId conversion

const LONG_POLL_WAIT_SECONDS = 20; // Maximum long polling wait (AWS max is 20 seconds)
const MAX_MESSAGES = 10; // Max messages to retrieve per poll
const VISIBILITY_TIMEOUT_SECONDS = 300; // 5 minutes - time messages are invisible in queue while processing
const ERROR_RETRY_DELAY_MS = 5000; // Wait 5 seconds before retrying after an error
const INTER_MESSAGE_DELAY_MS = 100; // 100ms delay between messages to respect SES rate limits (approx 10 emails/sec)

const startNotificationWorker = () => {
  logger.info('Notification worker started, polling SQS with long polling (20s wait)...');

  const pollMessages = async () => {
    try {
      const receiveParams = {
        QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
        MaxNumberOfMessages: MAX_MESSAGES,
        WaitTimeSeconds: LONG_POLL_WAIT_SECONDS,
        VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
      };

      const { Messages } = await sqsClient.send(new ReceiveMessageCommand(receiveParams));

      if (Messages && Messages.length > 0) {
        logger.info(`Received ${Messages.length} messages from SQS. Processing...`);
        for (const message of Messages) {
          let notificationData;
          try {
            const parsedBody = JSON.parse(message.Body);

            if (parsedBody.Type === 'Notification' && parsedBody.Message) {
              notificationData = JSON.parse(parsedBody.Message);
            } else {
              notificationData = parsedBody;
            }

            // --- SES BOUNCE/COMPLAINT HANDLING ---
            // If the message is a bounce or complaint from SES, we should handle it
            if (
              notificationData.notificationType === 'Bounce' ||
              notificationData.notificationType === 'Complaint'
            ) {
              const bounceData = notificationData.bounce || notificationData.complaint;
              const recipients =
                bounceData?.bouncedRecipients || bounceData?.complainedRecipients || [];

              for (const r of recipients) {
                const email = r.emailAddress;
                if (email) {
                  logger.warn(
                    `SES ${notificationData.notificationType} for ${email}. Opting user out of emails.`,
                  );
                  await User.findOneAndUpdate(
                    { email: email.toLowerCase() },
                    { 'notificationPreferences.receiveEmailNotifications': false },
                  );
                }
              }

              const deleteParams = {
                QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                ReceiptHandle: message.ReceiptHandle,
              };
              await sqsClient.send(new DeleteMessageCommand(deleteParams));
              continue;
            }

            if (!notificationData.notificationId || !notificationData.userId) {
              const deleteParams = {
                QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                ReceiptHandle: message.ReceiptHandle,
              };
              await sqsClient.send(new DeleteMessageCommand(deleteParams));
              continue;
            }

            const notificationId = new mongoose.Types.ObjectId(notificationData.notificationId);
            const userId = new mongoose.Types.ObjectId(notificationData.userId);

            const currentEnv = process.env.NODE_ENV || 'development';
            if (notificationData.environment && notificationData.environment !== currentEnv) {
              await sqsClient.send(
                new (require('@aws-sdk/client-sqs').ChangeMessageVisibilityCommand)({
                  QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                  ReceiptHandle: message.ReceiptHandle,
                  VisibilityTimeout: 60,
                }),
              );
              continue;
            }

            await sendNotificationDirectly({
              ...notificationData,
              notificationId: notificationId,
              userId: userId,
            });

            // Increment campaign metrics if this was a campaign email
            if (
              notificationData.type === 'CAMPAIGN_EMAIL' &&
              notificationData.fcmData?.campaignId
            ) {
              try {
                await Campaign.findByIdAndUpdate(notificationData.fcmData.campaignId, {
                  $inc: { 'metrics.totalSent': 1 },
                });
              } catch (metricsError) {
                logger.error(`Error updating campaign metrics:`, metricsError);
              }
            }

            const deleteParams = {
              QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
              ReceiptHandle: message.ReceiptHandle,
            };
            await sqsClient.send(new DeleteMessageCommand(deleteParams));

            // Add a small delay between messages if it's a campaign or just to be safe with SES
            if (INTER_MESSAGE_DELAY_MS > 0) {
              await new Promise((resolve) => setTimeout(resolve, INTER_MESSAGE_DELAY_MS));
            }
          } catch (processError) {
            logger.error(`Error processing SQS message:`, processError);
          }
        }
      }
      setImmediate(pollMessages);
    } catch (sqsError) {
      logger.error('Error polling SQS queue:', sqsError);
      setTimeout(pollMessages, ERROR_RETRY_DELAY_MS);
    }
  };

  pollMessages();
};

module.exports = {
  startNotificationWorker,
};
