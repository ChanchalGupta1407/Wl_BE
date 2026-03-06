// src/workers/notificationWorker.js
const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = require('@aws-sdk/client-sqs');
const { sqsClient, NOTIFICATION_SQS_QUEUE_URL } = require('../config/aws');
const logger = require('../utils/logger');
const { sendNotificationDirectly } = require('../utils/queue'); // Keep the original sendNotificationDirectly logic
const Notification = require('../models/notification'); // Import Notification model for status updates
const mongoose = require('mongoose'); // For ObjectId conversion

const LONG_POLL_WAIT_SECONDS = 20; // Maximum long polling wait (AWS max is 20 seconds)
const MAX_MESSAGES = 10; // Max messages to retrieve per poll
const VISIBILITY_TIMEOUT_SECONDS = 300; // 5 minutes - time messages are invisible in queue while processing
const ERROR_RETRY_DELAY_MS = 5000; // Wait 5 seconds before retrying after an error

const startNotificationWorker = () => {
  logger.info('Notification worker started, polling SQS with long polling (20s wait)...');

  const pollMessages = async () => {
    try {
      const receiveParams = {
        QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
        MaxNumberOfMessages: MAX_MESSAGES,
        WaitTimeSeconds: LONG_POLL_WAIT_SECONDS, // Long polling - waits up to 20 seconds for messages
        VisibilityTimeout: VISIBILITY_TIMEOUT_SECONDS,
      };

      const { Messages } = await sqsClient.send(new ReceiveMessageCommand(receiveParams));

      if (Messages && Messages.length > 0) {
        logger.info(`Received ${Messages.length} messages from SQS.`);
        for (const message of Messages) {
          let notificationData;
          try {
            const parsedBody = JSON.parse(message.Body);

            // SNS wraps the message in an envelope when delivering to SQS.
            // The actual notification data is inside parsedBody.Message as a JSON string.
            if (parsedBody.Type === 'Notification' && parsedBody.Message) {
              notificationData = JSON.parse(parsedBody.Message);
            } else {
              // Direct SQS message (e.g. from local dev or direct publish)
              notificationData = parsedBody;
            }

            logger.info(`Processing SQS message for notification ID: ${notificationData.notificationId}`);

            if (!notificationData.notificationId || !notificationData.userId) {
              logger.warn(`SQS message missing notificationId or userId. Raw body keys: ${Object.keys(parsedBody).join(', ')}. Deleting message.`);
              const deleteParams = {
                QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                ReceiptHandle: message.ReceiptHandle,
              };
              await sqsClient.send(new DeleteMessageCommand(deleteParams));
              continue;
            }

            // Convert notificationId and userId back to ObjectId for database operations
              const notificationId = new mongoose.Types.ObjectId(notificationData.notificationId);
              const userId = new mongoose.Types.ObjectId(notificationData.userId);

              // --- ENVIRONMENT FILTERING ---
              // If the message has an environment tag and it doesn't match our NODE_ENV,
              // we skip it and release it back to the queue for the correct worker.
              const currentEnv = process.env.NODE_ENV || 'development';
              if (notificationData.environment && notificationData.environment !== currentEnv) {
                logger.info(`[ENV POLLING] Skipping notification ${notificationId} as it belongs to environment: ${notificationData.environment} (Current: ${currentEnv}). Releasing back to queue.`);
                
                const { ChangeMessageVisibilityCommand } = require('@aws-sdk/client-sqs');
                await sqsClient.send(new ChangeMessageVisibilityCommand({
                  QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                  ReceiptHandle: message.ReceiptHandle,
                  VisibilityTimeout: 0, // Make visible immediately for other workers
                }));
                continue; // Move to next message
              }

            // --- ENVIRONMENT FILTERING ---
            // If the message has an environment tag and it doesn't match our NODE_ENV,
            // we skip it and release it back to the queue for the correct worker.
            const currentEnv = process.env.NODE_ENV || 'development';
            if (notificationData.environment && notificationData.environment !== currentEnv) {
              console.log(`[ENV SKIP] Msg: ${notificationId} Env: ${notificationData.environment} Current: ${currentEnv}`);
              logger.debug(`[ENV POLLING] Skipping notification ${notificationId} as it belongs to environment: ${notificationData.environment} (Current: ${currentEnv}). Releasing back to queue.`);
              
              const { ChangeMessageVisibilityCommand } = require('@aws-sdk/client-sqs');
              await sqsClient.send(new ChangeMessageVisibilityCommand({
                QueueUrl: NOTIFICATION_SQS_QUEUE_URL,
                ReceiptHandle: message.ReceiptHandle,
                VisibilityTimeout: 0, // Make visible immediately for other workers
              }));
              continue; // Move to next message
            }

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
            logger.error(`Error processing SQS message (ID: ${message.MessageId}) for notification ID: ${notificationData?.notificationId}:`, processError);
            // Message will become visible again after VisibilityTimeout if not deleted
            // SQS queue configured with DLQ will handle multiple failures
          }
        }
      }
      // Immediately poll again - long polling handles the wait internally
      // No need for setTimeout when there are no messages, SQS already waited 20 seconds
      setImmediate(pollMessages);
    } catch (sqsError) {
      logger.error('Error polling SQS queue:', sqsError);
      // Only delay on errors to prevent hammering SQS during transient failures
      setTimeout(pollMessages, ERROR_RETRY_DELAY_MS);
    }
  };

  pollMessages();
};

module.exports = {
  startNotificationWorker,
};