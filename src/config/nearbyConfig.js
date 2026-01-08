/**
 * Nearby Filter Configuration
 * Easily configurable distance values for nearby workspace filtering
 */
module.exports = {
  // Default search radius in kilometers when nearby filter is enabled
  DEFAULT_NEARBY_RADIUS_KM: 5,

  // Maximum allowed search radius in kilometers
  MAX_NEARBY_RADIUS_KM: 50,

  // Minimum allowed search radius in kilometers
  MIN_NEARBY_RADIUS_KM: 1,

  // Default location (Jaipur) used when user location is not available
  DEFAULT_LOCATION: {
    lat: 26.9124,
    lng: 75.7873,
  },

  // Predefined distance options for UI dropdown (if needed in future)
  DISTANCE_OPTIONS: [
    { label: '1 km', value: 1 },
    { label: '2 km', value: 2 },
    { label: '5 km', value: 5 },
    { label: '10 km', value: 10 },
    { label: '25 km', value: 25 },
    { label: '50 km', value: 50 },
  ],
};
