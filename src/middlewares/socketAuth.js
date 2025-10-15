const jwt = require('jsonwebtoken');
const User = require('../models/user');
const Organisation = require('../models/organisation');
const mongoose = require('mongoose');

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  }).select('_id companyName');
};

const socketAuth = async (socket, next) => {
  const token = socket.handshake.auth.token;

  if (!token) {
    return next(new Error('Authentication error: No token provided'));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    let entityId = null;
    let organisationId = null;
    let organisationData = null;
    let user = null;

    if (!decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id)
        .select('-password')
        .populate('entity_id', '_id name');

      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }

      entityId = mongoose.Types.ObjectId.isValid(decoded.entity_id)
        ? new mongoose.Types.ObjectId(decoded.entity_id)
        : null;

      if (user.role === 'organisation' || user.role === 'employee') {
        organisationData = await findUserOrganisation(user._id);
        organisationId = organisationData ? organisationData._id : null;
      }

      if (
        !organisationId &&
        decoded.organisation_id &&
        mongoose.Types.ObjectId.isValid(decoded.organisation_id)
      ) {
        organisationId = new mongoose.Types.ObjectId(decoded.organisation_id);
        organisationData = await Organisation.findById(organisationId).select('_id companyName');
      }
    }

    if (decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id).select('_id name email role');

      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }

      if (user.role === 'organisation' || user.role === 'employee') {
        organisationData = await findUserOrganisation(user._id);
        organisationId = organisationData ? organisationData._id : null;
      }
    }

    socket.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      entity_id: entityId,
      organisation_id: organisationId,
      organisation_data: organisationData,
      isOtpAuth: decoded.isOtpAuth || false,
    };

    next();
  } catch (err) {
    next(new Error(`Authentication error: ${err.message}`));
  }
};

module.exports = socketAuth;
