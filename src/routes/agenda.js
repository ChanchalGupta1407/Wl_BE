const express = require('express');
const router = express.Router();
const { authorize } = require('../middlewares/auth');
const {
  getAgendaJobs,
  triggerJob,
  cancelJob,
  toggleJob,
  getJobStats,
  getSettings,
  updateSettings,
} = require('../controllers/agendaController');

// All routes require admin role
router.use(authorize(['admin']));

/*
 * @swagger
 * tags:
 *   name: Agenda Management
 *   description: API for managing background jobs
 */

router.get('/jobs', getAgendaJobs);
router.get('/stats', getJobStats);
router.post('/trigger', triggerJob);
router.post('/cancel', cancelJob);
router.post('/toggle', toggleJob);
router.get('/settings', getSettings);
router.put('/settings', updateSettings);

module.exports = router;
