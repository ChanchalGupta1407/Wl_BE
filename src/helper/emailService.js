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
  try {
    const htmlContent = await renderTemplate(templateName, templateData);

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
    logger.info(`Email sent successfully to ${to} with template ${templateName}`);
  } catch (error) {
    logger.error(`Error sending email to ${to} with template ${templateName}:`, error);
    throw error;
  }
};

module.exports = {
  sendEmail,
};