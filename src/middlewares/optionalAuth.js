const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/user');

/**
 * Attaches req.user when a valid Bearer token is present; otherwise continues without user.
 * Used for public routes that may return more data for hosts / venue managers / admins.
 */
const optionalAuth = async (req, res, next) => {
  const header = req.headers.authorization;
  const token = header && header.split(' ')[1];
  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.user_id || decoded.id;
    if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
      return next();
    }

    const user = await User.findById(userId).select('_id name email role entity_id').lean();
    if (!user) {
      return next();
    }

    let entityId = user.entity_id || null;
    if (decoded.entity_id && mongoose.Types.ObjectId.isValid(String(decoded.entity_id))) {
      entityId = new mongoose.Types.ObjectId(decoded.entity_id);
    }

    req.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      entity_id: entityId,
    };
  } catch {
    // Invalid or expired token — treat as anonymous
  }

  next();
};

module.exports = { optionalAuth };
