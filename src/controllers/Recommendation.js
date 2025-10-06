const Entity = require("../models/entity");
const asyncErrorHandler = require("../utils/asyncErrorHandler");
const { success, error } = require("../utils/responseHandler");

// Default fallback location
const DEFAULT_LOCATION = {
  lat: 26.9124,
  lng: 75.7873,
};

// Common field selection for entities
const ENTITY_FIELDS =
  "name address opening_time closing_time status images location distance spacetypes amenities email contact_no tables";

/**
 * Calculate the distance between two points on Earth using the Haversine formula
 * @param {number} lat1 - Latitude of point 1 in decimal degrees
 * @param {number} lon1 - Longitude of point 1 in decimal degrees
 * @param {number} lat2 - Latitude of point 2 in decimal degrees
 * @param {number} lon2 - Longitude of point 2 in decimal degrees
 * @param {boolean} inMeters - If true, return distance in meters; otherwise in kilometers
 * @returns {number} Distance between the two points in kilometers or meters
 */
function calculateDistance(lat1, lon1, lat2, lon2, inMeters = false) {
  // Convert latitude and longitude from degrees to radians
  const lat1Rad = lat1 * (Math.PI / 180);
  const lon1Rad = lon1 * (Math.PI / 180);
  const lat2Rad = lat2 * (Math.PI / 180);
  const lon2Rad = lon2 * (Math.PI / 180);

  // Haversine formula
  const dLat = lat2Rad - lat1Rad;
  const dLon = lon2Rad - lon1Rad;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1Rad) *
      Math.cos(lat2Rad) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  // Earth's radius in kilometers
  const R = 6371;
  const distanceKm = R * c;

  return inMeters
    ? Math.round(distanceKm * 1000)
    : parseFloat(distanceKm.toFixed(2));
}

// Validate coordinates
function validateCoordinates(lat, lng) {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lng);

  return (
    !isNaN(latitude) &&
    !isNaN(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

// Get coordinates from request or use defaults
function getCoordinates(req, useDefaults = true) {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);

  if (validateCoordinates(lat, lng)) {
    return {
      lat,
      lng,
      // Return coordinates in both formats for backward compatibility
      coordinates: [lng, lat], // [longitude, latitude] as per GeoJSON spec
    };
  }

  if (useDefaults) {
    return {
      ...DEFAULT_LOCATION,
      coordinates: [DEFAULT_LOCATION.lng, DEFAULT_LOCATION.lat], // [longitude, latitude]
    };
  }

  return null;
}

// Build base query for active and approved entities
function buildBaseQuery(userLongitude, userLatitude, maxDistance) {
  return {
    location: {
      $near: {
        $geometry: {
          type: "Point",
          coordinates: [parseFloat(userLongitude), parseFloat(userLatitude)],
        },
        $maxDistance: maxDistance * 1000, // meters
      },
    },
    activity_status: "Deactive",
    audit_status: "Pending",
  };
}

// Build count query using $geoWithin instead of $near
function buildCountQuery(userLongitude, userLatitude, maxDistance) {
  return {
    location: {
      $geoWithin: {
        $centerSphere: [
          [parseFloat(userLongitude), parseFloat(userLatitude)],
          maxDistance / 6371, // Convert km to radians
        ],
      },
    },
    activity_status: "Deactive",
    audit_status: "Pending",
  };
}

/**
 * Add distance to entities and sort them by distance from user's location
 * @param {Array} entities - Array of entity objects
 * @param {number} userLatitude - User's latitude in decimal degrees
 * @param {number} userLongitude - User's longitude in decimal degrees
 * @returns {Array} Sorted array of entities with distance information
 */
function addDistanceAndSort(entities, userLatitude, userLongitude) {
  // First, add distance to each entity
  const entitiesWithDistance = entities.map((entity) => {
    if (!entity.location?.coordinates) {
      entity.distance = null;
      return entity;
    }

    let lat, lng;

    // Handle both array [lng, lat] and object {lat, lng} formats
    if (
      Array.isArray(entity.location.coordinates) &&
      entity.location.coordinates.length === 2
    ) {
      // GeoJSON format: [longitude, latitude]
      [lng, lat] = entity.location.coordinates;
    } else if (
      entity.location.coordinates.lat !== undefined &&
      entity.location.coordinates.lng !== undefined
    ) {
      // Object format: {lat, lng}
      ({ lat, lng } = entity.location.coordinates);
    } else {
      entity.distance = null;
      return entity;
    }

    try {
      // Calculate distance in meters (more precise for sorting)
      const distanceInMeters = calculateDistance(
        parseFloat(lat),
        parseFloat(lng),
        parseFloat(userLatitude),
        parseFloat(userLongitude),
        true, // return in meters
      );
      // Store distance in meters for sorting, we'll format it later
      entity.distance = distanceInMeters;
    } catch (error) {
      console.error("Error calculating distance:", error);
      entity.distance = null;
    }
    return entity;
  });

  // Sort by distance (closest first)
  entitiesWithDistance.sort((a, b) => {
    if (a.distance === null) return 1;
    if (b.distance === null) return -1;
    return a.distance - b.distance;
  });

  // Format the distance with appropriate unit (meters or kilometers)
  return entitiesWithDistance.map((entity) => {
    const entityObj = entity.toObject ? entity.toObject() : { ...entity };

    if (entity.distance === null) {
      entityObj.distance = "N/A";
    } else if (entity.distance < 1000) {
      // Less than 1km, show in meters
      entityObj.distance = `${Math.round(entity.distance)} m`;
    } else {
      // 1km or more, show in kilometers with 1 decimal place
      const km = (entity.distance / 1000).toFixed(1);
      entityObj.distance = `${km.replace(/\.0$/, "")} km`;
    }

    return entityObj;
  });
}

// Common entity query with population
function queryEntities(searchQuery, options = {}) {
  const { skip = 0, limit } = options;

  let query = Entity.find(searchQuery)
    .select(ENTITY_FIELDS)
    .populate("spacetypes.spacetype")
    .populate("amenities.amenity")
    .populate({
      path: 'tables',
      select: 'table_no occupancy available_seats isAvailable entity',
      match: { isAvailable: true } // Only include available tables
    })
    .populate({
      path: 'address',
      select: 'formattedAddress location street city state country postalCode'
    });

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
    const searchQuery = buildBaseQuery(
      userLongitude,
      userLatitude,
      currentDistance,
    );
    entities = await queryEntities(searchQuery, { limit: 20 });
    currentDistance += 5;
  }

  // If still no entities found, return default active & approved entities
  if (entities.length === 0) {
    entities = await queryEntities(
      { activity_status: "Deactive", audit_status: "Pending" },
      { limit: 10 },
    );
  }

  // Add distance and sort
  const sortedEntities = addDistanceAndSort(
    entities,
    userLatitude,
    userLongitude,
  );

  success(
    res,
    200,
    entities.length === 0
      ? "No nearby entities found, showing defaults."
      : `${entities.length} entities found within ${currentDistance - 5} km`,
    {
      data: sortedEntities,
      searchRadius: maxDistance,
      count: entities.length,
    },
  );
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
    return error(res, 400, "Valid latitude and longitude are required");
  }

  const { lat: userLatitude, lng: userLongitude } = coordinates;
  const searchDistance = parseInt(maxDistance);
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const skip = (pageNum - 1) * limitNum;

  // Build search queries
  const findQuery = buildBaseQuery(userLongitude, userLatitude, searchDistance);
  const countQuery = buildCountQuery(
    userLongitude,
    userLatitude,
    searchDistance,
  );

  // Add text search if query provided
  if (query && query.trim() !== "") {
    findQuery.$text = { $search: query };
    countQuery.$text = { $search: query };
  }

  // Fetch entities and total count
  const [entities, total] = await Promise.all([
    queryEntities(findQuery, { skip, limit: limitNum }),
    Entity.countDocuments(countQuery),
  ]);

  // Add distance and sort
  const sortedEntities = addDistanceAndSort(
    entities,
    userLatitude,
    userLongitude,
  );

  success(res, 200, "Search results fetched successfully", {
    data: sortedEntities,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum),
    },
    searchRadius: searchDistance,
    count: entities.length,
  });
});
