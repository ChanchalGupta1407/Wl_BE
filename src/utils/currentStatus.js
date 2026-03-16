/**
 * Determine if an entity is currently open based on its operating hours
 * @param {string} opening_time - Global opening time in HH:MM format
 * @param {string} closing_time - Global closing time in HH:MM format
 * @param {Map|Object} weeklyAvailability - Optional day-specific availability
 * @returns {string} 'Open' or 'Closed'
 */
const getEntityTimeStatus = (opening_time, closing_time, weeklyAvailability = null) => {
  if (!opening_time || !closing_time) return 'Closed';

  const now = new Date();
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const currentDay = days[now.getDay()];

  // Default to global open/close times
  let open = opening_time;
  let close = closing_time;
  let dayStatus = 'Open';

  // If weeklyAvailability exists, use day-specific hours
  if (weeklyAvailability) {
    let dayInfo = null;
    
    // Handle both Map and plain object formats
    if (typeof weeklyAvailability.get === 'function') {
      dayInfo = weeklyAvailability.get(currentDay);
    } else if (typeof weeklyAvailability === 'object') {
      dayInfo = weeklyAvailability[currentDay];
    }
    
    if (dayInfo) {
      open = dayInfo.open || opening_time;
      close = dayInfo.close || closing_time;
      dayStatus = dayInfo.status || 'Open';
    }
  }

  // If day is marked as Closed, return Closed immediately
  if (dayStatus === 'Closed') return 'Closed';

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // Parse HH:MM string format (e.g., "09:00", "18:00")
  if (typeof open !== 'string' || typeof close !== 'string') {
    return 'Closed';
  }

  const openParts = open.split(':');
  const closeParts = close.split(':');

  if (openParts.length !== 2 || closeParts.length !== 2) {
    return 'Closed';
  }
  
  const openMinutes = parseInt(openParts[0], 10) * 60 + parseInt(openParts[1] || '0', 10);
  const closeMinutes = parseInt(closeParts[0], 10) * 60 + parseInt(closeParts[1] || '0', 10);

  if (closeMinutes < openMinutes) {
    // Overnight: e.g. 18:00 (1080) to 02:00 (120)
    return currentMinutes >= openMinutes || currentMinutes <= closeMinutes ? 'Open' : 'Closed';
  }

  return currentMinutes >= openMinutes && currentMinutes <= closeMinutes ? 'Open' : 'Closed';
};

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
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  // Earth's radius in kilometers
  const R = 6371;
  const distanceKm = R * c;

  return inMeters ? Math.round(distanceKm * 1000) : parseFloat(distanceKm.toFixed(2));
}

function buildBaseQuery(userLongitude, userLatitude, maxDistance, useNear = true) {
  const locationQuery = {};

  // Apply either $near or $geoWithin dynamically
  if (useNear) {
    locationQuery.$near = {
      $geometry: {
        type: 'Point',
        coordinates: [parseFloat(userLongitude), parseFloat(userLatitude)],
      },
      $maxDistance: maxDistance * 1000, // convert km → meters
    };
  } else {
    locationQuery.$geoWithin = {
      $centerSphere: [
        [parseFloat(userLongitude), parseFloat(userLatitude)],
        maxDistance / 6371, // km → radians
      ],
    };
  }

  // Return only the location query - status filters should be applied separately
  // This allows the caller to control which entities to include
  return { location: locationQuery };
}

module.exports = { getEntityTimeStatus, calculateDistance, buildBaseQuery };
