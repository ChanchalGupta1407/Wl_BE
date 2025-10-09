const nodemailer = require('nodemailer');
require('dotenv').config();

exports.sendEmail = async (recieverEmail, resetLink) => {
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

  const mailOptions = {
    from: {
      name: 'Workleisure Accounts Management',
      address: process.env.EMAIL_USER,
    },
    to: recieverEmail,
    subject: 'Reset Account Password',
    text: `Hi,
    
    We received a request to reset your password for your WorkLeisure account. Click the link below to reset your password:
    
    ${resetLink}

    This link will expire in 15 minutes.
    
    If you did not request a password reset, please ignore this email or contact support if you have questions.
    
    Thanks,
    The WorkLeisure Team`,
    html: `
        <div style="font-family: Arial, sans-serif; color: #333;">
            <div style="text-align: center; padding: 10px 0;">
                <img src="https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/latestLogo.png" alt="WorkLeisure Logo" style="max-width: 150px;">
            </div>
            <h2>Password Reset Request</h2>
            <p>Hi,</p>
            <p>We received a request to reset your password for your WorkLeisure account. Click the button below to reset your password:</p>
            <a href="${resetLink}" style="display: inline-block; padding: 10px 20px; margin: 20px 0; background-color: #007bff; color: #ffffff; text-decoration: none; border-radius: 5px;">Reset Password</a>
            <p>This link will expire in 15 minutes.</p>
            <p>If you did not request a password reset, please ignore this email or contact support if you have questions.</p>
            <p>Thanks,<br>The WorkLeisure Team</p>
        </div>
        `,
  };

  const sendMail = async (transporter, mailOptions) => {
    try {
      await transporter.sendMail(mailOptions);
      console.log('Email has been sent');
    } catch (error) {
      console.error(error);
    }
  };

  await sendMail(transporter, mailOptions);
};

exports.sendCredentialsEmail = async (recieverEmail, username, password) => {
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

  const mailOptions = {
    from: {
      name: 'Workleisure Accounts Management',
      address: process.env.EMAIL_USER,
    },
    to: recieverEmail,
    subject: 'Your WorkLeisure Account Credentials',
    text: `Hi ${username},
    
    Your WorkLeisure account has been created.
    
    Here are your login details:
    Email: ${recieverEmail}
    Password: ${password}
    
    Please log in and change your password immediately.
    
    Thanks,
    The WorkLeisure Team`,
    html: `
        <div style="font-family: Arial, sans-serif; color: #333;">
            <div style="text-align: center; padding: 10px 0;">
                <img src="https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/latestLogo.png" alt="WorkLeisure Logo" style="max-width: 150px;">
            </div>
            <h2>Your WorkLeisure Account Credentials</h2>
            <p>Hi ${username},</p>
            <p>Your WorkLeisure account has been created.</p>
            <p>Here are your login details:</p>
            <ul>
                <li><strong>Email:</strong> ${recieverEmail}</li>
                <li><strong>Password:</strong> ${password}</li>
            </ul>
            <p>Please log in and change your password immediately for security reasons.</p>
            <p>Thanks,<br>The WorkLeisure Team</p>
        </div>
        `,
  };

  const sendMail = async (transporter, mailOptions) => {
    try {
      await transporter.sendMail(mailOptions);
      console.log('Credentials email has been sent');
    } catch (error) {
      console.error(error);
    }
  };

  await sendMail(transporter, mailOptions);
};

exports.sendEmailForVerification = async (recieverEmail, verificationLink) => {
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

  const mailOptions = {
    from: {
      name: 'Workleisure Accounts Management',
      address: process.env.EMAIL_USER,
    },
    to: recieverEmail,
    subject: 'Verify Your Email Address',
    text: `Hi,
    
    Welcome to WorkLeisure! Click the link below to verify your email address:
    
    ${verificationLink}
    
    If you did not create an account, please ignore this email.
    
    Thanks,
    The WorkLeisure Team`,
    html: `
        <div style="font-family: Arial, sans-serif; color: #333;">
            <div style="text-align: center; padding: 10px 0;">
                <img src="https://workleisure-restaurant-fe.s3.ap-south-1.amazonaws.com/latestLogo.png" alt="WorkLeisure Logo" style="max-width: 150px;">
            </div>
            <h2>Verify Your Email Address</h2>
            <p>Hi,</p>
            <p>Welcome to WorkLeisure! Click the button below to verify your email address:</p>
            <a href="${verificationLink}" style="display: inline-block; padding: 10px 20px; margin: 20px 0; background-color: #007bff; color: #ffffff; text-decoration: none; border-radius: 5px;">Verify Email</a>
            <p>If you did not create an account, please ignore this email.</p>
            <p>Thanks,<br>The WorkLeisure Team</p>
        </div>
        `,
  };

  const sendMail = async (transporter, mailOptions) => {
    try {
      await transporter.sendMail(mailOptions);
      console.log('Email has been sent');
    } catch (error) {
      console.error(error);
    }
  };

  await sendMail(transporter, mailOptions);
};
