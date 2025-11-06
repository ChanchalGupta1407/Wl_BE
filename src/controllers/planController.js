const Plan = require('../models/plan');
const { success, error } = require('../utils/responseHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const razorpayService = require('../services/razorpayService');

// @route   POST /api/v1/admin/plans
// @desc    Create a new subscription plan
// @access  Admin
exports.createPlan = asyncErrorHandler(async (req, res) => {
  const {
    planId,
    name,
    userType,
    planPrice, // Replaced minPrice and maxPrice
    period,
    description,
    features,
    isRecommended,
    displayColor,
    isActive,
    isCustomPricing, // New field
  } = req.body;

  const existingPlan = await Plan.findOne({ planId });
  if (existingPlan) {
    return error(res, 400, 'Plan with this planId already exists.');
  }

  const razorpayPeriodMap = {
    day: 'daily',
    week: 'weekly',
    month: 'monthly',
    year: 'yearly',
  };

  // Validate period before normalization
  if (!period || typeof period !== 'string') {
    return error(res, 400, 'Invalid period provided for Razorpay plan.');
  }

  const razorpayPeriod = razorpayPeriodMap[period.toLowerCase()];

  if (!razorpayPeriod) {
    return error(res, 400, 'Invalid period provided for Razorpay plan.');
  }

  let razorpayPlan;
  try {
    razorpayPlan = await razorpayService.createPlan({
      period: razorpayPeriod,
      interval: 1,
      item: {
        name: name,
        amount: planPrice * 100,
        currency: 'INR',
        description: description,
      },
      notes: {
        planId: planId,
        userType: userType,
      },
    });
  } catch (razorpayError) {
    console.error('Error creating Razorpay plan:', razorpayError);
    return error(
      res,
      500,
      'Failed to create plan in Razorpay. Please check plan details and try again.',
    );
  }

  const plan = await Plan.create({
    planId,
    name,
    userType,
    planPrice, // Replaced minPrice and maxPrice
    period,
    description,
    features,
    isRecommended,
    displayColor,
    isActive,
    isCustomPricing, // New field
    razorpay_plan_id: razorpayPlan.id,
  });

  success(res, 201, 'Plan created successfully', plan);
});

// @route   GET /api/v1/admin/plans
// @desc    Get all subscription plans (admin view)
// @access  Admin
exports.getPlans = asyncErrorHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  // Only fetch active and non-deleted plans
  const filter = { isDeleted: { $ne: true } };

  const plans = await Plan.find(filter).skip(skip).limit(limit);

  const totalPlans = await Plan.countDocuments(filter);

  success(res, 200, 'Plans fetched successfully', {
    data: plans,
    currentPage: page,
    totalPages: Math.ceil(totalPlans / limit),
    totalPlans,
    limit,
  });
});

// @route   GET /api/v1/admin/plans/:id
// @desc    Get a single subscription plan by ID
// @access  Admin
exports.getPlanById = asyncErrorHandler(async (req, res) => {
  const plan = await Plan.findById(req.params.id);

  if (!plan) {
    return error(res, 404, 'Plan not found');
  }

  success(res, 200, 'Plan fetched successfully', plan);
});

// @route   PUT /api/v1/admin/plans/:id
// @desc    Update a subscription plan
// @access  Admin
exports.updatePlan = asyncErrorHandler(async (req, res) => {
  const {
    name,
    userType,
    planPrice, // Replaced minPrice and maxPrice
    period,
    description,
    features,
    isRecommended,
    displayColor,
    isActive,
    isCustomPricing, // New field
  } = req.body;

  let plan = await Plan.findById(req.params.id);

  if (!plan) {
    return error(res, 404, 'Plan not found');
  }

  plan.name = name || plan.name;
  plan.userType = userType || plan.userType;
  plan.planPrice = planPrice || plan.planPrice; // Replaced minPrice and maxPrice
  plan.period = period || plan.period;
  plan.description = description || plan.description;
  plan.features = features || plan.features;
  plan.isRecommended = isRecommended !== undefined ? isRecommended : plan.isRecommended;
  plan.displayColor = displayColor || plan.displayColor;
  plan.isActive = isActive !== undefined ? isActive : plan.isActive;
  plan.isCustomPricing = isCustomPricing !== undefined ? isCustomPricing : plan.isCustomPricing; // New field

  await plan.save();

  success(res, 200, 'Plan updated successfully', plan);
});

// @route   DELETE /api/v1/admin/plans/:id
// @desc    Delete a subscription plan
// @access  Admin
exports.deletePlan = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const plan = await Plan.findById(id);

  if (!plan) {
    return error(res, 404, 'Plan not found');
  }

  // Prevent double deletion
  if (plan.isDeleted) {
    return error(res, 400, 'Plan already soft deleted');
  }

  // Soft delete: mark as archived and set isDeleted = true
  plan.status = 'Archived';
  plan.isDeleted = true; // ✅ added
  await plan.save();

  success(res, 200, 'Plan soft deleted successfully', { plan });
});
