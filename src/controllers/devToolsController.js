const DevWhitelist = require('../models/devWhitelist');
const { success, error } = require('../utils/responseHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');

/**
 * Checks if an email is whitelisted for dev tools/autofill.
 * Only functional in non-production environments.
 */
exports.checkTesterStatus = asyncErrorHandler(async (req, res, next) => {
  // Hard gate: strictly for non-production environments
  const isAllowed =
    process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_TOOLS !== 'false';
  if (!isAllowed) {
    return error(res, 403, 'Dev tools are not available in this environment.');
  }

  const { email } = req.body;

  if (!email) {
    return error(res, 400, 'Email is required.');
  }

  const tester = await DevWhitelist.findOne({
    email: email.toLowerCase(),
    isActive: true,
  });

  success(res, 200, 'Success', { isTester: !!tester,
    message: tester ? 'Whitelisted tester identified.' : 'Regular user.' });
});

/**
 * Utility to add an email to the whitelist (for internal dev use/scripts).
 */
exports.addToWhitelist = asyncErrorHandler(async (req, res, next) => {
  const isAllowed =
    process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_TOOLS !== 'false';
  if (!isAllowed) {
    return error(res, 403, 'Not allowed in this environment.');
  }

  const { email, name } = req.body;

  let tester = await DevWhitelist.findOne({ email: email.toLowerCase() });

  if (tester) {
    tester.isActive = true;
    if (name) tester.name = name;
    await tester.save();
  } else {
    tester = await DevWhitelist.create({ email, name });
  }

  success(res, 201, 'Email added to dev whitelist.', { tester });
});
