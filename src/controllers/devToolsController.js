const DevWhitelist = require('../models/devWhitelist');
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
    return res.status(403).json({
      success: false,
      message: 'Dev tools are not available in this environment.',
      isTester: false,
    });
  }

  const { email } = req.body;

  if (!email) {
    return res.status(400).json({
      success: false,
      message: 'Email is required.',
      isTester: false,
    });
  }

  const tester = await DevWhitelist.findOne({
    email: email.toLowerCase(),
    isActive: true,
  });

  res.status(200).json({
    success: true,
    isTester: !!tester,
    message: tester ? 'Whitelisted tester identified.' : 'Regular user.',
  });
});

/**
 * Utility to add an email to the whitelist (for internal dev use/scripts).
 */
exports.addToWhitelist = asyncErrorHandler(async (req, res, next) => {
  const isAllowed =
    process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_TOOLS !== 'false';
  if (!isAllowed) {
    return res.status(403).json({ success: false, message: 'Not allowed in this environment.' });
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

  res.status(201).json({
    success: true,
    message: 'Email added to dev whitelist.',
    tester,
  });
});
