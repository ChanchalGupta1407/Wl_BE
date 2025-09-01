const Entity = require('../models/entity');

const DEFAULT_LOCATION = {
  lat: 26.9124,
  lng: 75.7873
};

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

function getCoordinates(req) {
  let lat = parseFloat(req.query.lat);
  let lng = parseFloat(req.query.lng);

  if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    lat = DEFAULT_LOCATION.lat;
    lng = DEFAULT_LOCATION.lng;
  }

  return { lat, lng };
}

exports.getRecommendedEntity = async (req, res) => {
  try {
    const { maxDistance = 5 } = req.query;
    const { lat, lng } = getCoordinates(req);

    const userLatitude = lat;
    const userLongitude = lng;
    let currentDistance = parseInt(maxDistance);
    const maxAllowedDistance = 50;
    let entities = [];

    while (entities.length === 0 && currentDistance <= maxAllowedDistance) {
      entities = await Entity.find({
        location: {
          $near: {
            $geometry: { type: "Point", coordinates: [userLongitude, userLatitude] },
            $maxDistance: currentDistance * 1000
          }
        },
        activity_status: 'Active',
        audit_status: 'Approved'
      })
      .select('name address opening_time closing_time status images location')
      .populate('spacetypes.space_id', 'name')
      .populate('amenities.amenity_id', 'name')
      .limit(20);

      currentDistance += 5;
    }
    // If still no entities found, return some defaults
    if (entities.length === 0) {
      entities = await Entity.find({ activity_status: 'Active', audit_status: 'Approved' })
        .select('name address opening_time closing_time status images location')
        .limit(10);
    }

    // Add distance field
    entities = entities.map(entity => {
      const entityObj = entity.toObject();
      if (entityObj.location?.coordinates) {
        const [long, lat] = entityObj.location.coordinates;
        entityObj.distance = calculateDistance(userLatitude, userLongitude, lat, long).toFixed(1);
      }
      return entityObj;
    });

    entities.sort((a, b) => a.distance - b.distance);

    res.json({
      success: true,
      data: entities,
      searchRadius: entities.length ? currentDistance - 5 : null,
      message: entities.length === 0
        ? 'No nearby entities found, showing defaults.'
        : `${entities.length} entities found within ${currentDistance - 5} km`
    });

  } catch (error) {
    console.error('Error fetching recommended entities:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
};

exports.searchEntity = async (req, res) => {
  try {
    const { lat, lng, query, maxDistance = 10, page = 1, limit = 10 } = req.query;
    
    if (!lat || !lng) {
      return res.status(400).json({ 
        error: 'Latitude and longitude are required' 
      });
    }

    const userLongitude = parseFloat(lng);
    const userLatitude = parseFloat(lat);
    const searchDistance = parseInt(maxDistance);
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    if (isNaN(userLongitude) || isNaN(userLatitude) || 
        userLongitude < -180 || userLongitude > 180 || 
        userLatitude < -90 || userLatitude > 90) {
      return res.status(400).json({ 
        error: 'Invalid coordinates provided' 
      });
    }

    let searchQuery = {
      location: {
        $near: {
          $geometry: {
            type: "Point",
            coordinates: [userLongitude, userLatitude]
          },
          $maxDistance: searchDistance * 1000
        }
      },
      activity_status: 'Active',
      audit_status: 'Approved'
    };

    if (query && query.trim() !== '') {
      searchQuery.$text = { $search: query };
    }
    
    const entities = await Entity.find(searchQuery)
      .select('name address opening_time closing_time status images location spacetypes amenities')
      .populate('spacetypes.space_id', 'name')
      .populate('amenities.amenity_id', 'name')
      .skip(skip)
      .limit(limitNum);

    const total = await Entity.countDocuments(searchQuery);

    const entitiesWithDistance = entities.map(entity => {
      const entityObj = entity.toObject();
      if (entityObj.location && entityObj.location.coordinates) {
        const [long, lat] = entityObj.location.coordinates;
        entityObj.distance = calculateDistance(userLatitude, userLongitude, lat, long).toFixed(1);
      }
      return entityObj;
    });

    entitiesWithDistance.sort((a, b) => a.distance - b.distance);
    
    res.json({
      success: true,
      data: entitiesWithDistance,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      },
      searchRadius: searchDistance,
      count: entities.length
    });
    
  } catch (error) {
    console.error('Error searching spaces:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
};
