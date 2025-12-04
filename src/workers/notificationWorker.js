// src/workers/notificationWorker.js
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { sqsClient, NOTIFICATION_SQS_QUEUE_URL } = require('../config/aws');
const logger = require('../utils/logger');
const { sendNotificationDirectly } = require('../utils/queue'); // Keep the original sendNotificationDirectly logic
const Notification = require('../models/notification'); // Import Notification model for status updates
const mongoose = require('mongoose'); // For ObjectId conversion

const POLL_INTERVAL_SECONDS = 5; // How often to poll SQS
const MAX_MESSAGES = 10; // Max messages to retrieve per poll
const VISIBILITY_TIMEOUT_SECONDS = 300; // 5 minutes - time messages are invisible in queue while processing

const startNotificationWorker = () => {
  logger.info('Notification worker started, polling SQS...');

  const pollMessages = async () => {
    try {
      const receiveParams = {
        QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
        MaxNumberOfMessages: MAX_MESSAGES,
        WaitTimeSeconds: POLL_INTERVAL_SECONDS, // Long polling
        VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
      };

      const { Messages } = await sqsClient.send(new ReceiveMessageCommand(receiveParams));

      if (Messages && Messages.length > 0) {
        logger.info(`Received ${Messages.length} messages from SQS.`);
        for (const message of Messages) {
          try {
            const notificationData = JSON.parse(message.Body);
            logger.info(`Processing SQS message for notification ID: ${notificationData.notificationId}`);

            // Convert notificationId and userId back to ObjectId for database operations
            const notificationId = new mongoose.Types.ObjectId(notificationData.notificationId);
            const userId = new mongoose.Types.ObjectId(notificationData.userId);

            // Re-fetch the notification document to ensure we have the latest state before processing
            const notificationDoc = await Notification.findById(notificationId);

            if (!notificationDoc) {
                logger.warn(`Notification document ${notificationId} not found in DB for SQS message. Skipping processing.`);
                // If the notification doesn't exist in DB, we should still delete the SQS message
                // to prevent it from getting stuck, as it's likely a data inconsistency issue.
                const deleteParams = {
                    QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                    ReceiptHandle: message.ReceiptHandle,
                };
                await sqsClient.send(new DeleteMessageCommand(deleteParams));
                continue; // Move to the next message
            }

            // Invoke the existing sendNotificationDirectly logic
            // Pass the original userId from the SQS message to sendNotificationDirectly
            await sendNotificationDirectly({
                ...notificationData,
                notificationId: notificationId, // Pass the ObjectId
                userId: userId, // Pass the ObjectId
            });

            // If successful, delete the message from the queue
            const deleteParams = {
              QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
              ReceiptHandle: message.ReceiptHandle,
            };
            await sqsClient.send(new DeleteMessageCommand(deleteParams));
            logger.info(`Successfully processed and deleted SQS message for notification ID: ${notificationData.notificationId}`);
          } catch (processError) {
            logger.error(`Error processing SQS message (ID: ${message.MessageId}) for notification ID: ${notificationData.notificationId}:`, processError);
            // Message will become visible again after VisibilityTimeout if not deleted
            // SQS queue configured with DLQ will handle multiple failures
          }
        }
      }
    } catch (sqsError) {
      logger.error('Error polling SQS queue:', sqsError);
    } finally {
      setTimeout(pollMessages, POLL_INTERVAL_SECONDS * 1000); // Poll again after interval
    }
  };

  pollMessages();
};

module.exports = {
  startNotificationWorker,
};