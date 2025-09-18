const mongoose = require("mongoose");       
const Entity = require("../models/entity");   
const Amenity = require("../models/Amenities"); 
const Space = require("../models/space-types");
exports.filterEntities = async function (req, res) {
  try {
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
      filter.amenities = {
        $elemMatch: {
          amenity_id: { $in: amenities.map(id => new mongoose.Types.ObjectId(id)) },
          status: 'Pending'
        }
      };
    }
    if (spacetypes?.length) {
      filter.spacetypes = {
        $elemMatch: {
          space_id: { $in: spacetypes.map(id => new mongoose.Types.ObjectId(id)) },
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
          path: "amenities.amenity_id",
          select: "_id title description logo"
        })
        .populate({
          path: "spacetypes.space_id", 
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
          _id: a.amenity_id?._id,
          title: a.amenity_id?.title,
          description: a.amenity_id?.description,
          logo: a.amenity_id?.logo,
          status: a.status
        })),
      spacetypes: entity.spacetypes
        .filter(s => s.status === 'Pending') 
        .map(s => ({
          _id: s.space_id?._id,
          title: s.space_id?.title,
          description: s.space_id?.description,
          logo: s.space_id?.logo,
          status: s.status
        })),
      createdAt: entity.createdAt
    }));

    res.status(200).json({
      success: true,
      message: "Entities filtered successfully",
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
  } catch (error) {
    console.error("Filter entities error:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message
    });
  }
};
//helper function to covert time into minute
function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

//all we will use in future
// Advanced search method(in-future with location-based search)
exports.searchEntities = async function (req, res) {
  try {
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
      const amenityIds = amenities.split(',').map(id => new mongoose.Types.ObjectId(id.trim()));
      filter.amenities = {
        $elemMatch: {
          amenity_id: { $in: amenityIds },
          status: 'Approved'
        }
      };
    }

    if (spacetypes) {
      const spacetypeIds = spacetypes.split(',').map(id => new mongoose.Types.ObjectId(id.trim()));
      filter.spacetypes = {
        $elemMatch: {
          space_id: { $in: spacetypeIds },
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
      .populate("amenities.amenity_id", "_id title description logo")
      .populate("spacetypes.space_id", "_id title description logo")
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      message: "Search results",
      data: entities,
      total: entities.length
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Search error",
      error: error.message
    });
  }
};

// Get entities by specific space type
exports.getEntitiesBySpaceType = async function (req, res) {
  try {
    const { spacetypeId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const filter = {
      activity_status: 'Active',
      audit_status: 'Approved',
      spacetypes: {
        $elemMatch: {
          space_id: new mongoose.Types.ObjectId(spacetypeId),
          status: 'Approved'
        }
      }
    };

    const skip = (page - 1) * limit;
    const [total, entities] = await Promise.all([
      Entity.countDocuments(filter),
      Entity.find(filter)
        .populate("amenities.amenity_id", "_id title description logo")
        .populate("spacetypes.space_id", "_id title description logo")
        .skip(skip)
        .limit(limit)
    ]);

    res.status(200).json({
      success: true,
      message: `Entities with space type found`,
      data: entities,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalItems: total
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching entities by space type",
      error: error.message
    });
  }
};

// Get entities by specific amenity
exports.getEntitiesByAmenity = async function (req, res) {
  try {
    const { amenityId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const filter = {
      activity_status: 'Active',
      audit_status: 'Approved',
      amenities: {
        $elemMatch: {
          amenity_id: new mongoose.Types.ObjectId(amenityId),
          status: 'Approved'
        }
      }
    };

    const skip = (page - 1) * limit;
    const [total, entities] = await Promise.all([
      Entity.countDocuments(filter),
      Entity.find(filter)
        .populate("amenities.amenity_id", "_id title description logo")
        .populate("spacetypes.space_id", "_id title description logo")
        .skip(skip)
        .limit(limit)
    ]);

    res.status(200).json({
      success: true,
      message: `Entities with amenity found`,
      data: entities,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
        totalItems: total
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching entities by amenity",
      error: error.message
    });
  }
};

// Get all space types for filter options
exports.getAllSpaceTypes = async function (req, res) {
  try {
    const spacetypes = await Space.find({}, '_id title description logo');
    res.status(200).json({
      success: true,
      message: "Space types fetched successfully",
      data: spacetypes
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching space types",
      error: error.message
    });
  }
};

// Get all amenities for filter options
exports.getAllAmenities = async function (req, res) {
  try {
    const amenities = await Amenity.find({}, '_id title description logo');
    res.status(200).json({
      success: true,
      message: "Amenities fetched successfully", 
      data: amenities
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching amenities",
      error: error.message
    });
  }
};