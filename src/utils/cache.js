const NodeCache = require('node-cache');
const { isMainThread, parentPort } = require('worker_threads');
const logger = require('./logger');

// Create cache instances with TTL and maxKeys to prevent unbounded memory growth.
// maxKeys caps prevent OOM on constrained containers (dev: 512MB, prod: 1536MB).
const entityCache = new NodeCache({ stdTTL: 3600, maxKeys: 2000 });
const promoCache = new NodeCache({ stdTTL: 3600, maxKeys: 200 });
// Dashboard cache with 15 minute TTL (900 seconds)
const dashboardCache = new NodeCache({ stdTTL: 900, maxKeys: 50 });
// Event cache with 60 second TTL for public listings
const eventCache = new NodeCache({ stdTTL: 60, maxKeys: 100 });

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
  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'event' } });
    return;
  }

  eventCache.flushAll();
  logger.info('[CACHE] Invalidated all event listings cache');
};

/**
 * Helper to invalidate promo cache
 * @param {string} code
 * @param {string} entityId
 */
const invalidatePromoCache = (code, entityId = null) => {
  if (!code) return;
  const upperCode = String(code).toUpperCase().trim();

  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'promo', id: upperCode, entityId } });
    return;
  }

  promoCache.del(`promo_global_${upperCode}`);
  if (entityId) {
    promoCache.del(`promo_entity_${entityId}_${upperCode}`);
  }
  logger.info(`[CACHE] Invalidated promo cache for code: ${upperCode}`);
};

/**
 * Returns hit/miss stats for all cache instances.
 * Useful for monitoring cache efficiency in dev-tools.
 */
const getCacheStats = () => ({
  entity: { ...entityCache.getStats(), keys: entityCache.keys().length },
  event: { ...eventCache.getStats(), keys: eventCache.keys().length },
  dashboard: { ...dashboardCache.getStats(), keys: dashboardCache.keys().length },
  promo: { ...promoCache.getStats(), keys: promoCache.keys().length },
});

/**
 * Helper to manually invalidate all system caches
 */
const flushAllCaches = () => {
  entityCache.flushAll();
  dashboardCache.flushAll();
  eventCache.flushAll();
  promoCache.flushAll();
  logger.info('[CACHE] Manually flushed all system caches');
  
  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType: 'all' } });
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
  invalidatePromoCache,
  getOrSetCache,
  getCacheStats,
  flushAllCaches,
};
