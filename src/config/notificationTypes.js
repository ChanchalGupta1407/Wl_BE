const NOTIFICATION_TYPES = {
  BOOKING: 'BOOKING',
  PROFILE: 'PROFILE',
  GENERAL: 'GENERAL',
  INVITATION: 'INVITATION',
  PURCHASE: 'PURCHASE',
  CREDIT_EXPIRY: 'CREDIT_EXPIRY',
  USER_REGISTER: 'USER_REGISTER',
  BOOKING_REMINDER: 'BOOKING_REMINDER',
  FOOD_ORDER: 'FOOD_ORDER',
  // Add other notification types here as needed
};

const NOTIFICATION_MESSAGES = {
  INVITATION_ACCEPTED: 'invitation_accepted', // Template name
  // Add other notification message templates here
   NEW_USER_REGISTERED: 'new_user_registered',
};

const NOTIFICATION_TITLES = {
  INVITATION_ACCEPTED: 'Invitation Accepted',
  // Add other notification titles here
  NEW_USER_REGISTERED: 'New User Registered',
};

module.exports = {
  NOTIFICATION_TYPES,
  NOTIFICATION_MESSAGES,
  NOTIFICATION_TITLES,
};
