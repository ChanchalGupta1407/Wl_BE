const { error } = require('../../utils/responseHandler');
const mongoose = require('mongoose');

/**
 * Middleware factory that validates MongoDB ObjectIds in request parameters
 * @param {string|string[]} paramNames - Name(s) of the parameter(s) to validate
 * @param {string} [errorMessage] - Custom error message (optional)
 * @returns {Function} Express middleware function
 */
const validateMongooseId = (paramNames, errorMessage = 'Invalid ID format') => {
  return (req, res, next) => {
    const paramsToCheck = Array.isArray(paramNames) ? paramNames : [paramNames];

    for (const param of paramsToCheck) {
      const paramValue = req.params[param] || req.query[param] || req.body[param];

      if (paramValue && !mongoose.Types.ObjectId.isValid(paramValue)) {
        // If ID is invalid, skip this route and move to the next one
        return next('route');
      }
    }

    next();
  };
};

const validateEntityId = (param, entityName) => {
  return validateMongooseId(
    param,
    entityName ? `Invalid ${entityName} ID format` : 'Invalid ID format',
  );
};

const validateUserId = (param) => {
  return validateMongooseId(param, 'Invalid User ID format');
};

module.exports = {
  validateMongooseId,
  validateObjectId: validateMongooseId,
  validateEntityId,
  validateUserId,
};
