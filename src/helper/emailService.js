const nodemailer = require('nodemailer');
require('dotenv').config();
const logger = require('../utils/logger');
const { renderTemplate } = require('../utils/templateService');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER, // sender gmail address
    pass: process.env.EMAIL_PW, //app password from gmail account
  },
});

const sendEmail = async (to, subject, templateName, templateData = {}) => {
  const MAX_RETRIES = 3;
  let attempts = 0;

  while (attempts < MAX_RETRIES) {
    try {
      // Use LOGO_URL from environment variables
      const LOGO_URL = process.env.LOGO_URL; 
      const dataWithLogo = { ...templateData, logo: LOGO_URL };
      const htmlContent = await renderTemplate(templateName, dataWithLogo);

      const mailOptions = {
        from: {
          name: 'Workleisure Accounts Management',
          address: process.env.EMAIL_USER,
        },
        to: to,
        subject: subject,
        html: htmlContent,
      };

      await transporter.sendMail(mailOptions);
      logger.info(
        `Email sent successfully to ${to} with template ${templateName} (attempt ${attempts + 1})`,
      );
      return; // Email sent successfully, exit function
    } catch (error) {
      attempts++;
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
