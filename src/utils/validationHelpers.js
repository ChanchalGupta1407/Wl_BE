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
        missingFields: missing,
      });
    }

    next();
  };
};

exports.checkRole = (userRole, allowedRoles) => {
  return allowedRoles.includes(userRole);
};

/**
 * Geocode an address to coordinates using OpenStreetMap Nominatim API
 * @param {Object|string} address - Address object with street/city/state/pincode or address string
 * @returns {Promise<{lat: number, lng: number}|null>} Coordinates or null if geocoding fails
 */
exports.geocodeAddress = async (address) => {
  try {
    // Build search query from address
    let searchQuery = '';
    if (typeof address === 'string') {
      searchQuery = address;
    } else if (address && typeof address === 'object') {
      searchQuery = [
        address.street,
        address.city,
        address.state,
        address.pincode,
        address.country || 'India'
      ].filter(Boolean).join(', ');
    }
    
    if (!searchQuery) {
      console.warn('Empty address provided for geocoding');
      return null;
    }

    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=1`;
    
    const response = await fetch(url, {
      headers: { 'User-Agent': 'WorkLeisure/1.0' }
    });
    
    if (!response.ok) {
      console.error('Geocoding API error:', response.status);
      return null;
    }
    
    const data = await response.json();
    
    if (data && data.length > 0) {
      console.log(`Geocoded "${searchQuery}" to: ${data[0].lat}, ${data[0].lon}`);
      return {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon)
      };
    }
    
    console.warn(`No geocoding results for: ${searchQuery}`);
    return null;
  } catch (error) {
    console.error('Geocoding error:', error.message);
    return null;
  }
};
