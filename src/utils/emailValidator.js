/**
 * Email validation utilities.
 * Blocks disposable/temporary email providers and validates domain structure.
 *
 * This list covers the most commonly abused disposable email services.
 * For production at scale, consider using a paid API like Kickbox, ZeroBounce, or mailcheck.ai.
 */

// ─── Disposable email domains (top ~200 most abused) ────────────────────────
const DISPOSABLE_DOMAINS = new Set([
  // Major disposable services
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamilmail.info',
  'grr.la',
  'sharklasers.com',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempail.com',
  'throwaway.email',
  'throwaway.cc',
  'trashmail.com',
  'trashmail.net',
  'trashmail.org',
  'trashmail.me',
  'trashmail.de',
  'trashemail.de',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.gq',
  'yopmail.net',
  'dispostable.com',
  'maildrop.cc',
  'mailnesia.com',
  'mailcatch.com',
  'fakeinbox.com',
  'fakemail.net',
  'emailondeck.com',
  'tempmailo.com',

  // 10minutemail variants
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minemail.com',
  'minutemail.com',
  'minuteinbox.com',

  // Guerrilla family
  'grr.la',
  'guerrillamail.biz',
  'guerrillamailblock.com',

  // Other popular ones
  'mailsac.com',
  'inboxbear.com',
  'getnada.com',
  'emailfake.com',
  'crazymailing.com',
  'tempinbox.com',
  'tempr.email',
  'discard.email',
  'mohmal.com',
  'clipmail.eu',
  'getairmail.com',
  'filzmail.com',
  'jetable.com',
  'harakirimail.com',
  'mailexpire.com',
  'mailforspam.com',
  'safetymail.info',
  'nomail.xl.cx',
  'spamgourmet.com',
  'mailnator.com',
  'bugmenot.com',
  'mytempemail.com',
  'tempmailaddress.com',
  'tempsky.com',

  // Commonly abused free providers used for spam
  'sharklasers.com',
  'spam4.me',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'mailcatch.com',
  'mailscrap.com',
  'mailhub.pw',
  'tempemails.io',

  // Indian disposable services
  'mailpoof.com',
  'moakt.com',
  'emailtemp.org',
  'burnermail.io',
  'rainmail.biz',
  'tempmails.net',
  'gmailnator.com',

  // Recent additions
  'tmail.ws',
  'tmpmail.org',
  'tmpmail.net',
  'emailondeck.com',
  'mailtrap.io',
  'mailhog.io',
  'ethereal.email',
  'fakemailgenerator.com',
  'disposableemailcheck.com',
  'boun.cr',
  'cool.fr.nf',
  'cuvox.de',
  'dayrep.com',
  'einrot.com',
  'fleckens.hu',
  'gustr.com',
  'jourrapide.com',
  'rhyta.com',
  'superrite.com',
  'teleworm.us',
  'armyspy.com',
]);

/**
 * Check if an email domain is a known disposable/temporary provider.
 * @param {string} email
 * @returns {boolean} true if disposable
 */
const isDisposableEmail = (email) => {
  if (!email || typeof email !== 'string') return false;
  const domain = email.toLowerCase().trim().split('@')[1];
  if (!domain) return false;
  return DISPOSABLE_DOMAINS.has(domain);
};

/**
 * Validates an email format more strictly than a basic regex.
 * Checks structure, length limits, and basic domain validity.
 * @param {string} email
 * @returns {{ valid: boolean, reason?: string }}
 */
const validateEmailStrict = (email) => {
  if (!email || typeof email !== 'string') {
    return { valid: false, reason: 'Email is required' };
  }

  const trimmed = email.trim().toLowerCase();

  // Length checks (RFC 5321)
  if (trimmed.length > 254) {
    return { valid: false, reason: 'Email address is too long' };
  }

  // Basic format
  const parts = trimmed.split('@');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Invalid email format' };
  }

  const [local, domain] = parts;

  if (!local || local.length > 64) {
    return { valid: false, reason: 'Invalid email format' };
  }

  if (!domain || domain.length > 253) {
    return { valid: false, reason: 'Invalid email domain' };
  }

  // Domain must have at least one dot
  if (!domain.includes('.')) {
    return { valid: false, reason: 'Invalid email domain' };
  }

  // TLD must be at least 2 chars
  const tld = domain.split('.').pop();
  if (!tld || tld.length < 2) {
    return { valid: false, reason: 'Invalid email domain' };
  }

  // No consecutive dots
  if (domain.includes('..') || local.includes('..')) {
    return { valid: false, reason: 'Invalid email format' };
  }

  // RFC-compliant regex (more thorough than simple regex)
  const emailRegex =
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, reason: 'Invalid email format' };
  }

  // Disposable check
  if (isDisposableEmail(trimmed)) {
    return {
      valid: false,
      reason:
        'Disposable or temporary email addresses are not allowed. Please use a permanent email.',
    };
  }

  return { valid: true };
};

module.exports = {
  isDisposableEmail,
  validateEmailStrict,
  DISPOSABLE_DOMAINS,
};
