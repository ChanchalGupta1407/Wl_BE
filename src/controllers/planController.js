const Plan = require('../models/plan');
const { success, error } = require('../utils/responseHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const razorpayService = require('../services/razorpayService');
const logger = require('../utils/logger');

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
    billingType,
    tier,
  } = req.body;

  const existingPlan = await Plan.findOne({ planId });
  if (existingPlan) {
    return error(res, 400, 'Plan with this planId already exists.');
  }

  let razorpayPlan;

  // Only create Razorpay plan if it is NOT a one-time plan
  if (billingType !== 'one_time') {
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

    try {
      razorpayPlan = await razorpayService.createPlan({
        period: razorpayPeriod,
        interval: razorpayPeriod === 'daily' ? 7 : 1,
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
      logger.error('Error creating Razorpay plan: %O', razorpayError);
      return error(
        res,
        500,
        'Failed to create plan in Razorpay. Please check plan details and try again.',
      );
    }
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
    billingType,
    tier,
    razorpay_plan_id: razorpayPlan ? razorpayPlan.id : undefined,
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

  const { userType, isActive, sortBy, sortOrder, search } = req.query;

  // Base filter for non-deleted plans
  const filter = { isDeleted: { $ne: true } };

  // Add additional filters if provided
  if (userType) {
    filter.userType = userType;
  }
  if (isActive !== undefined) {
    filter.isActive = isActive;
  }

  // Optional search by plan name or planId. Applied to the shared `filter` so the page of
  // results and `totalPlans` below are always counted over the same set.
  if (search?.trim()) {
    const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: searchRegex }, { planId: searchRegex }];
  }

  // Build sort object
  const sort = {};
  if (sortBy) {
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;
  } else {
    // Default sort
    sort.createdAt = -1;
  }

  const plans = await Plan.find(filter).sort(sort).skip(skip).limit(limit);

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
    planPrice,
    period,
    description,
    features,
    isRecommended,
    displayColor,
    isActive,
    isCustomPricing,
    billingType,
    tier,
  } = req.body;

  let plan = await Plan.findById(req.params.id);

  if (!plan) {
    return error(res, 404, 'Plan not found');
  }

  // Determine if we should interact with Razorpay
  // We only interact if it's NOT a one_time plan (either existing or new)
  // If we are changing TO one_time, we might just ignore Razorpay updates?
  // For simplicity, let's assume we only update Razorpay if the target state is recurring.
  const isRecurring = (billingType || plan.billingType) !== 'one_time';

  const hasRazorpayRelevantChanges =
    (name && name !== plan.name) ||
    (planPrice && planPrice !== plan.planPrice) ||
    (description && description !== plan.description) ||
    (period && period !== plan.period);

  if (isRecurring && hasRazorpayRelevantChanges) {
    const razorpayPeriodMap = {
      day: 'daily',
      week: 'weekly',
      month: 'monthly',
      year: 'yearly',
    };

    const newPeriod = period || plan.period;
    const razorpayPeriod = razorpayPeriodMap[newPeriod.toLowerCase()];

    if (!razorpayPeriod) {
      return error(res, 400, 'Invalid period provided for Razorpay plan.');
    }

    try {
      const newRazorpayPlan = await razorpayService.createPlan({
        period: razorpayPeriod,
        interval: razorpayPeriod === 'daily' ? 7 : 1,
        item: {
          name: name || plan.name,
          amount: (planPrice || plan.planPrice) * 100,
          currency: 'INR',
          description: description || plan.description,
        },
        notes: {
          planId: plan.planId,
          userType: userType || plan.userType,
        },
      });
      plan.razorpay_plan_id = newRazorpayPlan.id;
    } catch (razorpayError) {
      logger.error('Error creating new Razorpay plan during update: %O', razorpayError);
      return error(
        res,
        500,
        'Failed to update plan in Razorpay. Please check plan details and try again.',
      );
    }
  }

  // Update local plan details
  plan.name = name || plan.name;
  plan.userType = userType || plan.userType;
  plan.planPrice = planPrice || plan.planPrice;
  plan.period = period || plan.period;
  plan.description = description || plan.description;
  plan.features = features || plan.features;
  plan.isRecommended = isRecommended !== undefined ? isRecommended : plan.isRecommended;
  plan.displayColor = displayColor || plan.displayColor;
  plan.isActive = isActive !== undefined ? isActive : plan.isActive;
  plan.isCustomPricing = isCustomPricing !== undefined ? isCustomPricing : plan.isCustomPricing;
  plan.billingType = billingType || plan.billingType;
  if (tier !== undefined) plan.tier = tier;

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
