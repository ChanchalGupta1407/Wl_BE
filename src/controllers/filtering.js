const mongoose = require("mongoose");
const Entity = require("../models/entity");
const MasterData = require("../models/MasterData");
const asyncErrorHandler = require('../utils/asyncErrorHandler');
const { success, error } = require('../utils/responseHandler');
const { isValidObjectId } = require('../utils/validationHelpers');
/**
 * @description Filters entities based on various criteria such as amenities, space types, dates, times, status, and search queries.
 * It supports pagination and returns formatted entity data.
 * @route POST /api/filter/entities
 * @param {object} req - The request object containing filter criteria in the body.
 * @param {object} res - The response object.
 */
exports.filterEntities = asyncErrorHandler(async function (req, res) {
  const {
    amenities,
    spacetypes,
    page = 1,
    limit = 10,
    sortBy = "createdAt",
    sortOrder = "desc",
    search,
    status,
    activity_status,
    audit_status,
    opening_time,
    closing_time,
  } = req.body;

  const filter = {
    activity_status: 'Active',
    audit_status: 'Pending'
  };
  if (amenities?.length) {
    if (amenities.some(id => !isValidObjectId(id))) {
      return error(res, 400, 'Invalid Amenity ID provided.');
    }
    filter.amenities = {
      $elemMatch: {
        amenity: { $in: amenities.map(id => new mongoose.Types.ObjectId(id)) },
        status: 'Pending'
      }
    };
  }
  if (spacetypes?.length) {
    if (spacetypes.some(id => !isValidObjectId(id))) {
      return error(res, 400, 'Invalid SpaceType ID provided.');
    }
    filter.spacetypes = {
      $elemMatch: {
        spacetype: { $in: spacetypes.map(id => new mongoose.Types.ObjectId(id)) },
        status: 'Pending'
      }
    };
  }
  if (opening_time || closing_time) {
    const timeFilter = {};

    if (opening_time) {
      timeFilter.opening_time = { $lte: timeToMinutes(opening_time) };
    }
    if (closing_time) {
      timeFilter.closing_time = { $gte: timeToMinutes(closing_time) };
    }
    Object.assign(filter, timeFilter);
  }

  if (status) {
    filter.status = status;
  }

  // filter by activity status only for admin 
  if (activity_status) {
    filter.activity_status = activity_status;
  }

  // filter by audit status only for admin
  if (audit_status) {
    filter.audit_status = audit_status;
  }
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { address: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } }
    ];
  }
  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === "desc" ? -1 : 1 };
  const [total, entities] = await Promise.all([
    Entity.countDocuments(filter),
    Entity.find(filter)
      .select("-bookings -customers")
      .populate({
        path: "amenities.amenity",
        select: "_id title description logo"
      })
      .populate({
        path: "spacetypes.spacetype",
        select: "_id title description logo"
      })
      .populate("tables")
      .sort(sort)
      .skip(skip)
      .limit(limit)
  ]);
  const formattedEntities = entities.map(entity => ({
    entity_id: entity._id,
    name: entity.name,
    email: entity.email,
    contact_no: entity.contact_no,
    address: entity.address,
    images: entity.images,
    opening_time: entity.opening_time,
    closing_time: entity.closing_time,
    status: entity.status,
    activity_status: entity.activity_status,
    audit_status: entity.audit_status,
    amenities: entity.amenities
      .filter(a => a.status === 'Pending')
      .map(a => ({
        _id: a.amenity?._id,
        title: a.amenity?.title,
        description: a.amenity?.description,
        logo: a.amenity?.logo,
        status: a.status
      })),
    spacetypes: entity.spacetypes
      .filter(s => s.status === 'Pending')
      .map(s => ({
        _id: s.spacetype?._id,
        title: s.spacetype?.title,
        description: s.spacetype?.description,
        logo: s.spacetype?.logo,
        status: s.status
      })),
    createdAt: entity.createdAt
  }));

  success(res, 200, "Entities filtered successfully", {
    data: formattedEntities,
    pagination: {
      currentPage: parseInt(page),
      totalPages: Math.ceil(total / limit),
      totalItems: total,
      itemsPerPage: parseInt(limit),
      hasNextPage: page < Math.ceil(total / limit),
      hasPreviousPage: page > 1
    },
    filters_applied: {
      amenities: amenities?.length || 0,
      spacetypes: spacetypes?.length || 0,
      search: search || null,
      status: status || null
    }
  });
});//helper function to covert time into minute
function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

//all we will use in future
/**
 * @description Performs an advanced search for entities, including text search and location-based filtering within a specified radius.
 * @route GET /api/filter/search-entities
 * @param {object} req - The request object containing query parameters for search, location (lat, lng, radius), and pagination.
 * @param {object} res - The response object.
 */
exports.searchEntities = asyncErrorHandler(async function (req, res) {
  const {
    amenities,
    spacetypes,
    search,
    status,
    page = 1,
    limit = 10,
    lat,          // Latitude for location-based search
    lng,          // Longitude for location-based search
    radius = 10   // Radius in kilometers
  } = req.query;

  const filter = {
    activity_status: 'Active',
    audit_status: 'Approved'
  };
  if (amenities) {
    const amenityIds = amenities.split(',').map(id => {
      if (!isValidObjectId(id.trim())) {
        throw new Error('Invalid Amenity ID provided.');
      }
      return new mongoose.Types.ObjectId(id.trim());
    });
    filter.amenities = {
      $elemMatch: {
        amenity: { $in: amenityIds },
        status: 'Approved'
      }
    };
  }

  if (spacetypes) {
    const spacetypeIds = spacetypes.split(',').map(id => {
      if (!isValidObjectId(id.trim())) {
        throw new Error('Invalid SpaceType ID provided.');
      }
      return new mongoose.Types.ObjectId(id.trim());
    });
    filter.spacetypes = {
      $elemMatch: {
        spacetype: { $in: spacetypeIds },
        status: 'Approved'
      }
    };
  }

  if (status) {
    filter.status = status;
  }

  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { address: { $regex: search, $options: "i" } }
    ];
  }

  const skip = (page - 1) * limit;
  const entities = await Entity.find(filter)
    .populate("amenities.amenity", "_id title description logo")
    .populate("spacetypes.spacetype", "_id title description logo")
    .skip(skip)
    .limit(limit);

  success(res, 200, "Search results", {
    data: entities,
    total: entities.length
  });
});
/**
 * @description Retrieves entities that offer a specific space type, with pagination.
 * @route GET /api/filter/entities/spacetype/:spacetypeId
 * @param {object} req - The request object containing the space type ID in params and optional page/limit query parameters.
 * @param {object} res - The response object.
 */
exports.getEntitiesBySpaceType = asyncErrorHandler(async function (req, res) {
  const { spacetypeId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  if (!isValidObjectId(spacetypeId)) {
    return error(res, 400, 'Invalid SpaceType ID.');
  }

  const filter = {
    activity_status: 'Active',
    audit_status: 'Approved',
    spacetypes: {
      $elemMatch: {
        spacetype: new mongoose.Types.ObjectId(spacetypeId),
        status: 'Approved'
      }
    }
  };

  const skip = (page - 1) * limit;
  const [total, entities] = await Promise.all([
    Entity.countDocuments(filter),
    Entity.find(filter)
      .populate("amenities.amenity", "_id title description logo")
      .populate("spacetypes.spacetype", "_id title description logo")
      .skip(skip)
      .limit(limit)
  ]);

  success(res, 200, `Entities with space type found`, {
    data: entities,
    pagination: {
      currentPage: parseInt(page),
      totalPages: Math.ceil(total / limit),
      totalItems: total
    }
  });
});
/**
 * @description Retrieves entities that offer a specific amenity, with pagination.
 * @route GET /api/filter/entities/amenity/:amenityId
 * @param {object} req - The request object containing the amenity ID in params and optional page/limit query parameters.
 * @param {object} res - The response object.
 */
exports.getEntitiesByAmenity = asyncErrorHandler(async function (req, res) {
  const { amenityId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  if (!isValidObjectId(amenityId)) {
    return error(res, 400, 'Invalid Amenity ID.');
  }

  const filter = {
    activity_status: 'Active',
    audit_status: 'Approved',
    amenities: {
      $elemMatch: {
        amenity: new mongoose.Types.ObjectId(amenityId),
        status: 'Approved'
      }
    }
  };

  const skip = (page - 1) * limit;
  const [total, entities] = await Promise.all([
    Entity.countDocuments(filter),
    Entity.find(filter)
      .populate("amenities.amenity", "_id title description logo")
      .populate("spacetypes.spacetype", "_id title description logo")
      .skip(skip)
      .limit(limit)
  ]);

  success(res, 200, `Entities with amenity found`, {
    data: entities,
    pagination: {
      currentPage: parseInt(page),
      totalPages: Math.ceil(total / limit),
      totalItems: total
    }
  });
});
// Exports are already defined using exports.functionName