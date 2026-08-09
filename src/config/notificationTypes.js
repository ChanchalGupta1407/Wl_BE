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
  COMMUNITY_CONNECTION_REQUEST: 'COMMUNITY_CONNECTION_REQUEST',
  COMMUNITY_CONNECTION_ACCEPTED: 'COMMUNITY_CONNECTION_ACCEPTED',
  CAMPAIGN_EMAIL: 'CAMPAIGN_EMAIL',
  CALL_WAITER: 'CALL_WAITER',
  // Add other notification types here as needed
};

const NOTIFICATION_MESSAGES = {
  INVITATION_ACCEPTED: 'invitation_accepted', // Template name
  // Add other notification message templates here
  NEW_USER_REGISTERED: 'new_user_registered',
  COMMUNITY_CONNECTION_REQUEST: 'community_connection_request',
  COMMUNITY_CONNECTION_ACCEPTED: 'community_connection_accepted',
  // NOTE: no CALL_WAITER entry — waiter calls deliberately ship without email
  // (see notifyWaiterCalled in src/helper/notificationHelper.js). The previous
  // 'call_waiter' value pointed at a template that was never created.
};

const NOTIFICATION_TITLES = {
  INVITATION_ACCEPTED: 'Invitation Accepted',
  // Add other notification titles here
  NEW_USER_REGISTERED: 'New User Registered',
  COMMUNITY_CONNECTION_REQUEST: 'New Connection Interest',
  COMMUNITY_CONNECTION_ACCEPTED: 'Connection Accepted',
  CALL_WAITER: 'Waiter Called',
};

module.exports = {
  NOTIFICATION_TYPES,
  NOTIFICATION_MESSAGES,
  NOTIFICATION_TITLES,
};
