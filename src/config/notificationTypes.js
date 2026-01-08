const NOTIFICATION_TYPES = {
  BOOKING: 'BOOKING',
  PROFILE: 'PROFILE',
  GENERAL: 'GENERAL',
  INVITATION: 'INVITATION',
  PURCHASE: 'PURCHASE',
  CREDIT_EXPIRY: 'CREDIT_EXPIRY',
  // Add other notification types here as needed
};

const NOTIFICATION_MESSAGES = {
  INVITATION_ACCEPTED: 'invitation_accepted', // Template name
  // Add other notification message templates here
};

const NOTIFICATION_TITLES = {
  INVITATION_ACCEPTED: 'Invitation Accepted',
  // Add other notification titles here
};

module.exports = {
  NOTIFICATION_TYPES,
  NOTIFICATION_MESSAGES,
  NOTIFICATION_TITLES,
};
