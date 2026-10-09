const Plan = require('../models/plan');
const { success, error } = require('../utils/responseHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const razorpayService = require('../services/razorpayService');
const logger = require('../utils/logger');
const { listDayPassTemplates, DAY_PASS_TEMPLATE_ORDER, DAY_PASS_PLAN_TEMPLATES } = require('../config/dayPassPlanTemplates');
const { PLAN_CAPABILITY_KEYS, getPlanCapabilities } = require('../services/planRulesService');
const { stripAutoCreditsIncludedBenefits, stripMandatoryFoodOrderBenefits } = require('../utils/planFeatureUtils');
const {
  isPricingOptionFreeTrial,
  resolveIncludedHoursForPlan,
  enrichPlanForPublicCatalog,
} = require('../services/freeTrialOfferService');
const { toRazorpayBilling } = require('../services/subscriptionDateUtils');

const NUMERIC_CONFIG_KEYS = ['includedCredits', 'maxHours', 'maxCoveredGuests'];

const PLAN_ID_SUFFIX_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

const generateStandardPlanId = (suffixSeed) => {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const suffix = (suffixSeed || '')
    .toString()
    .replace(/\+/g, '')
    .replace(/[^A-Z0-9]/gi, '')
    .toUpperCase()
    .slice(0, 6);
  let randomSuffix = suffix;
  while (randomSuffix.length < 6) {
    randomSuffix += PLAN_ID_SUFFIX_CHARS[Math.floor(Math.random() * PLAN_ID_SUFFIX_CHARS.length)];
  }
  return `PLAN-${yyyy}${mm}${dd}-${randomSuffix}`;
};

const sanitizePlanId = (planId) => {
  if (planId == null) return '';
  return String(planId).replace(/\+/g, '').trim();
};

const validateEntityPlanHoursRule = (userType, pricingOptions, config, period, tier) => {
  if (userType !== 'entity' || !Array.isArray(pricingOptions) || pricingOptions.length === 0) {
    return null;
  }
  const hasFreeTrialRow = pricingOptions.some((o) => o.isFreeTrial === true);
  if (!hasFreeTrialRow) return null;

  const hours = resolveIncludedHoursForPlan({
    userType: 'entity',
    period: period || 'month',
    tier: tier || 1,
    config: config || {},
  });
  if (hours == null || hours <= 0) {
    return 'Free trial pricing requires Max Covered Hours in plan rules so entities see included hours.';
  }
  return null;
};

const sanitizePlanConfig = (config = {}) => {
  if (!config || typeof config !== 'object') return undefined;
  const sanitized = {};
  for (const key of PLAN_CAPABILITY_KEYS) {
    if (typeof config[key] === 'boolean') sanitized[key] = config[key];
  }
  for (const key of NUMERIC_CONFIG_KEYS) {
    if (typeof config[key] === 'number') sanitized[key] = config[key];
  }
  return sanitized;
};

const mergePlanConfig = (existing = {}, incoming = {}) => {
  const merged = { ...(existing?.toObject?.() || existing || {}) };
  for (const [key, value] of Object.entries(incoming)) {
    if (value === null) delete merged[key];
    else if (value !== undefined) merged[key] = value;
  }
  return merged;
};

// @route   GET /api/v1/admin/plans/templates/day-pass
exports.getDayPassPlanTemplates = asyncErrorHandler(async (_req, res) => {
  success(res, 200, 'Day pass plan templates fetched', { templates: listDayPassTemplates() });
});

// @route   POST /api/v1/admin/plans/sync-day-pass
// @desc    Upsert Economical / Premium / VIP day pass plans from templates (keeps price & planId)
exports.syncDayPassPlans = asyncErrorHandler(async (_req, res) => {
  const results = [];

  for (const templateId of DAY_PASS_TEMPLATE_ORDER) {
    const template = DAY_PASS_PLAN_TEMPLATES[templateId];
    const config = sanitizePlanConfig(template.config);
    let plan = await Plan.findOne({ name: template.name }).setOptions({ _includeDeleted: true });

    if (plan) {
      plan.period = template.period;
      plan.billingType = template.billingType;
      plan.userType = template.userType;
      plan.tier = template.tier;
      plan.description = template.description;
      plan.features = [...template.features];
      plan.config = config;
      plan.isDeleted = false;
      plan.markModified('config');
      plan.markModified('features');
      await plan.save();
      results.push({ id: templateId, action: 'updated', planId: plan.planId, name: plan.name });
    } else {
      const generatedPlanId = generateStandardPlanId(templateId.toUpperCase().slice(0, 3));

      plan = await Plan.create({
        planId: generatedPlanId,
        name: template.name,
        userType: template.userType,
        planPrice: 0,
        period: template.period,
        description: template.description,
        features: [...template.features],
        billingType: template.billingType,
        tier: template.tier,
        config,
        isActive: false,
      });
      results.push({ id: templateId, action: 'created', planId: plan.planId, name: plan.name });
    }
  }

  success(res, 200, 'Day pass plans synced from templates', { results });
});

// Enrich plan payload with effective capabilities (tier inheritance applied)
const enrichPlanWithCapabilities = (planDoc) => {
  if (!planDoc) return planDoc;
  const plain = planDoc.toObject ? planDoc.toObject() : { ...planDoc };
  plain.features = stripAutoCreditsIncludedBenefits(plain.features);
  if (plain.userType === 'entity') {
    plain.features = stripMandatoryFoodOrderBenefits(plain.features);
  }
  if (Array.isArray(plain.pricingOptions)) {
    plain.pricingOptions = plain.pricingOptions.map((opt) => ({
      ...opt,
      features: stripAutoCreditsIncludedBenefits(opt.features),
    }));
  }
  plain.effectiveCapabilities = getPlanCapabilities(plain);
  return plain;
};

/** Admin API + preview: capabilities plus catalog fields (e.g. computedIncludedHours on trial rows). */
const enrichPlanForAdmin = (planDoc) => enrichPlanForPublicCatalog(enrichPlanWithCapabilities(planDoc));

const RAZORPAY_PERIOD_MAP = {
  day: 'daily',
  week: 'weekly',
  month: 'monthly',
  year: 'yearly',
};

const resolveRazorpayPeriod = (period) => {
  if (!period || typeof period !== 'string') return null;
  return RAZORPAY_PERIOD_MAP[period.toLowerCase()] || null;
};

const createRazorpayPlanForPricingOption = async ({
  planId,
  planName,
  userType,
  period,
  option,
}) => {
  const billing = toRazorpayBilling(period || option.duration, period || 'month');
  if (billing.unsupported) {
    throw new Error(billing.reason);
  }
  if (!billing.period) {
    throw new Error('Invalid period provided for Razorpay plan.');
  }
  const amount = Number(option.price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const label = (option.label || option.duration || 'Option').trim();
  const razorpayPlan = await razorpayService.createPlan({
    period: billing.period,
    interval: billing.interval,
    item: {
      name: `${planName} – ${label}`,
      amount: amount * 100,
      currency: 'INR',
      description: (option.description || '').trim(),
    },
    notes: {
      planId,
      userType,
      pricingOption: option.duration || label,
      billingUnit: billing.unit,
      billingCount: String(billing.count),
    },
  });
  return { razorpayPlan, billing };
};

/** Create or refresh Razorpay plans on paid entity pricing rows when billing is recurring. */
const syncEntityRecurringRazorpayPricingOptions = async ({
  planId,
  planName,
  userType,
  period,
  pricingOptions,
  previousOptions = [],
}) => {
  if (!Array.isArray(pricingOptions)) return pricingOptions;

  const previousById = new Map(
    (previousOptions || []).map((o) => [String(o._id), o]),
  );

  for (const opt of pricingOptions) {
    if (opt.isFreeTrial || Number(opt.price) <= 0) {
      opt.razorpay_plan_id = undefined;
      continue;
    }

    const prev = opt._id ? previousById.get(String(opt._id)) : null;
    const priceChanged = prev && Number(prev.price) !== Number(opt.price);
    const labelChanged = prev && String(prev.label || '') !== String(opt.label || '');
    const durationChanged =
      prev && String(prev.duration || '') !== String(opt.duration || '');
    const expected = toRazorpayBilling(period || opt.duration, period || 'month');
    const cycleMismatch =
      Number(opt.razorpay_interval) !== expected.interval ||
      String(opt.razorpay_period || '') !== expected.period;
    const needsNewPlan =
      !opt.razorpay_plan_id ||
      priceChanged ||
      labelChanged ||
      durationChanged ||
      cycleMismatch;

    if (!needsNewPlan) continue;

    const created = await createRazorpayPlanForPricingOption({
      planId,
      planName,
      userType,
      period,
      option: opt,
    });
    if (created?.razorpayPlan?.id) {
      opt.razorpay_plan_id = created.razorpayPlan.id;
      opt.razorpay_interval = created.billing.interval;
      opt.razorpay_period = created.billing.period;
    }
  }

  return pricingOptions;
};

const normalizeEntityPricingOptions = (pricingOptions, existingOptions = []) => {
  if (!Array.isArray(pricingOptions)) return pricingOptions;

  const existingById = new Map(
    (existingOptions || []).map((o) => [String(o._id), o]),
  );

  return pricingOptions.map((raw) => {
    const isFreeTrial = raw.isFreeTrial === true;
    const entry = {
      duration: raw.duration,
      label: raw.label,
      price: isFreeTrial ? 0 : Number(raw.price) || 0,
      description: (raw.description || '').trim(),
      features: Array.isArray(raw.features)
        ? stripAutoCreditsIncludedBenefits(raw.features.filter((f) => String(f).trim()))
        : [],
      isFreeTrial,
    };

    if (raw._id) {
      entry._id = raw._id;
      const prev = existingById.get(String(raw._id));
      if (prev?.razorpay_plan_id && !isFreeTrial) {
        entry.razorpay_plan_id = prev.razorpay_plan_id;
        if (prev.razorpay_interval) entry.razorpay_interval = prev.razorpay_interval;
        if (prev.razorpay_period) entry.razorpay_period = prev.razorpay_period;
      }
    } else if (raw.razorpay_plan_id && !isFreeTrial) {
      entry.razorpay_plan_id = raw.razorpay_plan_id;
      if (raw.razorpay_interval) entry.razorpay_interval = raw.razorpay_interval;
      if (raw.razorpay_period) entry.razorpay_period = raw.razorpay_period;
    }

    if (isFreeTrial) {
      const t = raw.trialOffer || {};
      entry.trialOffer = {
        name: (t.name || raw.label || 'Free Trial').trim(),
        durationDays:
          t.durationDays != null && t.durationDays !== '' ? Number(t.durationDays) : undefined,
      };
    }

    return entry;
  });
};

/** Replace pricing options and strip nested trialOffer when row is paid (avoids stale Mongoose merge). */
const applyPricingOptionsToPlan = (plan, pricingOptions) => {
  if (!Array.isArray(pricingOptions)) return;

  plan.pricingOptions = normalizeEntityPricingOptions(
    pricingOptions,
    plan.pricingOptions || [],
  );
  for (const opt of plan.pricingOptions) {
    if (!opt.isFreeTrial) {
      opt.set('trialOffer', undefined);
    } else if (typeof opt.set === 'function') {
      opt.set('trialOffer.offerStartDate', undefined);
      opt.set('trialOffer.offerEndDate', undefined);
      opt.set('trialOffer.isActive', undefined);
      opt.set('trialOffer.description', undefined);
      opt.set('trialOffer.eligibilityCriteria', undefined);
    }
  }
  plan.markModified('pricingOptions');
};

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
    pricingOptions,
    hasFreeTrial,
    freeTrialUntil,
    billingType,
    tier,
    config,
  } = req.body;

  // Basic required fields validation
  const normalizedPlanId = sanitizePlanId(planId);
  if (!normalizedPlanId || !name || !userType) {
    return error(res, 400, 'planId, name and userType are required fields.');
  }

  const isEntityCustomPlan =
    userType === 'entity' && Array.isArray(pricingOptions) && pricingOptions.length > 0;

  const entityHoursError = validateEntityPlanHoursRule(
    userType,
    pricingOptions,
    config,
    period,
    tier,
  );
  if (entityHoursError) {
    return error(res, 400, entityHoursError);
  }

  // For recurring plans, ensure planPrice and period are valid
  if (billingType !== 'one_time' && !isEntityCustomPlan) {
    if (typeof planPrice !== 'number' || planPrice <= 0) {
      return error(res, 400, 'planPrice must be a positive number for recurring plans.');
    }
    if (!period) {
      return error(res, 400, 'period is required for recurring plans.');
    }
  }

  const existingPlan = await Plan.findOne({ planId: normalizedPlanId });
  if (existingPlan) {
    return error(res, 400, 'Plan with this planId already exists.');
  }

  let razorpayPlan;

  // Entity master plans bill per pricing row (orders), not one Razorpay subscription plan.
  if (billingType !== 'one_time' && !isEntityCustomPlan) {
    const billing = toRazorpayBilling(period, period || 'month');
    if (billing.unsupported) {
      return error(res, 400, billing.reason);
    }
    if (!billing.period) {
      return error(res, 400, 'Invalid period provided for Razorpay plan.');
    }

    try {
      razorpayPlan = await razorpayService.createPlan({
        period: billing.period,
        interval: billing.interval,
        item: {
          name: name,
          amount: planPrice * 100,
          currency: 'INR',
          description: description,
        },
        notes: {
          planId: normalizedPlanId,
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

  const resolvedPlanPrice = isEntityCustomPlan ? 0 : planPrice;
  const resolvedBillingType = billingType || 'recurring';

  let entityPricingOptions = isEntityCustomPlan
    ? normalizeEntityPricingOptions(pricingOptions)
    : null;

  if (
    isEntityCustomPlan &&
    resolvedBillingType !== 'one_time'
  ) {
    if (!period) {
      return error(res, 400, 'period is required for recurring entity plans.');
    }
    try {
      entityPricingOptions = await syncEntityRecurringRazorpayPricingOptions({
        planId: normalizedPlanId,
        planName: name,
        userType,
        period,
        pricingOptions: entityPricingOptions,
      });
    } catch (razorpayError) {
      logger.error('Error creating Razorpay plans for entity pricing options: %O', razorpayError);
      const message =
        razorpayError?.error?.description ||
        razorpayError?.message ||
        'Failed to create plan in Razorpay. Please check plan details and try again.';
      const isClientError =
        razorpayError?.statusCode === 400 ||
        /Razorpay does not allow auto-debit/i.test(String(razorpayError?.message || ''));
      return error(res, isClientError ? 400 : 500, message);
    }
  }

  const plan = await Plan.create({
    planId: normalizedPlanId,
    name,
    userType,
    planPrice: resolvedPlanPrice,
    period: isEntityCustomPlan ? period || 'month' : period,
    description: isEntityCustomPlan ? '' : description,
    features: isEntityCustomPlan ? [] : features,
    isRecommended,
    displayColor,
    isActive,
    isCustomPricing, // New field
    pricingOptions: isEntityCustomPlan ? entityPricingOptions : pricingOptions,
    hasFreeTrial: isEntityCustomPlan ? false : hasFreeTrial,
    freeTrialUntil: isEntityCustomPlan ? null : freeTrialUntil,
    billingType: resolvedBillingType,
    tier,
    config: sanitizePlanConfig(
      userType === 'entity' ? { ...(config || {}), waiveMandatoryFood: true } : config,
    ),
    razorpay_plan_id: razorpayPlan ? razorpayPlan.id : undefined,
  });

  success(res, 201, 'Plan created successfully', enrichPlanForAdmin(plan));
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
    data: plans.map(enrichPlanForAdmin),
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

  success(res, 200, 'Plan fetched successfully', enrichPlanForAdmin(plan));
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
    pricingOptions,
    hasFreeTrial,
    freeTrialUntil,
    billingType,
    tier,
    config,
  } = req.body;

  let plan = await Plan.findById(req.params.id);

  if (!plan) {
    return error(res, 404, 'Plan not found');
  }

  const resolvedUserType = userType || plan.userType;
  const entityHoursError = validateEntityPlanHoursRule(
    resolvedUserType,
    pricingOptions || plan.pricingOptions,
    config || plan.config,
    period || plan.period,
    tier !== undefined ? tier : plan.tier,
  );
  if (entityHoursError) {
    return error(res, 400, entityHoursError);
  }

  const isEntityCustomPlan =
    resolvedUserType === 'entity' &&
    Array.isArray(pricingOptions || plan.pricingOptions) &&
    (pricingOptions || plan.pricingOptions).length > 0;

  const resolvedBillingTypeForUpdate = billingType || plan.billingType || 'recurring';

  // Top-level Razorpay plan (non-entity or entity without pricing rows)
  const isRecurring =
    !isEntityCustomPlan && resolvedBillingTypeForUpdate !== 'one_time';

  const hasRazorpayRelevantChanges =
    (name && name !== plan.name) ||
    (planPrice && planPrice !== plan.planPrice) ||
    (description && description !== plan.description) ||
    (period && period !== plan.period);

  if (isRecurring && hasRazorpayRelevantChanges) {
    const newPeriod = period || plan.period;
    const billing = toRazorpayBilling(newPeriod, newPeriod || 'month');
    if (billing.unsupported) {
      return error(res, 400, billing.reason);
    }
    if (!billing.period) {
      return error(res, 400, 'Invalid period provided for Razorpay plan.');
    }

    try {
      const newRazorpayPlan = await razorpayService.createPlan({
        period: billing.period,
        interval: billing.interval,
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
  if (planPrice !== undefined && planPrice !== null && !Number.isNaN(Number(planPrice))) {
    plan.planPrice = Number(planPrice);
  }
  plan.isRecommended = isRecommended !== undefined ? isRecommended : plan.isRecommended;
  plan.displayColor = displayColor || plan.displayColor;
  plan.isActive = isActive !== undefined ? isActive : plan.isActive;
  plan.isCustomPricing = isCustomPricing !== undefined ? isCustomPricing : plan.isCustomPricing;
  if (Array.isArray(pricingOptions)) {
    applyPricingOptionsToPlan(plan, pricingOptions);
  }

  const isEntityCustomPlanAfterSave =
    plan.userType === 'entity' &&
    Array.isArray(plan.pricingOptions) &&
    plan.pricingOptions.length > 0;

  if (!isEntityCustomPlanAfterSave) {
    plan.description = description !== undefined && description !== null ? description : plan.description;
    if (features !== undefined) plan.features = features;
  }
  if (period) {
    plan.period = period;
  } else if (!plan.period) {
    plan.period = 'month';
  }

  if (isEntityCustomPlanAfterSave) {
    plan.hasFreeTrial = false;
    plan.freeTrialUntil = null;
    plan.description = '';
    plan.features = [];
    plan.planPrice = 0;
    if (billingType) {
      plan.billingType = billingType;
    }
  } else {
    plan.hasFreeTrial = hasFreeTrial !== undefined ? hasFreeTrial : plan.hasFreeTrial;
    if (freeTrialUntil !== undefined) plan.freeTrialUntil = freeTrialUntil;
    if (billingType) {
      plan.billingType = billingType;
    }
  }

  if (
    isEntityCustomPlanAfterSave &&
    plan.billingType !== 'one_time'
  ) {
    const previousOptions = (plan.pricingOptions || []).map((o) =>
      o.toObject ? o.toObject() : { ...o },
    );
    try {
      const synced = await syncEntityRecurringRazorpayPricingOptions({
        planId: plan.planId,
        planName: plan.name,
        userType: plan.userType,
        period: plan.period,
        pricingOptions: plan.pricingOptions.map((o) =>
          o.toObject ? o.toObject() : { ...o },
        ),
        previousOptions,
      });
      plan.pricingOptions = synced;
      plan.markModified('pricingOptions');
    } catch (razorpayError) {
      logger.error('Error syncing Razorpay plans for entity pricing options: %O', razorpayError);
      const message =
        razorpayError?.error?.description ||
        razorpayError?.message ||
        'Failed to update plan in Razorpay. Please check plan details and try again.';
      const isClientError =
        razorpayError?.statusCode === 400 ||
        /Razorpay does not allow auto-debit/i.test(String(razorpayError?.message || ''));
      return error(res, isClientError ? 400 : 500, message);
    }
  }

  if (tier !== undefined && plan.userType !== 'entity') {
    plan.tier = tier;
  }
  if (config && typeof config === 'object') {
    const merged = mergePlanConfig(plan.config, config);
    if (plan.userType === 'entity') {
      merged.waiveMandatoryFood = true;
    }
    plan.config = sanitizePlanConfig(merged);
    plan.markModified('config');
  }

  await plan.save();

  success(res, 200, 'Plan updated successfully', enrichPlanForAdmin(plan));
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
