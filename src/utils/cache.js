const NodeCache = require('node-cache');
const { isMainThread, parentPort } = require('worker_threads');
const logger = require('./logger');

// Create cache instances with 1 hour TTL (3600 seconds)
const entityCache = new NodeCache({ stdTTL: 3600 });
const promoCache = new NodeCache({ stdTTL: 3600 });
// Dashboard cache with 15 minute TTL (900 seconds)
const dashboardCache = new NodeCache({ stdTTL: 900 });
// Event cache with 60 second TTL for public listings
const eventCache = new NodeCache({ stdTTL: 60 });

const inFlightPromises = new Map();

/**
 * Gets from cache, or executes the fetcher function and caches the result.
 * Prevents Cache Stampede by sharing the same promise for concurrent requests.
 * Can be disabled globally via ENABLE_API_CACHE=false.
 */
const getOrSetCache = async (cacheInstance, key, ttl, fetcher) => {
  if (process.env.ENABLE_API_CACHE === 'false') {
    return await fetcher();
  }

  const cachedValue = cacheInstance.get(key);
  if (cachedValue) {
    logger.info(`[CACHE] Serving from cache for key: ${key}`);
    return cachedValue;
  }

  if (inFlightPromises.has(key)) {
    logger.info(`[CACHE] Waiting for in-flight promise for key: ${key}`);
    return await inFlightPromises.get(key);
  }

  const promise = (async () => {
    try {
      const data = await fetcher();
      cacheInstance.set(key, data, ttl);
      return data;
    } finally {
      inFlightPromises.delete(key);
    }
  })();

  inFlightPromises.set(key, promise);
  return await promise;
};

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

  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'entity', id: entityId } });
  }
};

/**
 * Helper to invalidate dashboard cache
 * @param {string} entityId - Optional, if provided invalidates specific entity dashboard
 */
const invalidateDashboardCache = (entityId = null) => {
  if (entityId) {
    dashboardCache.del(`entity_dashboard_${entityId}`);
  } else {
    dashboardCache.del('admin_dashboard');
  }
  logger.info(`[CACHE] Invalidated dashboard cache ${entityId ? `for entity: ${entityId}` : '(Admin)'}`);

  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'dashboard', id: entityId } });
  }
};

/**
 * Helper to invalidate event cache
 */
const invalidateEventCache = () => {
  eventCache.flushAll();
  logger.info('[CACHE] Invalidated all event listings cache');

  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'event' } });
  }
};

module.exports = {
  entityCache,
  promoCache,
  dashboardCache,
  eventCache,
  invalidateEntityCache,
  invalidateDashboardCache,
  invalidateEventCache,
  getOrSetCache,
};
