const mongoose = require('mongoose');
const { agenda } = require('../agenda/agendaManager');
const AgendaSettings = require('../models/agendaSettings');
const logger = require('../utils/logger');

const getAgendaJobs = async (req, res) => {
  try {
    const { page = 1, limit = 50, status, search } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const collection = mongoose.connection.db.collection('agendaJobs');

    const query = {};
    const now = new Date();

    if (status) {
      if (status === 'failed') query.failedAt = { $ne: null };
      else if (status === 'scheduled') query.nextRunAt = { $ne: null };
      else if (status === 'completed') {
        query.lastFinishedAt = { $ne: null };
        query.failedAt = null;
      } else if (status === 'running') query.lockedAt = { $ne: null };
    }

    if (search) {
      query.name = { $regex: search, $options: 'i' };
    }

    const jobs = await collection
      .find(query)
      .sort({ nextRunAt: -1, lastFinishedAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .toArray();

    const total = await collection.countDocuments(query);

    res.status(200).json({
      success: true,
      data: jobs,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logger.error('Error fetching agenda jobs:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch jobs' });
  }
};

const triggerJob = async (req, res) => {
  const { jobName, data } = req.body;
  if (!jobName) return res.status(400).json({ success: false, message: 'jobName is required' });

  try {
    if (agenda) {
      await agenda.now(jobName, data || {});
      res
        .status(200)
        .json({ success: true, message: `Job ${jobName} queued for immediate execution.` });
    } else {
      res.status(503).json({ success: false, message: 'Agenda instance not available' });
    }
  } catch (error) {
    logger.error(`Error triggering job ${jobName}:`, error);
    res.status(500).json({ success: false, message: 'Failed to trigger job' });
  }
};

const cancelJob = async (req, res) => {
  const { jobId } = req.body;
  if (!jobId) return res.status(400).json({ success: false, message: 'jobId is required' });

  try {
    if (agenda) {
      const numRemoved = await agenda.cancel({ _id: new mongoose.Types.ObjectId(jobId) });
      res
        .status(200)
        .json({ success: true, message: `Successfully cancelled ${numRemoved} job(s).` });
    } else {
      res.status(503).json({ success: false, message: 'Agenda instance not available' });
    }
  } catch (error) {
    logger.error(`Error cancelling job ${jobId}:`, error);
    res.status(500).json({ success: false, message: 'Failed to cancel job' });
  }
};

const toggleJob = async (req, res) => {
  const { jobId, disable } = req.body; // disable is boolean
  if (!jobId) return res.status(400).json({ success: false, message: 'jobId is required' });

  try {
    const collection = mongoose.connection.db.collection('agendaJobs');
    await collection.updateOne(
      { _id: new mongoose.Types.ObjectId(jobId) },
      { $set: { disabled: disable === true } },
    );
    res.status(200).json({
      success: true,
      message: `Job ${jobId} has been ${disable ? 'disabled' : 'enabled'}.`,
    });
  } catch (error) {
    logger.error(`Error toggling job ${jobId}:`, error);
    res.status(500).json({ success: false, message: 'Failed to toggle job' });
  }
};

const getJobStats = async (req, res) => {
  try {
    const collection = mongoose.connection.db.collection('agendaJobs');
    const now = new Date();

    const [failedCount, pendingCount, runningCount, completedCount] = await Promise.all([
      collection.countDocuments({ failedAt: { $ne: null } }),
      collection.countDocuments({ nextRunAt: { $ne: null }, lockedAt: null }),
      collection.countDocuments({ lockedAt: { $ne: null } }),
      collection.countDocuments({ lastFinishedAt: { $ne: null }, failedAt: null }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        failed: failedCount,
        pending: pendingCount,
        running: runningCount,
        completed: completedCount,
      },
    });
  } catch (error) {
    logger.error('Error fetching job stats:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch job stats' });
  }
};

const getSettings = async (req, res) => {
  try {
    let settings = await AgendaSettings.findOne();
    if (!settings) {
      settings = await AgendaSettings.create({ retentionDays: 7 });
    }
    res.status(200).json({ success: true, data: settings });
  } catch (err) {
    logger.error('Error fetching agenda settings:', err);
    res.status(500).json({ success: false, message: 'Failed to fetch settings' });
  }
};

const updateSettings = async (req, res) => {
  const { retentionDays } = req.body;
  if (!retentionDays || isNaN(retentionDays) || retentionDays < 1) {
    return res
      .status(400)
      .json({ success: false, message: 'Invalid retention days. Must be at least 1.' });
  }

  try {
    let settings = await AgendaSettings.findOne();
    if (!settings) {
      settings = await AgendaSettings.create({ retentionDays });
    } else {
      settings.retentionDays = retentionDays;
      await settings.save();
    }
    res
      .status(200)
      .json({ success: true, message: 'Settings updated successfully', data: settings });
  } catch (err) {
    logger.error('Error updating agenda settings:', err);
    res.status(500).json({ success: false, message: 'Failed to update settings' });
  }
};

module.exports = {
  getAgendaJobs,
  triggerJob,
  cancelJob,
  toggleJob,
  getJobStats,
  getSettings,
  updateSettings,
};
