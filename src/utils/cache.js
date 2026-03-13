const NodeCache = require('node-cache');
const logger = require('./logger');

// Create cache instances with 1 hour TTL (3600 seconds)
const entityCache = new NodeCache({ stdTTL: 3600 });
const promoCache = new NodeCache({ stdTTL: 3600 });
// Dashboard cache with 6 hour TTL (~4 refreshes per day)
const dashboardCache = new NodeCache({ stdTTL: 21600 });

/**
 * Helper to invalidate entity-related cache
 * @param {string} entityId 
 */
const invalidateEntityCache = (entityId) => {
  if (entityId) {
    const cacheKey = `entity_v2_${entityId}`;
    entityCache.del(cacheKey);
    logger.info(`[CACHE] Invalidated cache for entity: ${entityId}`);
  }
};

module.exports = {
  entityCache,
  promoCache,
  dashboardCache,
  invalidateEntityCache,
};
