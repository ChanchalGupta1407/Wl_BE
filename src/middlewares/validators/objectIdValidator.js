const { error } = require('../../utils/responseHandler');
const { isValidObjectId } = require('mongoose').Types;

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
      
      if (paramValue && !isValidObjectId(paramValue)) {
        return error(res, 400, errorMessage.replace('{param}', param));
      }
    }
    
    next();
  };
};


const validateEntityId = (param, entityName) => {
  return validateMongooseId(param, entityName ? `Invalid ${entityName} ID format` : 'Invalid ID format');
};

module.exports = {
  validateMongooseId,
  validateObjectId: validateMongooseId,
  validateEntityId,
  isValidObjectId
};
