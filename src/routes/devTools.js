const express = require('express');
const router = express.Router();
const devToolsController = require('../controllers/devToolsController');
const { getCacheStats } = require('../utils/cache');

// Extra safety gate at route level
if (process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_TOOLS !== 'false') {
  router.post('/check-tester-status', devToolsController.checkTesterStatus);
  router.post('/add-to-whitelist', devToolsController.addToWhitelist);

  // Cache monitoring — returns hit/miss stats for all cache instances
  router.get('/cache-stats', (req, res) => {
    res.json({ success: true, data: getCacheStats() });
  });
}

module.exports = router;
