/**
 * @file leadConstants.js
 * @description Centralized constants for the CRM / Lead Management module.
 * Single source of truth — import from here in models, controllers, and any scripts.
 */

const LEAD_STATUSES = ['New', 'Contacted', 'Meeting/Demo', 'Negotiation', 'Converted', 'Lost'];

const LEAD_SOURCES = [
  'Email OTP',
  'Admin Created',
  'Contact Us',
  'Website form',
  'Event',
  'Event Registration',
  'Referral',
  'Cold outreach',
  'Other',
];

const LEAD_SOURCE_TYPES = ['admin_created', 'email_otp', 'contact_us', 'other'];

const LEAD_ACTIVITY_TYPES = ['system', 'note'];

module.exports = {
  LEAD_STATUSES,
  LEAD_SOURCES,
  LEAD_SOURCE_TYPES,
  LEAD_ACTIVITY_TYPES,
};
