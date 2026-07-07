const ServiceLocation = require('../models/serviceLocation');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

exports.createServiceLocation = asyncErrorHandler(async (req, res) => {
  const { country, state, city, isActive } = req.body;
  if (!country || !state || !city) {
    return error(res, 400, 'Country, state, and city are required.');
  }

  const existing = await ServiceLocation.findOne({ country, state, city });
  if (existing) {
    return error(res, 400, 'Service location already exists.');
  }

  const newLocation = await ServiceLocation.create({
    country,
    state,
    city,
    isActive: isActive !== undefined ? isActive : true,
  });

  success(res, 201, 'Service location created successfully', { location: newLocation });
});

exports.getAllServiceLocations = asyncErrorHandler(async (req, res) => {
  const locations = await ServiceLocation.find({}).sort({ country: 1, state: 1, city: 1 });
  success(res, 200, 'Service locations fetched successfully', { locations });
});

exports.getActiveServiceLocations = asyncErrorHandler(async (req, res) => {
  // We can fetch both active and inactive so the frontend can know what's "coming soon"
  // For the public API, we'll return all, but flag them. Or just return what is actively enabled or coming soon explicitly.
  const locations = await ServiceLocation.find({}).sort({ country: 1, state: 1, city: 1 });
  success(res, 200, 'Active service locations fetched successfully', { locations });
});

exports.updateServiceLocation = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { isActive } = req.body;

  const location = await ServiceLocation.findByIdAndUpdate(
    id,
    { isActive },
    { new: true, runValidators: true }
  );

  if (!location) {
    return error(res, 404, 'Service location not found.');
  }

  success(res, 200, 'Service location updated successfully', { location });
});

exports.updateOnboardingCharge = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const { onboardingCharge } = req.body;

  if (onboardingCharge === undefined || onboardingCharge === null) {
    return error(res, 400, 'onboardingCharge is required.');
  }

  const charge = Number(onboardingCharge);
  if (isNaN(charge) || charge < 0) {
    return error(res, 400, 'onboardingCharge must be a non-negative number.');
  }

  const location = await ServiceLocation.findByIdAndUpdate(
    id,
    { onboardingCharge: charge },
    { new: true, runValidators: true }
  );

  if (!location) {
    return error(res, 404, 'Service location not found.');
  }

  success(res, 200, 'Onboarding charge updated successfully', { location });
});

exports.deleteServiceLocation = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  const location = await ServiceLocation.findByIdAndDelete(id);
  if (!location) {
    return error(res, 404, 'Service location not found.');
  }

  success(res, 200, 'Service location deleted successfully', null);
});
