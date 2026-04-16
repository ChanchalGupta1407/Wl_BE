// src/config/aws.js
const { SNSClient } = require('@aws-sdk/client-sns');
const { SQSClient } = require('@aws-sdk/client-sqs');
const { SESClient } = require('@aws-sdk/client-ses');
const dotenv = require('dotenv');

dotenv.config();

const REGION = process.env.AWS_REGION;

const snsClient = new SNSClient({ region: REGION });
const sqsClient = new SQSClient({ region: REGION });
const sesClient = new SESClient({ region: REGION });

module.exports = {
  snsClient,
  sqsClient,
  sesClient,
  NOTIFICATION_SNS_TOPIC_ARN: process.env.NOTIFICATION_SNS_TOPIC_ARN,
  NOTIFICATION_SQS_QUEUE_URL: process.env.NOTIFICATION_SQS_QUEUE_URL,
};
