// const Booking = require('../models/booking');
const Subscription = require('../models/subscription');
const User = require('../models/user');
// const { subscribe } = require('../routes/audit');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId, validateRequiredFields, checkRole } = require('../utils/validationHelpers');

exports.getSubscriptions = asyncErrorHandler(async(req, res) => {
  const subscriptions = await Subscription.find();
  success(res, 200, 'Subscriptions fetched successfully', subscriptions);
});
exports.getSubscriptionsById = asyncErrorHandler(async(req, res) => {
  const { id } = req.params;

  if (!isValidObjectId(id)) {
    return error(res, 400, 'Invalid Subscription ID.');
  }

  const subscription = await Subscription.findById(id);

  if(!subscription) return error(res, 404, "Subscription not found");

  success(res, 200, 'Subscription fetched successfully', subscription);
});
exports.addSubscription = asyncErrorHandler(async(req, res) => {
  const { planType, price,  benefits, isRecommended } = req.body;

  const validationError = validateRequiredFields(req.body, ['planType', 'price', 'benefits']);
  if (validationError) {
    return error(res, 400, validationError);
  }

  const subscription = new Subscription({
    planType,
    price,
    benefits,
    isRecommended
    // createdAt
  })

  await subscription.save();
  success(res, 201, 'Subscription added successfully', subscription);
});
exports.optForSubscription = asyncErrorHandler(async (req, res) => {
  const { user_id, role } = req.user; 
  const { id } = req.params; 
  
  if (!checkRole(role, ["entity_manager", "referral_partner"])) {
    return error(res, 403, "Only entity managers and referral partners can opt for subscriptions.");
  }
  
  if (!isValidObjectId(id)) {
    return error(res, 400, "Subscription ID is required to subscribe.");
  }

  if (!isValidObjectId(user_id)) {
    return error(res, 400, "Invalid User ID.");
  }

  const subscription = await Subscription.findById(id);
  if (!subscription) {
    return error(res, 404, "Subscription not found.");
  }

  const updatedUser = await User.findByIdAndUpdate(
    user_id,
    { subscription: subscription._id },
    { new: true }
  );

  if (!updatedUser) {
    return error(res, 404, "User not found.");
  }

  success(res, 200, "Subscription opted successfully.", {
    data: {
      user_id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      subscription: {
        planId: subscription._id,
        planType: subscription.planType,
        price: subscription.price,
        benefits: subscription.benefits,
      },
    },
  });
});