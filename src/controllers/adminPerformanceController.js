const FrontendMetric = require('../models/frontendMetric');
const PerformanceConfig = require('../models/performanceConfig');
const asyncErrorHandler = require('../utils/asyncErrorHandler');

// Helper to calculate P75 in MongoDB
const getP75Pipeline = () => {
  return [
    { $sort: { value: 1 } },
    {
      $group: {
        _id: '$name',
        values: { $push: '$value' },
        count: { $sum: 1 },
      },
    },
    {
      $project: {
        name: '$_id',
        _id: 0,
        p75: {
          $let: {
            vars: {
              index: {
                $floor: {
                  $multiply: [{ $subtract: ['$count', 1] }, 0.75],
                },
              },
            },
            in: { $arrayElemAt: ['$values', '$$index'] },
          },
        },
        count: 1,
      },
    },
  ];
};

/**
 * @description Get overall Web Vitals P75 summary and rating distribution
 * @route GET /api/admin/performance/web-vitals/summary
 */
exports.getWebVitalsSummary = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  if (endDate) matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };

  // Calculate P75 for each metric type
  const p75Summary = await FrontendMetric.aggregate([{ $match: matchQuery }, ...getP75Pipeline()]);

  // Calculate distribution of ratings
  const ratingDistribution = await FrontendMetric.aggregate([
    { $match: matchQuery },
    {
      $group: {
        _id: { name: '$name', rating: '$rating' },
        count: { $sum: 1 },
      },
    },
    {
      $group: {
        _id: '$_id.name',
        ratings: {
          $push: {
            rating: '$_id.rating',
            count: '$count',
          },
        },
        total: { $sum: '$count' },
      },
    },
    {
      $project: {
        name: '$_id',
        _id: 0,
        ratings: 1,
        total: 1,
      },
    },
  ]);

  res.status(200).json({
    success: true,
    data: {
      p75: p75Summary,
      distribution: ratingDistribution,
    },
  });
});

/**
 * @description Get metrics grouped by path to identify worst-performing pages
 * @route GET /api/admin/performance/web-vitals/paths
 */
exports.getWorstPerformingPaths = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  if (endDate) matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };

  const pathsStats = await FrontendMetric.aggregate([
    { $match: matchQuery },
    {
      $group: {
        _id: { path: '$path', name: '$name' },
        avgValue: { $avg: '$value' },
        count: { $sum: 1 },
        poorCount: {
          $sum: { $cond: [{ $eq: ['$rating', 'poor'] }, 1, 0] },
        },
      },
    },
    {
      $project: {
        path: '$_id.path',
        metric: '$_id.name',
        avgValue: 1,
        totalSamples: '$count',
        poorPercentage: {
          $multiply: [{ $divide: ['$poorCount', '$count'] }, 100],
        },
      },
    },
    { $sort: { poorPercentage: -1 } },
    { $limit: 100 },
  ]);

  // Group by path for easier frontend consumption
  const groupedByPath = pathsStats.reduce((acc, curr) => {
    if (!acc[curr.path]) acc[curr.path] = {};
    acc[curr.path][curr.metric] = {
      avgValue: curr.avgValue,
      poorPercentage: curr.poorPercentage,
      totalSamples: curr.totalSamples,
    };
    return acc;
  }, {});

  // Convert to array and sort by worst overall
  const result = Object.keys(groupedByPath)
    .map((path) => {
      const metrics = groupedByPath[path];
      const totalPoor = Object.values(metrics).reduce((sum, m) => sum + m.poorPercentage, 0);
      const avgPoor = totalPoor / Object.keys(metrics).length;
      return {
        path,
        metrics,
        overallPoorPercentage: avgPoor,
      };
    })
    .sort((a, b) => b.overallPoorPercentage - a.overallPoorPercentage);

  res.status(200).json({
    success: true,
    data: result.slice(0, 50), // Return top 50 worst paths
  });
});

/**
 * @description Get metrics specifically for defined critical paths
 * @route GET /api/admin/performance/web-vitals/critical-paths
 */
exports.getCriticalPathsPerformance = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate } = req.query;

  const matchQuery = {};
  if (startDate) matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  if (endDate) matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };

  // Define regex matches for critical paths
  const criticalPaths = [
    { label: 'Landing Page', regex: '^/$' },
    { label: 'Workspace Listing', regex: '^/workspace$' },
    { label: 'Workspace Details', regex: '^/workspace/.+' },
    { label: 'Booking Action', regex: '.*booking.*' }, // Catch-all for booking flows if reflected in URL
  ];

  const results = await Promise.all(
    criticalPaths.map(async (cp) => {
      const cpMatchQuery = {
        ...matchQuery,
        path: { $regex: cp.regex, $options: 'i' },
      };

      const p75Stats = await FrontendMetric.aggregate([
        { $match: cpMatchQuery },
        ...getP75Pipeline(),
      ]);

      return {
        label: cp.label,
        regex: cp.regex,
        metrics: p75Stats,
      };
    }),
  );

  res.status(200).json({
    success: true,
    data: results,
  });
});

/**
 * @description Get raw individual web vitals collection points with pagination
 * @route GET /api/admin/performance/web-vitals/raw
 */
exports.getRawWebVitals = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate, page = 1, limit = 50 } = req.query;

  const matchQuery = {};
  if (startDate) matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  if (endDate) matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };

  const skip = (Number(page) - 1) * Number(limit);

  const rawMetrics = await FrontendMetric.find(matchQuery)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(Number(limit))
    .populate('userId', 'name email');

  const total = await FrontendMetric.countDocuments(matchQuery);

  res.status(200).json({
    success: true,
    data: {
      metrics: rawMetrics,
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / Number(limit)),
    },
  });
});

/**
 * @description Get performance tracking configuration (Admin)
 * @route GET /api/admin/performance/config
 */
exports.getPerformanceConfig = asyncErrorHandler(async (req, res) => {
  let config = await PerformanceConfig.findOne();
  if (!config) {
    config = await PerformanceConfig.create({});
  }
  res.status(200).json({ success: true, data: config });
});

/**
 * @description Update performance tracking configuration (Admin)
 * @route PUT /api/admin/performance/config
 */
exports.updatePerformanceConfig = asyncErrorHandler(async (req, res) => {
  const { rules } = req.body;

  // Validate rules format
  if (Array.isArray(rules)) {
    for (const rule of rules) {
      if (!['starts_with', 'exact', 'contains', 'regex'].includes(rule.matchType)) {
        return res
          .status(400)
          .json({ success: false, message: `Invalid match type: ${rule.matchType}` });
      }
      if (!rule.value || typeof rule.value !== 'string') {
        return res.status(400).json({ success: false, message: `Invalid value for rule` });
      }
      if (rule.matchType === 'regex') {
        try {
          new RegExp(rule.value);
        } catch (err) {
          return res.status(400).json({
            success: false,
            message: `Invalid regex pattern provided: ${rule.value}`,
          });
        }
      }
    }
  }

  let config = await PerformanceConfig.findOne();
  if (!config) {
    config = await PerformanceConfig.create({ rules });
  } else {
    config.rules = rules;
    await config.save();
  }
  res.status(200).json({ success: true, data: config });
});

/**
 * @description Delete a single raw metric data point
 * @route DELETE /api/admin/performance/web-vitals/raw/:id
 */
exports.deleteRawMetric = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const deleted = await FrontendMetric.findByIdAndDelete(id);
  if (!deleted) {
    return res.status(404).json({ success: false, message: 'Metric not found' });
  }
  res.status(200).json({ success: true, message: 'Metric deleted successfully' });
});

/**
 * @description Clear multiple raw metric data points (all or by date range)
 * @route DELETE /api/admin/performance/web-vitals/clear
 */
exports.clearMetrics = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate, clearAll } = req.body;

  if (clearAll) {
    await FrontendMetric.deleteMany({});
    return res.status(200).json({ success: true, message: 'All metrics cleared successfully' });
  }

  const matchQuery = {};
  if (startDate) matchQuery.createdAt = { ...matchQuery.createdAt, $gte: new Date(startDate) };
  if (endDate) matchQuery.createdAt = { ...matchQuery.createdAt, $lte: new Date(endDate) };

  if (Object.keys(matchQuery).length === 0) {
    return res
      .status(400)
      .json({ success: false, message: 'Please specify a date range or clearAll' });
  }

  const result = await FrontendMetric.deleteMany(matchQuery);
  res
    .status(200)
    .json({ success: true, message: `Cleared ${result.deletedCount} metrics successfully` });
});
