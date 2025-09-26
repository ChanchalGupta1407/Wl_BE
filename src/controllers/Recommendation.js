const Entity = require('../models/entity');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');

// Default fallback location 
const DEFAULT_LOCATION = {
  lat: 26.9124,
  lng: 75.7873
};

// Common field selection for entities
const ENTITY_FIELDS = 'name address opening_time closing_time status images location spacetypes amenities email contact_no';

// function to calculate the distance between two coordinates using the Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the earth in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c; // Distance in km
}

// Validate coordinates
function validateCoordinates(lat, lng) {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lng);
  
  return !isNaN(latitude) && !isNaN(longitude) && 
         latitude >= -90 && latitude <= 90 && 
         longitude >= -180 && longitude <= 180;
}

// Get coordinates from request or use defaults
function getCoordinates(req, useDefaults = true) {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);

  if (validateCoordinates(lat, lng)) {
    return { lat, lng };
  }

  if (useDefaults) {
    return DEFAULT_LOCATION;
  }

  return null;
}

// Build base query for active and approved entities
function buildBaseQuery(userLongitude, userLatitude, maxDistance) {
  return {
    location: {
      $near: {
        $geometry: { type: "Point", coordinates: [userLongitude, userLatitude] },
        $maxDistance: maxDistance * 1000 // meters
      }
    },
    activity_status: 'Deactive',
    audit_status: 'Pending'
  };
}

// Build count query using $geoWithin instead of $near
function buildCountQuery(userLongitude, userLatitude, maxDistance) {
  return {
    location: {
      $geoWithin: {
        $centerSphere: [[userLongitude, userLatitude], maxDistance / 6371] // Convert km to radians
      }
    },
    activity_status: 'Deactive',
    audit_status: 'Pending'
  };
}

// Add distance to entities and sort by distance
function addDistanceAndSort(entities, userLatitude, userLongitude) {
const entitiesWithDistance = entities.map(entity => {
    const entityObj = entity.toObject();
     entityObj.spacetypes = entityObj.spacetypes?.map(st => ({
      ...st.spacetype?._doc ? st.spacetype._doc : st.spacetype,
      _id: st._id,
    })) || [];
     entityObj.amenities = entityObj.amenities?.map(am => ({
      ...am.amenity?._doc ? am.amenity._doc : am.amenity,
      _id: am._id,
    })) || [];
    if (entityObj.location?.coordinates) {
      const [long, lat] = entityObj.location.coordinates;
      entityObj.distance = calculateDistance(userLatitude, userLongitude, lat, long).toFixed(1);
    }
    return entityObj;
  });

  return entitiesWithDistance.sort((a, b) => a.distance - b.distance);
}

// Common entity query with population
function queryEntities(searchQuery, options = {}) {
  const { skip = 0, limit } = options;
  
  let query = Entity.find(searchQuery)
    .select(ENTITY_FIELDS)
    .populate('spacetypes.spacetype') 
    .populate('amenities.amenity'); 

  if (skip > 0) query = query.skip(skip);
  if (limit) query = query.limit(limit);

  return query;
}

/**
 * @description Retrieves a list of recommended entities (restaurants) based on the user's location.
 * It dynamically increases the search radius if no entities are found initially, up to a maximum allowed distance.
 * @route GET /api/recommendations/entity
 * @param {object} req - The request object, containing optional 'lat', 'lng', and 'maxDistance' query parameters.
 * @param {object} res - The response object.
 */
exports.getRecommendedEntity = asyncErrorHandler(async (req, res) => {
  const { maxDistance = 5 } = req.query;
  const { lat, lng } = getCoordinates(req); // Uses defaults if invalid

  const userLatitude = lat;
  const userLongitude = lng;
  let currentDistance = parseInt(maxDistance);
  const maxAllowedDistance = 50;
  let entities = [];

  // Keep increasing the search radius until entities are found or max distance reached
  while (entities.length === 0 && currentDistance <= maxAllowedDistance) {
    const searchQuery = buildBaseQuery(userLongitude, userLatitude, currentDistance);
    entities = await queryEntities(searchQuery, { limit: 20 });
    currentDistance += 5;
  }

  // If still no entities found, return default active & approved entities
  if (entities.length === 0) {
    entities = await queryEntities(
      { activity_status: 'Deactive', audit_status: 'Pending' },
      { limit: 10 }
    );
  }

  // Add distance and sort
  const sortedEntities = addDistanceAndSort(entities, userLatitude, userLongitude);

  success(res, 200, entities.length === 0
    ? 'No nearby entities found, showing defaults.'
    : `${entities.length} entities found within ${currentDistance - 5} km`, {
    data: sortedEntities,
    searchRadius: entities.length ? currentDistance - 5 : null,
  });
});

/**
 * @description Performs a text-based search for entities within a specified radius of the user's location.
 * Requires valid latitude and longitude for the search to be performed.
 * @route GET /api/recommendations/search
 * @param {object} req - The request object, containing 'query', 'lat', 'lng', 'maxDistance', 'page', and 'limit' query parameters.
 * @param {object} res - The response object.
 */
exports.searchEntity = asyncErrorHandler(async (req, res) => {
  const { query, maxDistance = 10, page = 1, limit = 10 } = req.query;
  
  // Get coordinates without defaults (required for search)
  const coordinates = getCoordinates(req, false);
  if (!coordinates) {
    return error(res, 400, 'Valid latitude and longitude are required');
  }

  const { lat: userLatitude, lng: userLongitude } = coordinates;
  const searchDistance = parseInt(maxDistance);
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const skip = (pageNum - 1) * limitNum;

  // Build search queries
  const findQuery = buildBaseQuery(userLongitude, userLatitude, searchDistance);
  const countQuery = buildCountQuery(userLongitude, userLatitude, searchDistance);

  // Add text search if query provided
  if (query && query.trim() !== '') {
    findQuery.$text = { $search: query };
    countQuery.$text = { $search: query };
  }
  
  // Fetch entities and total count
  const [entities, total] = await Promise.all([
    queryEntities(findQuery, { skip, limit: limitNum }),
    Entity.countDocuments(countQuery)
  ]);

  // Add distance and sort
  const sortedEntities = addDistanceAndSort(entities, userLatitude, userLongitude);
  
  success(res, 200, 'Search results fetched successfully', {
    data: sortedEntities,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum)
    },
    searchRadius: searchDistance,
    count: entities.length
  });
});