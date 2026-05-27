/* global fetch */
const { validateObjectId, validateEntityId } = require('../middlewares/validators');
const mongoose = require('mongoose');

exports.checkRequiredFields = (body, fields = []) => {
  const missing = fields.filter((field) => {
    const value = body[field];
    return value === undefined || value === null || value === '';
  });
  return missing;
};

exports.isProfessionalProfileComplete = (user) => {
  if (!user || user.role !== 'professional') {
    return true;
  }
  return Boolean(
    user.name &&
    user.email &&
    user.contact_no &&
    (user.linkedin || user.instagram)
  );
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

const logger = require('./logger');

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
        address.country || 'India',
      ]
        .filter(Boolean)
        .join(', ');
    }

    if (!searchQuery) {
      logger.warn('Empty address provided for geocoding');
      return null;
    }

    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=1`;

    const response = await fetch(url, {
      headers: { 'User-Agent': 'WorkLeisure/1.0' },
    });

    if (!response.ok) {
      logger.error('Geocoding API error: %s', response.status);
      return null;
    }

    const data = await response.json();

    if (data && data.length > 0) {
      logger.debug('Geocoded "%s" to: %s, %s', searchQuery, data[0].lat, data[0].lon);
      return {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
      };
    }

    logger.warn('No geocoding results for: %s', searchQuery);
    return null;
  } catch (error) {
    logger.error('Geocoding error: %s', error.message);
    return null;
  }
};
