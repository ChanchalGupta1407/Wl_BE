/**
 * Determine if an entity is currently open based on its operating hours
 * @param {Object} entity - The entity object containing weeklyAvailability and specialHours
 * @returns {string} 'Open' or 'Closed'
 */
const getEntityTimeStatus = (entity) => {
  if (!entity) return 'Closed';

  const now = new Date();
  // Convert to IST (UTC+5:30)
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istTime = new Date(now.getTime() + istOffset);

  const currentMinutes = istTime.getUTCHours() * 60 + istTime.getUTCMinutes();

  const yyyy = istTime.getUTCFullYear();
  const mm = String(istTime.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(istTime.getUTCDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  // 1. Check special hours
  if (entity.specialHours && entity.specialHours.length > 0) {
    const specialDay = entity.specialHours.find((sh) => sh.date === todayStr);
    if (specialDay) {
      if (specialDay.status === 'Closed') return 'Closed';
      if (!specialDay.shifts || specialDay.shifts.length === 0) return 'Closed';
      const isOpen = specialDay.shifts.some((shift) => {
        const [openH, openM] = (shift.open || '00:00').split(':').map(Number);
        const [closeH, closeM] = (shift.close || '23:59').split(':').map(Number);
        const openMin = openH * 60 + openM;
        const closeMin = closeH * 60 + closeM;
        if (closeMin < openMin) {
          return currentMinutes >= openMin || currentMinutes <= closeMin;
        }
        return currentMinutes >= openMin && currentMinutes <= closeMin;
      });
      return isOpen ? 'Open' : 'Closed';
    }
  }

  // 2. Check weekly availability
  if (!entity.weeklyAvailability) return 'Closed';

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const currentDay = days[istTime.getUTCDay()];

  let dayInfo = null;
  if (typeof entity.weeklyAvailability.get === 'function') {
    dayInfo = entity.weeklyAvailability.get(currentDay);
  } else if (typeof entity.weeklyAvailability === 'object') {
    dayInfo = entity.weeklyAvailability[currentDay];
  }

  if (!dayInfo || dayInfo.status === 'Closed') return 'Closed';

  const schedule = dayInfo.toObject ? dayInfo.toObject() : dayInfo;
  const shifts =
    schedule.shifts && schedule.shifts.length > 0
      ? schedule.shifts
      : schedule.open && schedule.close
        ? [{ open: schedule.open, close: schedule.close }]
        : [];

  if (shifts.length === 0) return 'Closed';

  const isOpen = shifts.some((shift) => {
    const [openH, openM] = (shift.open || '00:00').split(':').map(Number);
    const [closeH, closeM] = (shift.close || '23:59').split(':').map(Number);
    const openMin = openH * 60 + openM;
    const closeMin = closeH * 60 + closeM;
    if (closeMin < openMin) {
      return currentMinutes >= openMin || currentMinutes <= closeMin;
    }
    return currentMinutes >= openMin && currentMinutes <= closeMin;
  });

  return isOpen ? 'Open' : 'Closed';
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
