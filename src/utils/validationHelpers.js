const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const mongoose = require('mongoose');

exports.checkRequiredFields = (body, fields = []) => {
  const missing = fields.filter((field) => {
    const value = body[field];
    return value === undefined || value === null || value === '';
  });
  return missing;
};

exports.validateRequiredFields = (fields = []) => {
  return (req, res, next) => {
    if (!req.body) {
      return res.status(400).json({ error: 'Request body is required' });
    }
    
    const missing = fields.filter((field) => {
      const value = req.body[field];
      return value === undefined || value === null || value === '';
    });
    
    if (missing.length > 0) {
      return res.status(400).json({ 
        error: 'Missing required fields',
        missingFields: missing 
      });
    }
    
    next();
  };
};



exports.checkRole = (userRole, allowedRoles) => {
  return allowedRoles.includes(userRole);
};

// Placeholder for geocoding function - needs actual implementation with a geocoding service
exports.geocodeAddress = async (address) => {
  console.warn(
    `Geocoding for address "${address}" is using a placeholder. Implement with a real geocoding service.`,
  );
  // Return a default coordinate for now
  return { lat: 26.9124, lng: 75.7873 };
};
