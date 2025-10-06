const jwt = require('jsonwebtoken');
const User = require('../models/user');
const Organisation = require('../models/organisation');
const mongoose = require('mongoose');

const findUserOrganisation = async (userId) => {
  return await Organisation.findOne({
    $or: [{ owner: userId }, { employees: userId }],
  }).select('_id companyName');
};

const auth = async (req, res, next) => {
  const token = req.headers.authorization && req.headers.authorization.split(' ')[1];

  if (!token) {
    return res.status(401).json({ msg: 'No token, authorization denied' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
  console.log('Auth Middleware: Decoded User ID from token:', decoded.user_id);
    let entityId = null;
    let organisationId = null;
    let organisationData = null;
    let user = null;
    if (!decoded.isOtpAuth) {
      user = await User.findById(decoded.user_id)
        .select('-password')
        .populate('entity_id', '_id name');

      if (!user) {
        return res.status(401).json({ msg: 'Token is not valid' });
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
        return res.status(401).json({ msg: 'Token is not valid' });
      }

      if (user.role === 'organisation' || user.role === 'employee') {
        organisationData = await findUserOrganisation(user._id);
        organisationId = organisationData ? organisationData._id : null;
      }
    }

    req.user = {
      user_id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      entity_id: entityId,
      organisation_id: organisationId,
      organisation_data: organisationData,
      isOtpAuth: decoded.isOtpAuth || false,
    };

    req.entityId = entityId;
    req.organisationId = organisationId;

    next();
  } catch (err) {
    console.error('Auth Middleware Error:', err);
    res.status(401).json({ msg: 'Token is not valid', error: err.message });
  }
};

const authorize = (roles = []) => {
  if (typeof roles === 'string') {
    roles = [roles];
  }

  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({ msg: 'Not authorized, no role found' });
    }

    if (!roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ msg: `User role ${req.user.role} is not authorized to access this route` });
    }
    next();
  };
};

module.exports = {
  auth,
  authorize,
};
