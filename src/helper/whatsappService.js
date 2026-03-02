const axios = require('axios');
require('dotenv').config();
const logger = require('../utils/logger');

const phoneNumberId = process.env.META_PHONE_NUMBER_ID;
const accessToken = process.env.META_ACCESS_TOKEN;
const wabaId = process.env.META_WABA_ID; // Optional for validation but good to have

const META_API_VERSION = 'v19.0';
const BASE_URL = `https://graph.facebook.com/${META_API_VERSION}`;

/**
 * Send a WhatsApp message via Meta Cloud API.
 * @param {string} to - Recipient phone number (E.164 without + in some cases, but Meta handles standard formats)
 * @param {string} messageBody - The text message to send
 * @returns {object|null} - Meta response data on success, null if skipped
 */
const sendWhatsAppMessage = async (to, messageBody) => {
  if (!phoneNumberId || !accessToken) {
    logger.warn('Meta WhatsApp credentials not configured. WhatsApp notifications will be skipped. Set META_PHONE_NUMBER_ID and META_ACCESS_TOKEN in .env');
    return null;
  }

  if (!to || !messageBody) {
    logger.warn('Missing recipient or message body for WhatsApp. Skipping.');
    return null;
  }

  const recipient = to.replace(/\D/g, ''); 

  const url = `${BASE_URL}/${phoneNumberId}/messages`;
  
  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipient,
    type: 'text',
    text: {
      preview_url: false,
      body: messageBody,
    },
  };

  const config = {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  };

  return sendToMeta(url, payload, config, to);
};

/**
 * Send a WhatsApp Template message via Meta Cloud API.
 * @param {string} to - Recipient phone number
 * @param {string} templateName - Name of the template
 * @param {string} languageCode - Language code (default: 'en')
 * @param {Array} components - Template components (header, body, buttons)
 * @returns {object|null} - Meta response data on success, null if skipped
 */
const sendWhatsAppTemplate = async (to, templateName, languageCode = 'en', components = []) => {
  if (!phoneNumberId || !accessToken) {
    logger.warn('Meta WhatsApp credentials not configured. WhatsApp notifications will be skipped.');
    return null;
  }

  if (!to || !templateName) {
    logger.warn('Missing recipient or template name for WhatsApp. Skipping.');
    return null;
  }

  const recipient = to.replace(/\D/g, '');
  const url = `${BASE_URL}/${phoneNumberId}/messages`;

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipient,
    type: 'template',
    template: {
      name: templateName,
      language: {
        code: languageCode,
      },
      components: components,
    },
  };

  const config = {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  };

  return sendToMeta(url, payload, config, to);
};

// Helper function to handle sending with retry logic
const sendToMeta = async (url, payload, config, to) => {
  const MAX_RETRIES = 3;
  let attempts = 0;

  while (attempts < MAX_RETRIES) {
    try {
      const response = await axios.post(url, payload, config);
      
      const successData = response.data;
      const messageId = successData.messages?.[0]?.id;
      logger.info(`WhatsApp message sent successfully to ${to} (ID: ${messageId})`);
      
      return { 
        id: messageId, 
        status: 'SENT', 
        details: successData 
      };

    } catch (error) {
      attempts++;
      const errorMsg = error.response?.data?.error?.message || error.message;
      const errorCode = error.response?.data?.error?.code;
      
      logger.error(
        `Error sending WhatsApp message to ${to} (attempt ${attempts}/${MAX_RETRIES}): [${errorCode}] ${errorMsg}`,
      );

      if (attempts < MAX_RETRIES) {
        const delay = 1000 * Math.pow(2, attempts - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      } else {
        throw new Error(`Failed to send WhatsApp message: ${errorMsg}`);
      }
    }
  }
};

module.exports = {
  sendWhatsAppMessage,
  sendWhatsAppTemplate,
};
