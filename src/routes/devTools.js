const express = require('express');
const router = express.Router();
const devToolsController = require('../controllers/devToolsController');

// Extra safety gate at route level
if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_TOOLS !== 'false') {
  router.post('/check-tester-status', devToolsController.checkTesterStatus);
  router.post('/add-to-whitelist', devToolsController.addToWhitelist);
}

module.exports = router;
