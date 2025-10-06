const getEntityTimeStatus = (opening_time, closing_time) => {
    if (!opening_time || !closing_time) return "Closed";
  
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
  
    // If stored as Date objects, extract time parts
    const openDate = new Date(opening_time);
    const closeDate = new Date(closing_time);
  
    const openMinutes = openDate.getHours() * 60 + openDate.getMinutes();
    const closeMinutes = closeDate.getHours() * 60 + closeDate.getMinutes();
  
    return currentMinutes >= openMinutes && currentMinutes <= closeMinutes
      ? "Open"
      : "Closed";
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

function buildBaseQuery(userLongitude, userLatitude, maxDistance, useNear = true) {
  const locationQuery = {};

  // Apply either $near or $geoWithin dynamically
  if (useNear) {
    locationQuery.$near = {
      $geometry: {
        type: "Point",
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

  // Build and return the base query
  return {
    location: locationQuery,
    activity_status: "Deactive",
    audit_status: "Pending",
  };
}



export {getEntityTimeStatus, calculateDistance, buildBaseQuery};