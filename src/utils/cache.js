const NodeCache = require('node-cache');
const { isMainThread, parentPort } = require('worker_threads');
const logger = require('./logger');

// Create cache instances with TTL and maxKeys to prevent unbounded memory growth.
// maxKeys caps prevent OOM on constrained containers (dev: 512MB, prod: 1536MB).
const caches = {
  entity: new NodeCache({ stdTTL: 3600, maxKeys: 2000, useClones: false }),
  promo: new NodeCache({ stdTTL: 3600, maxKeys: 200, useClones: false }),
  dashboard: new NodeCache({ stdTTL: 900, maxKeys: 50, useClones: false }),
  event: new NodeCache({ stdTTL: 60, maxKeys: 100, useClones: false }),
  masterData: new NodeCache({ stdTTL: 86400, maxKeys: 100, useClones: false }),
};

// Expose individual cache instances for backward compatibility
const {
  entity: entityCache,
  promo: promoCache,
  dashboard: dashboardCache,
  event: eventCache,
  masterData: masterDataCache,
} = caches;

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
 * Helper to notify worker threads about cache invalidations
 */
const notifyWorker = (cacheType, payloadExtras = {}) => {
  if (!isMainThread && parentPort) {
    parentPort.postMessage({ type: 'INVALIDATE_CACHE', payload: { cacheType, ...payloadExtras } });
  }
};

/**
 * Helper to invalidate entity-related cache
 * @param {string} entityId
 */
const invalidateEntityCache = (entityId) => {
  if (entityId) {
    // Clear current and legacy entity detail cache keys
    caches.entity.del(`entity_v3_${entityId}`);
    caches.entity.del(`entity_v2_${entityId}`);
    logger.info(`[CACHE] Invalidated cache for entity: ${entityId}`);
  }
  // Flush all entity list and address cache keys so search and workspace pages reflect updates immediately
  caches.entity.flushAll();
  notifyWorker('entity', { id: entityId });
};

/**
 * Helper to invalidate dashboard cache
 * @param {string} entityId - Optional, if provided invalidates specific entity dashboard
 */
const invalidateDashboardCache = (entityId = null) => {
  if (entityId) {
    caches.dashboard.del(`entity_dashboard_${entityId}`);
  } else {
    caches.dashboard.del('admin_dashboard');
  }
  logger.info(
    `[CACHE] Invalidated dashboard cache ${entityId ? `for entity: ${entityId}` : '(Admin)'}`,
  );
  notifyWorker('dashboard', { id: entityId });
};

/**
 * Helper to invalidate event cache
 */
const invalidateEventCache = () => {
  caches.event.flushAll();
  logger.info('[CACHE] Invalidated all event listings cache');
  notifyWorker('event');
};

/**
 * Helper to invalidate promo cache
 * @param {string} code
 * @param {string} entityId
 */
const invalidatePromoCache = (code, entityId = null) => {
  if (!code) return;
  const upperCode = String(code).toUpperCase().trim();

  // Find all keys in the promo cache that end with the code, effectively clearing global, entity, and booking caches
  const keys = caches.promo.keys();
  const keysToDelete = keys.filter(k => k.endsWith(`_${upperCode}`));
  keysToDelete.forEach(k => caches.promo.del(k));

  logger.info(`[CACHE] Invalidated promo cache for code: ${upperCode} (deleted ${keysToDelete.length} keys)`);
  notifyWorker('promo', { id: upperCode, entityId });
};

/**
 * Helper to invalidate masterData cache
 * @param {string} type - Optional, if provided invalidates specific master data type
 */
const invalidateMasterDataCache = (type = null) => {
  if (type) {
    caches.masterData.del(`masterdata_${type}`);
  } else {
    caches.masterData.flushAll();
  }
  logger.info(`[CACHE] Invalidated masterData cache ${type ? `for type: ${type}` : '(All)'}`);
  notifyWorker('masterData', { id: type });
};

/**
 * Returns hit/miss stats for all cache instances.
 * Useful for monitoring cache efficiency in dev-tools.
 */
const getCacheStats = () => {
  const stats = {};
  for (const [name, cache] of Object.entries(caches)) {
    stats[name] = { ...cache.getStats(), keys: cache.keys().length };
  }
  return stats;
};

/**
 * Helper to manually invalidate all system caches
 */
const flushAllCaches = () => {
  Object.values(caches).forEach((cache) => cache.flushAll());
  logger.info('[CACHE] Manually flushed all system caches');
  notifyWorker('all');
};

module.exports = {
  entityCache,
  promoCache,
  dashboardCache,
  eventCache,
  masterDataCache,
  invalidateEntityCache,
  invalidateDashboardCache,
  invalidateEventCache,
  invalidatePromoCache,
  invalidateMasterDataCache,
  getOrSetCache,
  getCacheStats,
  flushAllCaches,
};
