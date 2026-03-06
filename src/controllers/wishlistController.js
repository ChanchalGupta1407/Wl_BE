const mongoose = require('mongoose');
const User = require('../models/user');
const Entity = require('../models/entity');
const { success, error } = require('../utils/responseHandler');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const logger = require('../utils/logger');

/**
 * Toggle a workspace in the user's wishlist (add if absent, remove if present)
 * POST /api/user/wishlist/:entityId
 */
exports.toggleWishlist = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { entityId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(entityId)) {
    return error(res, 400, 'Invalid entity ID');
  }

  // Verify entity exists
  const entityExists = await Entity.exists({ _id: entityId });
  if (!entityExists) {
    return error(res, 404, 'Workspace not found');
  }

  const user = await User.findById(userId).select('wishlist');
  if (!user) {
    return error(res, 404, 'User not found');
  }

  const index = user.wishlist.findIndex(
    (id) => id.toString() === entityId,
  );

  let added;
  if (index > -1) {
    // Already in wishlist → remove
    user.wishlist.splice(index, 1);
    added = false;
  } else {
    // Not in wishlist → add
    user.wishlist.push(entityId);
    added = true;
  }

  await user.save();

  return success(res, 200, added ? 'Added to wishlist' : 'Removed from wishlist', {
    added,
    wishlist: user.wishlist,
  });
});

/**
 * Get user's full wishlist with populated workspace data
 * GET /api/user/wishlist
 */
exports.getWishlist = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  const user = await User.findById(userId)
    .select('wishlist')
    .populate({
      path: 'wishlist',
      select: 'name images address pricePerHour weeklyAvailability mockReview amenities tables totalSeats totalAvailableSeats',
      populate: [
        { path: 'address', select: 'formattedAddress street city state country postalCode' },
        { path: 'amenities.amenity', select: '_id type value description icon isActive' },
      ],
    });

  if (!user) {
    return error(res, 404, 'User not found');
  }

  return success(res, 200, 'Wishlist fetched successfully', {
    data: user.wishlist || [],
  });
});

/**
 * Get just the entity IDs in user's wishlist (lightweight for card rendering)
 * GET /api/user/wishlist/ids
 */
exports.getWishlistIds = asyncErrorHandler(async (req, res) => {
  const userId = req.user.user_id;

  const user = await User.findById(userId).select('wishlist');
  if (!user) {
    return error(res, 404, 'User not found');
  }

  return success(res, 200, 'Wishlist IDs fetched successfully', {
    data: user.wishlist || [],
  });
});
