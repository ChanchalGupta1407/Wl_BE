const FrontendMetric = require('../models/frontendMetric');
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
  const p75Summary = await FrontendMetric.aggregate([
    { $match: matchQuery },
    ...getP75Pipeline(),
  ]);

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
  const result = Object.keys(groupedByPath).map(path => {
    const metrics = groupedByPath[path];
    const totalPoor = Object.values(metrics).reduce((sum, m) => sum + m.poorPercentage, 0);
    const avgPoor = totalPoor / Object.keys(metrics).length;
    return {
      path,
      metrics,
      overallPoorPercentage: avgPoor,
    };
  }).sort((a, b) => b.overallPoorPercentage - a.overallPoorPercentage);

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
    { label: 'Workspace Listing', regex: '^/workspaces$' },
    { label: 'Workspace Details', regex: '^/workspaces/[^/]+$' },
    { label: 'Booking Action', regex: '.*booking.*' } // Catch-all for booking flows if reflected in URL
  ];

  const results = await Promise.all(criticalPaths.map(async (cp) => {
    const cpMatchQuery = {
      ...matchQuery,
      path: { $regex: cp.regex, $options: 'i' }
    };

    const p75Stats = await FrontendMetric.aggregate([
      { $match: cpMatchQuery },
      ...getP75Pipeline()
    ]);

    return {
      label: cp.label,
      regex: cp.regex,
      metrics: p75Stats
    };
  }));

  res.status(200).json({
    success: true,
    data: results,
  });
});
