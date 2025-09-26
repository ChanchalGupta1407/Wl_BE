const mongoose = require('mongoose');

exports.validateRequiredFields = (body, fields) => {
    const missing = fields.filter(field => !body[field]);
    if (missing.length > 0) {
        return `Missing required fields: ${missing.join(", ")}`;
    }
    return null;
};

exports.isValidObjectId = (id) => {
    return mongoose.Types.ObjectId.isValid(id);
};

exports.checkRole = (userRole, allowedRoles) => {
    return allowedRoles.includes(userRole);
};

// Placeholder for geocoding function - needs actual implementation with a geocoding service
exports.geocodeAddress = async (address) => {
    console.warn(`Geocoding for address "${address}" is using a placeholder. Implement with a real geocoding service.`);
    // Return a default coordinate for now
    return { lat: 26.9124, lng: 75.7873 };
};
