const Entity = require('../models/entity');
const Table = require('../models/tables');
const Booking = require('../models/booking');
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const {
  getEntityTimeStatus,
  calculateDistance,
  buildBaseQuery,
} = require('../utils/currentStatus');
const logger = require('../utils/logger');

// Default fallback location
const DEFAULT_LOCATION = {
  lat: 26.9124,
  lng: 75.7873,
};

// Common field selection for entities
const ENTITY_FIELDS =
  'name email contact_no address location images status activity_status audit_status opening_time closing_time weeklyAvailability keyHighlights mockReview verification';

/**
 * Calculate the distance between two points on Earth using the Haversine formula
 * @param {number} lat1 - Latitude of point 1 in decimal degrees
 * @param {number} lon1 - Longitude of point 1 in decimal degrees
 * @param {number} lat2 - Latitude of point 2 in decimal degrees
 * @param {number} lon2 - Longitude of point 2 in decimal degrees
 * @param {boolean} inMeters - If true, return distance in meters; otherwise in kilometers
 * @returns {number} Distance between the two points in kilometers or meters
 */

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

/**
 * Add distance to entities and sort them by distance from user's location
 * @param {Array} entities - Array of entity objects
 * @param {number} userLatitude - User's latitude in decimal degrees
 * @param {number} userLongitude - User's longitude in decimal degrees
 * @returns {Array} Sorted array of entities with distance information
 */
async function addDistanceAndSort(entities, userLatitude, userLongitude) {
  // First, add distance to each entity
  const entitiesWithDistance = entities.map((entity) => {
    if (!entity.location?.coordinates) {
      entity.distance = null;
      return entity;
    }
    entity.mockReview = entity.mockReview || {
      rating: 0,
      totalReviews: 0,
      reviews: [],
    };
    let lat, lng;

    // Handle both array [lng, lat] and object {lat, lng} formats
    if (Array.isArray(entity.location.coordinates) && entity.location.coordinates.length === 2) {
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
      logger.error('Error calculating distance: %O', error);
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

  const currentDateTime = new Date();

  // Format the distance with appropriate unit (meters or kilometers)
  const populatedEntities = await Promise.all(
    entitiesWithDistance.map(async (entity) => {
      const entityObj = entity.toObject ? entity.toObject() : { ...entity };

      if (entity.distance === null) {
        entityObj.distance = 'N/A';
      } else if (entity.distance < 1000) {
        // Less than 1km, show in meters
        entityObj.distance = `${Math.round(entity.distance)} m`;
      } else {
        // 1km or more, show in kilometers with 1 decimal place
        const km = (entity.distance / 1000).toFixed(1);
        entityObj.distance = `${km.replace(/\.0$/, '')} km`;
      }
      entityObj.currentStatus = getEntityTimeStatus(
        entity.opening_time,
        entity.closing_time,
        entity.weeklyAvailability,
      );

      // Calculate actual totalSeats and totalAvailableSeats
      const allTablesForEntity = await Table.find({ entity: entityObj._id })
        .select('table_no occupancy isAvailable')
        .lean();

      let bookedTableIds = new Set();
      const entityBookings = await Booking.find({
        entity_id: entityObj._id,
        booking_status: { $in: ['CONFIRMED', 'ACTIVE'] },
        starts_at: { $lte: currentDateTime },
        ends_at: { $gte: currentDateTime },
      })
        .select('table_no')
        .lean();

      entityBookings.forEach((b) => {
        if (b.table_no && Array.isArray(b.table_no)) {
          b.table_no.forEach((id) => bookedTableIds.add(id.toString()));
        } else if (b.table_no) {
          bookedTableIds.add(b.table_no.toString());
        }
      });

      let totalAvailableSeats = 0;
      let totalSeats = 0;
      const tables = [];

      if (Array.isArray(allTablesForEntity)) {
        allTablesForEntity.forEach((table) => {
          const occupancy = table.occupancy || 0;
          totalSeats += occupancy; // sum of all seats

          // Check if table is available AND not currently booked
          if (table.isAvailable && !bookedTableIds.has(table._id.toString())) {
            totalAvailableSeats += occupancy;
          }

          tables.push({
            _id: table._id,
            table_no: table.table_no,
            occupancy,
            isAvailable: table.isAvailable,
            isBookedNow: bookedTableIds.has(table._id.toString()),
          });
        });
      }

      entityObj.tables = tables;
      entityObj.totalSeats = totalSeats;
      entityObj.totalAvailableSeats = totalAvailableSeats;

      return entityObj;
    }),
  );

  return populatedEntities;
}

// Common entity query with population
function queryEntities(searchQuery, options = {}) {
  const { skip = 0, limit } = options;
  let query = Entity.find(searchQuery)
    .select(ENTITY_FIELDS)
    .populate({
      path: 'amenities.amenity',
      select: '_id type value description icon isActive',
    })
    .populate({
      path: 'spacetypes.spacetype',
      select: '_id type value description icon isActive',
    })
    .populate({
      path: 'tables',
      select: 'table_no occupancy available_seats isAvailable entity',
      match: { isAvailable: { $ne: false } }, // Include tables even if isAvailable is undefined
    })
    .populate({
      path: 'address',
      select: 'formattedAddress street city state country postalCode',
    })
    .populate({
      path: 'location',
      select: 'type coordinates',
    })
    .lean();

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
      { limit: 10 },
    );
  }

  // Add distance and sort
  const sortedEntities = addDistanceAndSort(entities, userLatitude, userLongitude);

  success(
    res,
    200,
    entities.length === 0
      ? 'No nearby entities found, showing defaults.'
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
    return error(res, 400, 'Valid latitude and longitude are required');
  }

  const { lat: userLatitude, lng: userLongitude } = coordinates;
  const searchDistance = parseInt(maxDistance);
  const pageNum = parseInt(page);
  const limitNum = parseInt(limit);
  const skip = (pageNum - 1) * limitNum;

  // Build search queries
  const findQuery = buildBaseQuery(userLongitude, userLatitude, searchDistance, true);

  // If you want all results within a radius (not sorted)
  const countQuery = buildBaseQuery(userLongitude, userLatitude, searchDistance, false);

  // Optional: text search
  if (query && query.trim() !== '') {
    findQuery.$text = { $search: query };
  }

  // Fetch entities + total count
  const [entities, total] = await Promise.all([
    queryEntities(findQuery, { skip, limit: limitNum }),
    Entity.countDocuments(countQuery),
  ]);
  // Add distance and sort
  const sortedEntities = await addDistanceAndSort(entities, userLatitude, userLongitude);

  success(res, 200, 'Search results fetched successfully', {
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
