const nodemailer = require('nodemailer');
require('dotenv').config();
const logger = require('../utils/logger');
const { renderTemplate } = require('../utils/templateService');
const { sesClient } = require('../config/aws');
const EmailSuppression = require('../models/emailSuppression');

const transporter = nodemailer.createTransport({
  SES: { ses: sesClient, aws: require('@aws-sdk/client-ses') },
});

const fallbackTransporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PW,
  },
});

// SES error codes that indicate permanent delivery failure — do NOT retry these
const PERMANENT_FAILURE_CODES = [
  'MessageRejected',
  'AccountSendingPausedException',
  'MailFromDomainNotVerifiedException',
  'ConfigurationSetDoesNotExist',
];

/**
 * Strips HTML tags and decodes common entities to produce a plain-text version.
 * This plain-text fallback is critical for deliverability on Yahoo/Outlook.
 */
const htmlToPlainText = (html) => {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '') // Remove style blocks
    .replace(/<br\s*\/?>/gi, '\n') // <br> → newline
    .replace(/<\/p>/gi, '\n\n') // </p> → double newline
    .replace(/<\/tr>/gi, '\n') // </tr> → newline
    .replace(/<\/td>/gi, ' ') // </td> → space
    .replace(/<\/div>/gi, '\n') // </div> → newline
    .replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, '$2 ($1)') // links → text (url)
    .replace(/<[^>]+>/g, '') // Strip remaining HTML tags
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n') // Collapse excessive newlines
    .trim();
};

/**
 * Sends an email with both HTML and plain-text versions for maximum deliverability.
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject line
 * @param {string} templateName - Name of the Handlebars template to use
 * @param {object} templateData - Data to inject into the template
 * @param {object} [options={}] - Additional options
 * @param {boolean} [options.isTransactional=false] - If true, skips promotional headers
 * @param {string} [options.replyTo] - Optional reply-to address override
 */
const sendEmail = async (to, subject, templateName, templateData = {}, options = {}) => {
  const MAX_RETRIES = 3;
  let attempts = 0;
  let { isTransactional = true, replyTo, fromName, fromEmail } = options;

  // Intercept emails during tests to prevent SMTP failures and logs clutter
  if (process.env.NODE_ENV === 'test') {
    logger.info(`[TEST INTERCEPT] Email to: ${to}, template: ${templateName}, subject: ${subject}`);
    return; // Skip actual SMTP call
  }

  // ─── Suppression list check: skip emails to bounced/complained addresses ───
  try {
    const isSuppressed = await EmailSuppression.isSuppressed(to);
    if (isSuppressed) {
      logger.warn(
        `[EMAIL SUPPRESSED] Skipping email to ${to} (bounced/complained). Template: ${templateName}`,
      );
      return; // Silently skip — do NOT throw, as callers don't need to handle this
    }
  } catch (suppressionCheckErr) {
    // If suppression check fails (DB down, etc.), still attempt to send.
    // Better to risk a bounce than silently drop transactional emails.
    logger.error('[EMAIL SUPPRESSION] Failed to check suppression list:', suppressionCheckErr);
  }

  while (attempts < MAX_RETRIES) {
    try {
      // Use LOGO_URL and ROUND_LOGO from environment variables
      let LOGO_URL = process.env.LOGO_URL;

      let finalRoundLogo = options.roundLogo || templateData.roundLogo || process.env.ROUND_LOGO;

      const unsubscribeUrl = `${process.env.BASE_URL || 'https://www.workleisure.in'}/unsubscribe?email=${encodeURIComponent(to)}`;

      const dataWithLogo = {
        ...templateData,
        logo: LOGO_URL,
        roundLogo: finalRoundLogo,
        isTransactional,
        unsubscribeUrl,
      };
      const htmlContent = await renderTemplate(templateName, dataWithLogo);

      // Generate a plain-text fallback from the HTML content
      const plainTextContent = htmlToPlainText(htmlContent);

      const defaultSenderEmail =
        process.env.SES_SENDER_EMAIL || process.env.EMAIL_USER || 'info@workleisure.in';
      const senderEmail = fromEmail || defaultSenderEmail;
      const senderName = fromName || 'Workleisure';

      const mailOptions = {
        from: {
          name: senderName,
          address: senderEmail,
        },
        to: to,
        subject: subject,
        html: htmlContent,
        text: plainTextContent, // Plain-text fallback for spam filter compliance
        replyTo: replyTo || process.env.SUPPORT_EMAIL || senderEmail,
        headers: {
          'X-Mailer': 'Workleisure Mailer',
          ...(isTransactional
            ? {}
            : {
                'List-Unsubscribe': `<mailto:${senderEmail}?subject=unsubscribe>, <${process.env.BASE_URL || 'https://api.workleisure.in'}/unsubscribe?email=${encodeURIComponent(to)}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                Precedence: 'bulk',
              }),
        },
      };

      if (process.env.SES_CONFIGURATION_SET) {
        mailOptions.headers['X-SES-CONFIGURATION-SET'] = process.env.SES_CONFIGURATION_SET;
      }

      // Strictly disable SES in local/dev to protect reputation (use Gmail fallback instead)
      const isProdOrStage = !['development', 'test', 'local'].includes(process.env.NODE_ENV);
      const useSES = process.env.SES_ENABLED === 'true' && isProdOrStage;

      // If SES is enabled and we are in stage/prod, try it first
      if (useSES) {
        try {
          mailOptions.bcc = process.env.SES_BCC_EMAIL || defaultSenderEmail;
          await transporter.sendMail(mailOptions);
          logger.info(
            `Email sent successfully via SES to ${to} with template ${templateName} (attempt ${attempts + 1})`,
          );
          return;
        } catch (sesError) {
          // If SES fails with a permanent error, don't fallback, just throw
          const errorCode = sesError?.code || sesError?.name || '';
          if (PERMANENT_FAILURE_CODES.includes(errorCode)) {
            // Bypass throw for unverified email in sandbox to allow Gmail fallback
            if (
              errorCode === 'MessageRejected' &&
              sesError.message &&
              sesError.message.includes('Email address is not verified')
            ) {
              logger.warn(
                `[SES SANDBOX] SES rejected unverified email ${to}. Falling back to Gmail.`,
              );
            } else {
              throw sesError;
            }
          } else {
            logger.error(
              `[SES FAILURE] Falling back to Gmail for ${to}. Error: ${sesError.message}`,
            );
          }
        }
      }

      // Default to fallback transporter
      await fallbackTransporter.sendMail(mailOptions);
      logger.info(
        `Email sent successfully via FALLBACK to ${to} with template ${templateName} (attempt ${attempts + 1})`,
      );
      return; // Email sent successfully via fallback, exit function
    } catch (error) {
      attempts++;

      // Don't retry permanent SES failures — they will never succeed
      const errorCode = error?.code || error?.name || '';
      if (PERMANENT_FAILURE_CODES.includes(errorCode)) {
        logger.error(
          `[PERMANENT SES FAILURE] Aborting email to ${to}. Error: ${errorCode} — ${error.message}`,
        );
        throw error; // Throw immediately, no retries
      }

      logger.error(
        `Error sending email to ${to} with template ${templateName} (attempt ${attempts}/${MAX_RETRIES}):`,
        error,
      );
      if (attempts < MAX_RETRIES) {
        const delay = 1000 * Math.pow(2, attempts - 1); // Exponential backoff: 1s, 2s, 4s
        logger.info(`Retrying email to ${to} in ${delay / 1000} seconds...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  // If all retries fail, re-throw the last error
  throw new Error(`Failed to send email to ${to} after ${MAX_RETRIES} attempts.`);
};

module.exports = {
  sendEmail,
};
