require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');
const Entity = require('../models/entity');
const Organisation = require('../models/organisation');
const Invitation = require('../models/invitation'); // Added for invitation handling
const Address = require('../models/address'); // Moved from inside the register function
const Referral = require('../models/referral');
const EventMagicLink = require('../models/eventMagicLink');
const Event = require('../models/event');
const EventInvite = require('../models/eventInvite');
const Lead = require('../models/lead');
const logger = require('../utils/logger'); // Added logger import
const {
  sendEventInviteRequestConfirmation,
  sendEventInviteRequestNotifyHost,
} = require('../helper/eventEmailHelper');
const { sendEmail } = require('../helper/emailService');
const { sendGeneralNotification } = require('../helper/notificationHelper');
const { createAndQueueNotification } = require('../services/notificationService');
const { registerFcmToken } = require('../utils/deviceRegistration');
const {
  NOTIFICATION_TYPES,
  NOTIFICATION_MESSAGES,
  NOTIFICATION_TITLES,
} = require('../config/notificationTypes');
const Table = require('../models/tables');
const EmailSuppression = require('../models/emailSuppression');
const mongoose = require('mongoose');
const nearbyConfig = require('../config/nearbyConfig');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  validateRequiredFields,
  checkRequiredFields,
  isProfessionalProfileComplete,
} = require('../utils/validationHelpers');
const { validatePhoneNumber, formatPhoneNumber } = require('../helper/helperFunctions');

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  });
};

const sendVerification = async (email, token, name) => {
  try {
    const frontendBaseUrl = process.env.FRONTEND_URL || 'https://workleisure.in';
    const verificationLink = `${frontendBaseUrl}verify-email/${token}`;
    await sendEmail(
      email,
      'Email Verification',
      'email_verification',
      {
        verificationLink,
        logo: process.env.LOGO_URL,
        roundLogo: process.env.ROUND_LOGO,
        name: name,
      },
      { isTransactional: true },
    );
  } catch (err) {
    logger.error(`[EMAIL FAILURE] Failed to send verification email to ${email}:`, err.message);
  }
};

/**
 * @description Handles user registration for different roles (professional, entity_manager, organisation).
 * It creates a new user, and if applicable, an associated entity or organisation, and sends a verification email.
 * @route POST /api/auth/register
 * @param {object} req - The request object containing user registration details.
 * @param {object} res - The response object.
 */
exports.register = asyncErrorHandler(async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  const pendingNotifications = [];

  try {
    let {
      name,
      email,
      password,
      contact_no,
      profile_img,
      role: userRole,
      entity_name,
      address: addressObject,
      companyName,
      location,
      invitedCompanyName,
      images,
      status,
      amenities,
      spacetypes,
      referralCode,
    } = req.body;

    if ((!name || name.trim() === '') && userRole === 'organisation' && companyName) {
      name = companyName;
    }

    const passwordProvidedByUser = typeof password === 'string' && password.trim() !== '';

    if (!password) {
      password = Math.random().toString(36).slice(-8);
    }

    const requiredFields = ['email', 'contact_no'];
    const missingFields = checkRequiredFields(req.body, requiredFields); // Use checkRequiredFields
    if (missingFields.length > 0) {
      // Check if any fields are missing
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, `Missing required fields: ${missingFields.join(', ')}`); // Construct error message
    }

    email = email.toLowerCase();
    contact_no = String(contact_no || '').trim();

    // Block disposable/temporary email addresses before any DB work or email sending
    const { validateEmailStrict } = require('../utils/emailValidator');
    const emailValidation = validateEmailStrict(email);
    if (!emailValidation.valid) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 400, emailValidation.reason);
    }

    if (!validatePhoneNumber(contact_no)) {
      await session.abortTransaction();
      session.endSession();
      return error(
        res,
        400,
        'Invalid contact number format. Please enter a valid 10-digit number or with country code.',
      );
    }
    contact_no = formatPhoneNumber(contact_no);

    let user = await User.findOne({ email });
    const existingPhoneUser = await User.findOne({ contact_no });

    if (user && existingPhoneUser) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 409, 'An account already exists with this email or contact number.');
    }

    if (user) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 409, 'A user with this email already exists.');
    }

    if (existingPhoneUser) {
      await session.abortTransaction();
      session.endSession();
      return error(res, 409, 'A user with this contact_no already exists.');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    user = new User({
      name,
      email,
      password: hashedPassword,
      contact_no,
      profile_img,
      role: userRole,
      isVerified: false, // Default to false for all roles
      isLead: userRole === 'professional' && !contact_no,
      passwordSetByUser: passwordProvidedByUser,
    });

    const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET, {
      expiresIn: '24h',
    });

    const newUser = await user.save({ session });

    if (['user', 'professional', 'employee'].includes(userRole)) {
      const admins = await User.find({ role: 'admin' }).session(session);

      for (const admin of admins) {
        pendingNotifications.push({
          type: 'createAndQueueNotification',
          args: [
            admin._id,
            NOTIFICATION_TYPES.GENERAL,
            NOTIFICATION_MESSAGES.NEW_USER_REGISTERED,
            {
              userName: newUser.name,
              userRole: newUser.role,
            },
            NOTIFICATION_TITLES.NEW_USER_REGISTERED,
            `${newUser.name} has registered as ${newUser.role}.`,
            {
              registeredUserId: newUser._id.toString(),
              role: newUser.role,
            },
            admin,
          ],
        });
      }
    }

    // Handle invitation if user registered via an invitation link
    if (invitedCompanyName) {
      const invitation = await Invitation.findOne({ email: email, status: 'pending' }).session(
        session,
      );

      if (invitation) {
        // Update the newly created user with organisation and role from invitation
        newUser.organisation = invitation.organisation;
        newUser.role = invitation.role.toLowerCase(); // Convert invitation role to lowercase
        await newUser.save({ session });

        // Update the organisation's employees array
        const organisation = await Organisation.findById(invitation.organisation).session(session);
        if (organisation) {
          organisation.employees.push(newUser._id);
          await organisation.save({ session });
        }

        // Mark invitation as accepted
        invitation.status = 'accepted';
        await invitation.save({ session });

        // Notify organisation owner
        const organisationOwner = await User.findById(organisation.owner);
        if (organisationOwner) {
          const notificationMessage = `${newUser.name} has accepted the invitation to join ${organisation.companyName}.`;

          pendingNotifications.push({
            type: 'sendGeneralNotification',
            args: [
              organisationOwner._id,
              NOTIFICATION_TYPES.INVITATION,
              NOTIFICATION_TYPES.INVITATION_ACCEPTED, // Correct templateName
              { userName: newUser.name, organisationName: organisation.companyName }, // Correct templateData
              NOTIFICATION_TITLES.INVITATION_ACCEPTED,
              `User ${newUser.name} has accepted the invitation to join ${organisation.companyName}.`,
              {
                type: NOTIFICATION_TYPES.INVITATION,
                invitedUserId: newUser._id.toString(),
                userName: newUser.name,
                companyName: organisation.companyName,
              },
              organisationOwner, // Pass the user object
            ],
          });

          // Note: Actual email moved outside transaction below
        }
      }
    }

    if (userRole === 'entity_manager') {
      if (
        !entity_name ||
        !addressObject ||
        !addressObject.street ||
        !addressObject.city ||
        !addressObject.state ||
        !addressObject.pincode
      ) {
        await session.abortTransaction();
        session.endSession();
        return error(
          res,
          400,
          'Entity Name and complete Address (street, city, state, pincode) are required.',
        );
      }
      const newAddress = new Address(addressObject);
      const savedAddress = await newAddress.save({ session });

      // Calculate initial onboarding fee based on city if available
      const referralConfig = require('../config/referral');
      const ServiceLocation = require('../models/serviceLocation');
      
      let initialOnboardingFee = referralConfig.commission.onboardingFee || 1000;
      if (addressObject.city) {
        const cityLocation = await ServiceLocation.findOne({
          city: addressObject.city,
          isActive: true,
        }).session(session);
        if (cityLocation && cityLocation.onboardingCharge !== undefined) {
          initialOnboardingFee = cityLocation.onboardingCharge;
        }
      }

      const entityData = {
        name: entity_name,
        address: savedAddress._id, // Use the ObjectId of the new Address document
        email: email,
        contact_no: contact_no,
        status: status || 'Closed',
        owner: newUser._id,
        images: images || [],
        amenities: amenities || [],
        spacetypes: spacetypes || [],
        onboardingPayment: {
          status: 'pending',
          amount: initialOnboardingFee
        }
      };

      // Handle location coordinates properly
      if (location && location.lat !== undefined && location.lng !== undefined) {
        entityData.location = {
          type: 'Point',
          coordinates: [parseFloat(location.lng), parseFloat(location.lat)],
        };
      } else {
        // Use default location to avoid 2dsphere index error
        entityData.location = {
          type: 'Point',
          coordinates: [nearbyConfig.DEFAULT_LOCATION.lng, nearbyConfig.DEFAULT_LOCATION.lat],
        };
      }

      const entity = new Entity(entityData);
      // eslint-disable-next-line no-useless-catch
      try {
        const newEntity = await entity.save({ session });
        newUser.entity_id = newEntity._id;
        newUser.address = savedAddress._id; // Save address to user as well
        await newUser.save({ session });

        if (referralCode) {
          const referrer = await User.findOne({ referral_code: referralCode }).session(session);
          if (referrer) {
            const referralConfig = require('../config/referral'); // Import referralConfig
            const referral = new Referral({
              referrer: referrer._id,
              referredEntity: newEntity._id,
              referralCodeUsed: referralCode,
              status: 'Pending', // Explicitly set to Pending
              onboardingCharge: referralConfig.commission.onboardingFee, // Set onboarding charge
              earnings: 0, // Initial earnings
            });
            await referral.save({ session });
            newEntity.referredBy = referrer._id;
            newEntity.referralId = referral._id; // Store referral ID in entity
            await newEntity.save({ session });
          }
        }

        const defaultTable = new Table({
          table_no: 'A1',
          occupancy: 2,
          available_seats: 2,
          isAvailable: true,
          entity: newEntity._id,
        });

        await defaultTable.save({ session });
        newEntity.tables.push(defaultTable._id);
        await newEntity.save({ session });

        // Notify new entity manager about entity submission
        pendingNotifications.push({
          type: 'createAndQueueNotification',
          args: [
            newUser._id,
            NOTIFICATION_TYPES.GENERAL,
            'entity_submitted_register',
            { entityName: newEntity.name },
            `Your Entity "${newEntity.name}" Submitted for Review`,
            `Your entity "${newEntity.name}" has been successfully submitted and is awaiting review.`,
            { entityId: newEntity._id.toString() },
          ],
        });

        // Notify administrators about a new entity awaiting approval
        const admins = await User.find({ role: 'admin' });
        for (const admin of admins) {
          pendingNotifications.push({
            type: 'createAndQueueNotification',
            args: [
              admin._id,
              NOTIFICATION_TYPES.GENERAL,
              'new_entity_for_approval_register',
              { entityName: newEntity.name },
              `New Entity "${newEntity.name}" Awaiting Approval`,
              `A new entity "${newEntity.name}" has been submitted and requires your approval.`,
              { entityId: newEntity._id.toString() },
            ],
          });
        }
      } catch (entityError) {
        throw entityError; // Re-throw to be caught by outer catch block
      }
    }

    if (userRole === 'organisation') {
      if (!companyName) {
        await session.abortTransaction();
        session.endSession();
        return error(res, 400, 'Organisation Name is required.');
      }
      // Add address validation for organisation
      if (
        !addressObject ||
        !addressObject.street ||
        !addressObject.city ||
        !addressObject.state ||
        !addressObject.pincode
      ) {
        await session.abortTransaction();
        session.endSession();
        return error(
          res,
          400,
          'Complete Address (street, city, state, pincode) is required for organisation.',
        );
      }

      const newAddress = new Address(addressObject);
      const savedAddress = await newAddress.save({ session });

      const organisation = new Organisation({
        companyName,
        email: email,
        contact_no: contact_no,
        status: 'Pending',
        owner: newUser._id,
        address: savedAddress._id, // Associate the address
      });

      const newOrg = await organisation.save({ session });
      newUser.address = savedAddress._id; // Also save to user
      await newUser.save({ session });

      // Notify new organisation owner about organisation submission
      pendingNotifications.push({
        type: 'createAndQueueNotification',
        args: [
          newUser._id,
          NOTIFICATION_TYPES.GENERAL,
          'organisation_submitted_register',
          { companyName: newOrg.companyName },
          `Your Organisation "${newOrg.companyName}" Submitted for Review`,
          `Your organisation "${newOrg.companyName}" has been successfully submitted and is awaiting review.`,
          { organisationId: newOrg._id.toString() },
        ],
      });

      // Notify administrators about a new organisation awaiting approval
      const admins = await User.find({ role: 'admin' });
      for (const admin of admins) {
        pendingNotifications.push({
          type: 'createAndQueueNotification',
          args: [
            admin._id,
            NOTIFICATION_TYPES.GENERAL,
            'new_organisation_for_approval_register',
            { companyName: newOrg.companyName },
            `New Organisation "${newOrg.companyName}" Awaiting Approval`,
            `A new organisation "${newOrg.companyName}" has been submitted and requires your approval.`,
            { organisationId: newOrg._id.toString() },
          ],
        });
      }
    }

    if (['professional', 'employee'].includes(userRole) && addressObject) {
      const newAddress = new Address(addressObject);
      const savedAddress = await newAddress.save({ session });
      newUser.address = savedAddress._id;
      await newUser.save({ session });
    }

    await session.commitTransaction();
    session.endSession();

    // 🔴 EXTERNAL CALLS EXECUTED SAFELY OUTSIDE THE TRANSACTION 🔴
    for (const notification of pendingNotifications) {
      if (notification.type === 'createAndQueueNotification') {
        await createAndQueueNotification(...notification.args).catch((err) =>
          console.error('Error queuing notification:', err),
        );
      } else if (notification.type === 'sendGeneralNotification') {
        await sendGeneralNotification(...notification.args).catch((err) =>
          console.error('Error sending general notification:', err),
        );
      }
    }

    await sendVerification(email, token, name);

    // Check if we need to send the delayed invitation email
    if (invitedCompanyName) {
      const invitation = await Invitation.findOne({ email: email, status: 'accepted' });
      if (invitation) {
        const organisation = await Organisation.findById(invitation.organisation);
        const organisationOwner = await User.findById(organisation?.owner);
        if (organisationOwner && organisation) {
          // Send email notification outside transaction
          try {
            await sendEmail(
              organisationOwner.email,
              'Invitation Accepted',
              'email_invitation_accepted',
              {
                userName: newUser.name,
                companyName: organisation.companyName,
                logo: process.env.LOGO_URL,
                roundLogo: process.env.ROUND_LOGO,
              },
            );
          } catch (err) {
            logger.error(
              `[EMAIL FAILURE] Failed to send invitation accepted email to ${organisationOwner.email}:`,
              err.message,
            );
          }
        }
      }
    }

    let organisationData = null;
    if (userRole === 'organisation') {
      organisationData = await findUserOrganisation(newUser._id);
    }

    const responseBody = {
      id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      contact_no: newUser.contact_no,
      role: newUser.role,
      isNewUser: newUser.isNewUser,
      createdAt: newUser.createdAt,
      updatedAt: newUser.updatedAt,
    };
    if (newUser.entity_id) responseBody.entity_id = newUser.entity_id;
    if (organisationData) responseBody.organisation_id = organisationData._id;

    if (userRole === 'entity_manager') {
      responseBody.keyHighlights = [];
    }

    success(res, 200, 'User created successfully. Please check your email for verification.', {
      data: responseBody,
    });
  } catch (err) {
    if (session.inTransaction()) {
      await session.abortTransaction();
      session.endSession();
    }

    if (err?.code === 11000) {
      const duplicateField = Object.keys(err.keyPattern || {})[0];

      if (duplicateField === 'contact_no') {
        return error(res, 409, 'A user with this contact_no already exists.');
      }

      if (duplicateField === 'email') {
        return error(res, 409, 'A user with this email already exists.');
      }

      return error(res, 409, 'A user with these details already exists.');
    }

    if (err?.message === 'A user with this contact_no already exists.') {
      return error(res, 409, err.message);
    }

    if (err?.message === 'A user with this email already exists.') {
      return error(res, 409, err.message);
    }

    throw err; // Re-throw the error to be caught by asyncErrorHandler
  }
});

/**
 * @description Authenticates a user by verifying their email and password.
 * Upon successful login, it generates access and refresh tokens, and can send a Firebase notification.
 * @route POST /api/auth/login
 * @param {object} req - The request object containing user credentials (email, password) and optional fcmToken.
 * @param {object} res - The response object.
 */
exports.login = asyncErrorHandler(async (req, res) => {
  let { email, password, fcmToken } = req.body;

  const missingFields = checkRequiredFields(req.body, ['email', 'password']);
  if (missingFields.length > 0) {
    const validationError = `Missing required fields: ${missingFields.join(', ')}`;
    return error(res, 400, validationError);
  }

  email = email.toLowerCase();
  const user = await User.findOne({ email });
  if (!user) {
    return error(res, 401, 'User not found');
  }

  const isSuppressed = await EmailSuppression.isSuppressed(email);
  if (isSuppressed) {
    return error(
      res,
      403,
      'Your email address is invalid or bounced our verification emails. Please register with a different valid email address or contact support.',
    );
  }

  if (!user.isVerified) {
    return error(
      res,
      401,
      'User is not verified. Please verify your email. If you cannot find the verification email, kindly check your spam or junk folder.',
    );
  }

  if (user.status === 'Block') {
    return error(res, 401, 'User is blocked. Please contact support.');
  }

  if (user.role === 'professional' && user.passwordSetByUser === false) {
    return error(
      res,
      403,
      'Please sign in with email OTP first and set your password from your profile.',
    );
  }

  if (user.role === 'entity_manager' && user.entity_id) {
    const entity = await Entity.findById(user.entity_id);
    if (!entity) {
      return error(res, 404, 'Associated entity not found. Please contact support.');
    }
  }

  const isMatch = await bcrypt.compare(password, user.password);
  // const isMatch = true;
  if (!isMatch) {
    return error(res, 401, 'Incorrect password');
  }

  if (fcmToken) {
    await registerFcmToken(user._id, fcmToken, 'web');
  }
  // TODO: In the future, send a login successful email to the user.

  const userOrganisation = await findUserOrganisation(user._id);

  const payload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    entity_id: user.entity_id,
    organisationId: userOrganisation ? userOrganisation._id : null,
    isNewUser: user.isNewUser,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '1d',
  });
  const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: '60d',
  });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production', // Use secure in production
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 60 * 24 * 60 * 60 * 1000, // 60 days
  };

  res.cookie('refreshToken', refreshToken, cookieOptions);

  // Prepare response data based on role
  let responseData = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isNewUser: user.isNewUser,
    profile_img: user.profile_img,
    photoURL: user.photoURL,
    profileComplete: isProfessionalProfileComplete(user),
    hasPasswordSet: user.passwordSetByUser !== false,
  };

  if (user.entity_id) {
    responseData.entity_id = user.entity_id;
  }

  if (user.role === 'entity_manager') {
    responseData = {
      ...responseData,
      entity_name: user.entity_name,
      address: user.address,
      status: user.status,
    };
  }

  if (user.role === 'organisation' && userOrganisation) {
    responseData = {
      ...responseData,
      organisation_id: userOrganisation._id,
      companyName: userOrganisation.companyName,
      companyType: userOrganisation.companyType,
      gstNumber: userOrganisation.gstNumber,
      companyWebsite: userOrganisation.website,
      companylinkedin: userOrganisation.linkedin,
      instagram: userOrganisation.instagram,
      postalAddress: userOrganisation.postalAddress,
      organisationStatus: userOrganisation.status,
    };
  }

  if (user.role === 'referral_partner') {
    responseData = {
      ...responseData,
      referral_code: user.referral_code,
    };
  }

  success(res, 200, 'Login successful', {
    accessToken,
    refreshToken,
    user: responseData,
  });
});
/**
 * @description Refreshes an expired access token using a valid refresh token provided in the request headers.
 * @route POST /api/auth/refresh-token
 * @param {object} req - The request object containing the refresh token in headers.
 * @param {object} res - The response object.
 */
exports.refresh_token = asyncErrorHandler(async (req, res) => {
  const refreshToken = req.headers['refresh-token'];

  if (!refreshToken) {
    return error(res, 401, 'No refresh token provided.');
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
  } catch (err) {
    return error(res, 403, 'Invalid refresh token');
  }

  const user = await User.findById(decoded.user_id || decoded.id);
  if (!user || user.refreshToken !== refreshToken) {
    return error(res, 403, 'Invalid refresh token');
  }
  const userOrganisation = await findUserOrganisation(user._id);

  const payload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    entity_id: user.entity_id,
    organisationId: userOrganisation ? userOrganisation._id : null,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '1d',
    algorithm: 'HS256',
  });

  res.setHeader('Authorization', `Bearer ${accessToken}`);

  success(res, 200, 'Received new access token', { token: accessToken });
});
/**
 * @description Logs out a user by invalidating their refresh token, effectively ending their session.
 * @route POST /api/auth/logout
 * @param {object} req - The request object containing user information (user_id) from the authenticated session.
 * @param {object} res - The response object.
 */
exports.logout = asyncErrorHandler(async (req, res) => {
  // Remove FCM token globally from any user, regardless of refresh token state
  const { fcmToken } = req.body || {};
  if (fcmToken) {
    await User.updateMany({ 'devices.fcmToken': fcmToken }, { $pull: { devices: { fcmToken } } });
  }

  const refreshToken = req.cookies.refreshToken; // Assuming refresh token is in a cookie

  if (!refreshToken) {
    // If no refresh token, but we already deregistered the device, consider it a successful logout
    return success(res, 200, 'Logged out successfully.');
  }

  const clearCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  };

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
  } catch (err) {
    // If refresh token is invalid or expired, still attempt to clear cookie and log out
    res.clearCookie('refreshToken', clearCookieOptions);
    return success(res, 200, 'User logged out successfully (invalid token).');
  }

  const user = await User.findById(decoded.user_id);
  if (!user) {
    res.clearCookie('refreshToken', clearCookieOptions);
    return error(res, 400, 'User not found.');
  }

  user.refreshToken = null;
  await user.save();

  res.clearCookie('refreshToken', clearCookieOptions); // Clear the refresh token cookie
  success(res, 200, 'User logged out successfully');
});
/**
 * @description Initiates the password reset process by sending a password reset link to the user's registered email address.
 * @route POST /api/auth/forget-password
 * @param {object} req - The request object containing the user's email.
 * @param {object} res - The response object.
 */
exports.forgetPassword = asyncErrorHandler(async (req, res) => {
  const { email } = req.body;

  if (!email || typeof email !== 'string' || !email.trim()) {
    return error(res, 400, 'Email is required');
  }

  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    return success(
      res,
      200,
      'If this email is registered, you will receive a password reset link.',
    );
  }

  const isSuppressed = await EmailSuppression.isSuppressed(email.toLowerCase());
  if (isSuppressed) {
    return error(
      res,
      403,
      'This email address has bounced previous emails and is blocked. Please contact support.',
    );
  }

  if (!user.isVerified) {
    return error(res, 403, 'Please verify your email before resetting your password');
  }

  const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '15m' });

  const resetLink = `${process.env.FRONTEND_URL}reset-password?token=${encodeURIComponent(token)}`;

  await sendEmail(
    email,
    'Reset your password',
    'email_password_reset',
    {
      resetLink,
      name: user.name,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    },
    { isTransactional: true },
  );

  return success(res, 200, 'If this email is registered, you will receive a password reset link.');
});

/**
 * @description Resends the email verification link to a user.
 * @route POST /api/auth/resend-verification
 * @param {object} req - The request object containing the user's email.
 * @param {object} res - The response object.
 */
exports.resendVerification = asyncErrorHandler(async (req, res) => {
  const { email } = req.body;

  if (!email || typeof email !== 'string' || !email.trim()) {
    return error(res, 400, 'Email is required');
  }

  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    return success(res, 200, 'If this email is registered, a new verification link will be sent.');
  }

  const isSuppressed = await EmailSuppression.isSuppressed(email.toLowerCase());
  if (isSuppressed) {
    return error(
      res,
      403,
      'This email address has bounced previous emails and is blocked. We cannot send further verification emails. Please contact support.',
    );
  }

  if (user.isVerified) {
    return error(res, 400, 'Email is already verified');
  }

  const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET, {
    expiresIn: '24h',
  });

  const verificationLink = `${process.env.FRONTEND_URL}verify-email/${token}`;

  await sendEmail(
    user.email,
    'Account Verification',
    'email_verification',
    {
      verificationLink,
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
    },
    { isTransactional: true },
  );

  success(res, 200, 'Verification email resent successfully');
});

/**
 * @description Verifies the validity of a password reset token provided by the user.
 * @route POST /api/auth/verify-reset-token
 * @param {object} req - The request object containing the reset token.
 * @param {object} res - The response object.
 */
exports.verifyResetToken = asyncErrorHandler(async (req, res) => {
  const { token } = req.body;

  const missingFields = checkRequiredFields(req.body, ['token']);
  if (missingFields.length > 0) {
    const errorMsg = `Missing required fields: ${missingFields.join(', ')}`;
    return error(res, 400, errorMsg);
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  success(res, 200, 'Token is valid.', { userId: decoded.id });
});

/**
 * @description Resets the user's password using a valid reset token.
 * @route POST /api/auth/reset-password
 * @param {object} req - The request object containing the token and newPassword.
 * @param {object} res - The response object.
 */
exports.resetPassword = asyncErrorHandler(async (req, res) => {
  const { token, newPassword } = req.body;

  const missingFields = checkRequiredFields(req.body, ['token', 'newPassword']);
  if (missingFields.length > 0) {
    const errorMsg = `Missing required fields: ${missingFields.join(', ')}`;
    return error(res, 400, errorMsg);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return error(res, 400, 'Invalid or expired token');
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return error(res, 400, 'New password must be at least 8 characters long');
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  user.password = hashedPassword;
  user.passwordSetByUser = true;
  user.refreshToken = null; // Invalidate sessions
  await user.save();

  success(res, 200, 'Password reset successfully');
});
/**
 * @description Verifies a user's email address using a token sent to their email during registration.
 * @route GET /api/auth/verify-email/:token
 * @param {object} req - The request object containing the verification token in params.
 * @param {object} res - The response object.
 */
exports.verifyEmail = asyncErrorHandler(async (req, res) => {
  const { token } = req.params;

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return error(res, 400, 'Invalid or expired token.');
  }

  const user = await User.findById(decoded.id);
  if (!user) {
    return error(res, 401, 'User not found');
  }

  user.isVerified = true;
  await user.save();

  success(res, 200, 'Email verified successfully.');
});

// New: Change password API
/**
 * @description Change password for authenticated user.
 * @route POST /api/auth/change-password
 * @body { oldPassword, newPassword, confirmPassword }
 */
exports.changePassword = asyncErrorHandler(async (req, res) => {
  const userId = req.user && (req.user._id || req.user.user_id);
  if (!userId) {
    return error(res, 401, 'Unauthorized');
  }

  const { oldPassword, newPassword, confirmPassword } = req.body;

  if (newPassword !== confirmPassword) {
    return error(res, 400, 'New password and confirm password do not match');
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return error(res, 400, 'New password must be at least 8 characters long');
  }

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  // Google-only users who never set a password can't use change password
  if (user.authProvider === 'google' && !user.password) {
    return error(
      res,
      400,
      'Your account uses Google Sign-In. Please use "Forgot Password" to set a password first.',
    );
  }

  const isMatch = await bcrypt.compare(oldPassword, user.password);
  if (!isMatch) {
    return error(res, 401, 'Old password is incorrect');
  }

  user.password = await bcrypt.hash(newPassword, 10);
  user.passwordSetByUser = true;
  // Invalidate existing refresh tokens after password change
  user.refreshToken = null;
  await user.save();

  success(res, 200, 'Password changed successfully');
});

exports.setPassword = asyncErrorHandler(async (req, res) => {
  const userId = req.user && (req.user._id || req.user.user_id);
  if (!userId) {
    return error(res, 401, 'Unauthorized');
  }

  const { newPassword, confirmPassword } = req.body;

  if (!newPassword || !confirmPassword) {
    return error(res, 400, 'New password and confirm password are required');
  }

  if (newPassword !== confirmPassword) {
    return error(res, 400, 'New password and confirm password do not match');
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return error(res, 400, 'New password must be at least 8 characters long');
  }

  const user = await User.findById(userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  if (user.passwordSetByUser !== false) {
    return error(res, 400, 'Password is already set. Please use change password.');
  }

  user.password = await bcrypt.hash(newPassword, 10);
  user.passwordSetByUser = true;
  user.refreshToken = null;
  await user.save();

  success(res, 200, 'Password set successfully');
});

const admin = require('../config/firebaseAdmin');

//Google Login
exports.googleLogin = asyncErrorHandler(async (req, res) => {
  const { idToken, fcmToken } = req.body;

  if (!idToken) {
    return error(res, 400, 'ID token is required');
  }

  try {
    // Verify the Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const email = decodedToken.email;
    const name = decodedToken.name;
    const photoURL = decodedToken.picture;

    let userEmail = email.toLowerCase();

    // Find or create user
    let user = await User.findOne({ email: userEmail });

    if (!user) {
      // Create new user with Google auth — no password needed since schema allows it for google provider
      user = await User.create({
        name: name || userEmail.split('@')[0],
        email: userEmail,
        photoURL: photoURL,
        role: 'professional', // Default role for new Google users
        isVerified: true, // Google users are auto-verified
        isLead: true,
        authProvider: 'google',
        status: 'Active',
        isNewUser: true,
        passwordSetByUser: false,
      });
    } else {
      // Existing user logging in via Google
      if (!user.isVerified) {
        user.isVerified = true; // Auto-verify if logging in via Google
      }

      if (user.status === 'Block') {
        return error(res, 401, 'User is blocked. Please contact support.');
      }

      // Tag existing user as Google auth user if they weren't already
      if (user.authProvider !== 'google') {
        user.authProvider = 'google';
      }

      // Update photo if available
      if (photoURL && !user.photoURL) {
        user.photoURL = photoURL;
      }

    }

    // Handle FCM token — register in devices[] array
    if (fcmToken) {
      await registerFcmToken(user._id, fcmToken, 'web');
    }

    await user.save();

    // Check for organization (same as regular login)
    const userOrganisation = await findUserOrganisation(user._id);

    // Check for entity if entity_manager
    if (user.role === 'entity_manager' && user.entity_id) {
      const entity = await Entity.findById(user.entity_id);
      if (!entity) {
        return error(res, 404, 'Associated entity not found. Please contact support.');
      }
    }

    // Generate tokens (same as regular login)
    const payload = {
      user_id: user._id,
      email: user.email,
      role: user.role,
      entity_id: user.entity_id,
      organisationId: userOrganisation ? userOrganisation._id : null,
    };

    const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });
    const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
      expiresIn: '60d',
    });

    user.refreshToken = refreshToken;
    user.lastLogin = new Date();
    await user.save();

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 60 * 24 * 60 * 60 * 1000, // 60 days
    });

    // Prepare response data (same logic as regular login)
    let responseData = {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      isNewUser: user.isNewUser,
      photoURL: user.photoURL,
      profile_img: user.profile_img,
      profileComplete: isProfessionalProfileComplete(user),
      hasPasswordSet: user.passwordSetByUser !== false,
    };

    if (user.entity_id) {
      responseData.entity_id = user.entity_id;
    }

    if (user.role === 'entity_manager') {
      responseData = {
        ...responseData,
        entity_name: user.entity_name,
        address: user.address,
        status: user.status,
      };
    }

    if (user.role === 'organisation' && userOrganisation) {
      responseData = {
        ...responseData,
        organisation_id: userOrganisation._id,
        companyName: userOrganisation.companyName,
        companyType: userOrganisation.companyType,
        gstNumber: userOrganisation.gstNumber,
        companyWebsite: userOrganisation.website,
        companylinkedin: userOrganisation.linkedin,
        instagram: userOrganisation.instagram,
        postalAddress: userOrganisation.postalAddress,
        organisationStatus: userOrganisation.status,
      };
    }

    if (user.role === 'referral_partner') {
      responseData = {
        ...responseData,
        referral_code: user.referral_code,
      };
    }

    success(res, 200, 'Google login successful', {
      accessToken,
      refreshToken,
      user: responseData,
    });
  } catch (err) {
    logger.error('Google login error: %O', err);

    // Firebase token verification errors
    if (err.code?.startsWith('auth/')) {
      if (err.code === 'auth/id-token-expired') {
        return error(res, 401, 'Google token expired. Please try again.');
      }
      if (err.code === 'auth/argument-error') {
        return error(res, 400, 'Invalid Google token format.');
      }
      return error(res, 401, 'Google authentication failed. Please try again.');
    }

    // Mongoose duplicate key error
    if (err.code === 11000) {
      return error(res, 409, 'An account with this email already exists.');
    }

    // Mongoose validation errors
    if (err.name === 'ValidationError') {
      return error(res, 400, `Validation failed: ${err.message}`);
    }

    return error(res, 500, 'Google authentication failed. Please try again later.');
  }
});

exports.requestEventMagicLink = asyncErrorHandler(async (req, res) => {
  const { email, phone, name, eventId } = req.body;
  if (!email || !name || !name.trim()) {
    return error(res, 400, 'Display Name and Email are required');
  }

  const normalizedEmail = email.toLowerCase().trim();
  let event = null;
  if (eventId) {
    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return error(res, 400, 'Invalid eventId');
    }
    event = await Event.findById(eventId);
    if (!event) return error(res, 404, 'Event not found');
  }

  // Find if user already exists
  let user = await User.findOne({ email: normalizedEmail });

  // If no user, optionally create a Lead
  if (!user) {
    const existingLead = await Lead.findOne({ email: normalizedEmail });
    if (!existingLead) {
      await Lead.create({
        email: normalizedEmail,
        phone: phone || null,
        name: name || null,
        status: 'New',
        source: 'Event Registration',
        sourceType: 'other',
      });
    }
  }

  // Create magic link token
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

  await EventMagicLink.create({
    email: normalizedEmail,
    phone: phone || null,
    name: name || null,
    ...(eventId && { eventId }),
    token,
    expiresAt,
  });

  const frontendBaseUrl = (process.env.FRONTEND_URL || 'https://workleisure.in').replace(/\/$/, '');
  // Use /events/magic-login pattern as defined in plan
  const magicLink = eventId
    ? `${frontendBaseUrl}/events/magic-login/${token}?eventId=${eventId}`
    : `${frontendBaseUrl}/events/magic-login/${token}?action=create`;

  await sendEmail(
    normalizedEmail,
    event
      ? `Your Event Verification Link for ${event.title}`
      : `Your Verification Link for Workleisure`,
    'email_event_magic_link',
    {
      magicLink,
      name: name || user?.name || 'Guest',
      eventName: event ? event.title : 'Workleisure Event',
      logo: process.env.LOGO_URL,
      roundLogo: process.env.ROUND_LOGO,
      currentYear: new Date().getFullYear(),
    },
  );

  success(res, 200, 'Verification link sent successfully');
});

exports.verifyEventMagicLink = asyncErrorHandler(async (req, res) => {
  const { token } = req.body;
  if (!token) return error(res, 400, 'Token is required');

  const magicLink = await EventMagicLink.findOne({ token, status: 'pending' });
  if (!magicLink || magicLink.expiresAt < new Date()) {
    return error(res, 400, 'Invalid or expired verification link');
  }

  magicLink.status = 'used';
  await magicLink.save();

  let user = await User.findOne({ email: magicLink.email });
  if (!user) {
    user = new User({
      email: magicLink.email,
      name: magicLink.name || magicLink.email.split('@')[0],
      contact_no: magicLink.phone || null,
      role: 'professional',
      isVerified: true,
      password: await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10),
      isNewUser: true,
      passwordSetByUser: false,
    });
    await user.save();
  }

  const userOrganisation = await findUserOrganisation(user._id);

  const payload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    entity_id: user.entity_id,
    organisationId: userOrganisation ? userOrganisation._id : null,
    isNewUser: user.isNewUser,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1d' });
  const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, { expiresIn: '60d' });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 60 * 24 * 60 * 60 * 1000,
  });

  let inviteStatus = null;
  const event = magicLink.eventId ? await Event.findById(magicLink.eventId) : null;

  if (event && event.visibility === 'invite_only') {
    let invite = await EventInvite.findOne({ eventId: event._id, email: magicLink.email });

    if (!invite) {
      invite = await EventInvite.create({
        eventId: event._id,
        email: magicLink.email,
        userId: user._id,
        status: 'requested',
        token: crypto.randomBytes(32).toString('hex'), // generated but unused until pending
        expiresAt: event.endDateTime || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });

      // Send notifications for the new invite request
      await sendEventInviteRequestConfirmation(event._id, user);
      await sendEventInviteRequestNotifyHost(event._id, invite, user);
    }
    inviteStatus = invite.status;
  }

  let responseData = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isNewUser: user.isNewUser,
    profile_img: user.profile_img,
    photoURL: user.photoURL,
    profileComplete: isProfessionalProfileComplete(user),
    hasPasswordSet: user.passwordSetByUser !== false,
    inviteStatus,
  };

  success(res, 200, 'Verification link verified successfully', {
    accessToken,
    refreshToken,
    user: responseData,
  });
});

/**
 * @description Authenticates an admin as a user using a magic link token.
 * @route POST /api/auth/magic-login
 * @param {object} req - The request object containing the token.
 * @param {object} res - The response object.
 */
exports.magicLogin = asyncErrorHandler(async (req, res) => {
  const { token } = req.body;

  if (!token) {
    return error(res, 400, 'Token is required');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return error(res, 401, 'Invalid or expired magic link token');
  }

  if (decoded.purpose !== 'magic_login') {
    return error(res, 401, 'Invalid token purpose');
  }

  const user = await User.findById(decoded.userId);
  if (!user) {
    return error(res, 404, 'User not found');
  }

  if (user.status === 'Block' || user.isBlocked) {
    return error(res, 403, 'User is blocked.');
  }

  const userOrganisation = await findUserOrganisation(user._id);

  const payload = {
    user_id: user._id,
    email: user.email,
    role: user.role,
    entity_id: user.entity_id,
    organisationId: userOrganisation ? userOrganisation._id : null,
    isNewUser: user.isNewUser,
  };

  const accessToken = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: '1d',
  });
  const refreshToken = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET, {
    expiresIn: '60d',
  });

  user.refreshToken = refreshToken;
  user.lastLogin = new Date();
  await user.save();

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 60 * 24 * 60 * 60 * 1000, // 60 days
  });

  let responseData = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isNewUser: user.isNewUser,
    profile_img: user.profile_img,
    photoURL: user.photoURL,
    profileComplete: isProfessionalProfileComplete(user),
    hasPasswordSet: user.passwordSetByUser !== false,
  };

  if (user.entity_id) {
    responseData.entity_id = user.entity_id;
  }

  if (user.role === 'entity_manager') {
    responseData = {
      ...responseData,
      entity_name: user.entity_name,
      address: user.address,
      status: user.status,
    };
  }

  if (user.role === 'organisation' && userOrganisation) {
    responseData = {
      ...responseData,
      organisation_id: userOrganisation._id,
      companyName: userOrganisation.companyName,
      companyType: userOrganisation.companyType,
      gstNumber: userOrganisation.gstNumber,
      companyWebsite: userOrganisation.website,
      companylinkedin: userOrganisation.linkedin,
      instagram: userOrganisation.instagram,
      postalAddress: userOrganisation.postalAddress,
      organisationStatus: userOrganisation.status,
    };
  }

  if (user.role === 'referral_partner') {
    responseData = {
      ...responseData,
      referral_code: user.referral_code,
    };
  }

  success(res, 200, 'Magic login successful', {
    accessToken,
    refreshToken,
    user: responseData,
  });
});
