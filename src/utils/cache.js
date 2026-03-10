const NodeCache = require('node-cache');

// Create cache instances with 1 hour TTL (3600 seconds)
const entityCache = new NodeCache({ stdTTL: 3600 });
const promoCache = new NodeCache({ stdTTL: 3600 });
// Dashboard cache with 6 hour TTL (~4 refreshes per day)
const dashboardCache = new NodeCache({ stdTTL: 21600 });

module.exports = {
  entityCache,
  promoCache,
  dashboardCache,
};
