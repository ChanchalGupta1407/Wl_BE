const { BetaAnalyticsDataClient } = require('@google-analytics/data');
require('dotenv').config();

const propertyId = process.env.GA4_PROPERTY_ID;
let analyticsDataClient;

try {
  analyticsDataClient = new BetaAnalyticsDataClient({
    keyFilename: process.env.GA4_SERVICE_ACCOUNT_KEY_PATH,
  });
} catch (error) {
  console.error('Failed to initialize Google Analytics Data Client:', error.message);
  // This will prevent the application from crashing if the key file is missing during startup
  // but subsequent calls to GA4 services will fail.
  analyticsDataClient = null;
}

const runReport = async (dimensions, metrics, startDate, endDate, options = {}) => {
  if (!analyticsDataClient) {
    throw new Error(
      'Google Analytics Data Client is not initialized. Check GA4_SERVICE_ACCOUNT_KEY_PATH.',
    );
  }
  if (!propertyId) {
    throw new Error('GA4_PROPERTY_ID is not set in environment variables.');
  }

  try {
    const [response] = await analyticsDataClient.runReport({
      property: `properties/${propertyId}`,
      dimensions: dimensions.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      dateRanges: [{ startDate, endDate }],
      ...options,
    });
    return response;
  } catch (error) {
    console.error('Error running GA4 report:', error);
    throw new Error('Failed to fetch data from Google Analytics.');
  }
};

exports.getGA4ActiveUsers = async (startDate, endDate) => {
  const response = await runReport([], ['activeUsers'], startDate, endDate);
  return response.rows?.[0]?.metricValues?.[0]?.value || '0';
};

exports.getGA4NewUsers = async (startDate, endDate) => {
  const response = await runReport([], ['newUsers'], startDate, endDate);
  return response.rows?.[0]?.metricValues?.[0]?.value || '0';
};

exports.getGA4UsersByCountry = async (startDate, endDate) => {
  const response = await runReport(['country'], ['activeUsers'], startDate, endDate, {
    orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
  });
  return (
    response.rows?.map((row) => ({
      name: row.dimensionValues[0].value,
      value: parseInt(row.metricValues[0].value),
    })) || []
  );
};

exports.getGA4EventCounts = async (startDate, endDate, eventNames = []) => {
  const dimensionFilter =
    eventNames.length > 0
      ? {
          dimensionFilter: {
            filter: {
              fieldName: 'eventName',
              inListFilter: { values: eventNames },
            },
          },
        }
      : undefined;

  const response = await runReport(['eventName'], ['eventCount'], startDate, endDate, {
    dimensionFilter,
    orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
  });
  return (
    response.rows?.map((row) => ({
      name: row.dimensionValues[0].value,
      value: parseInt(row.metricValues[0].value),
    })) || []
  );
};

exports.getGA4ActiveUsersTrend = async (startDate, endDate) => {
  const response = await runReport(['date'], ['activeUsers'], startDate, endDate);
  return (
    response.rows?.map((row) => ({
      date: row.dimensionValues[0].value,
      activeUsers: parseInt(row.metricValues[0].value),
    })) || []
  );
};

exports.getGA4EngagementOverview = async (startDate, endDate) => {
  const response = await runReport(
    [],
    ['activeUsers', 'averageSessionDuration', 'sessionsPerUser'],
    startDate,
    endDate,
  );
  const row = response.rows?.[0];
  if (!row) return { activeUsers: 0, averageSessionDuration: 0, sessionsPerUser: 0 };

  return {
    activeUsers: parseInt(row.metricValues[0].value),
    averageSessionDuration: parseFloat(row.metricValues[1].value).toFixed(2),
    sessionsPerUser: parseFloat(row.metricValues[2].value).toFixed(2),
  };
};

exports.getGA4AcquisitionChannels = async (startDate, endDate) => {
  const response = await runReport(
    ['sessionSource', 'sessionMedium'],
    ['activeUsers'],
    startDate,
    endDate,
    {
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
    },
  );
  return (
    response.rows?.map((row) => ({
      source: row.dimensionValues[0].value,
      medium: row.dimensionValues[1].value,
      activeUsers: parseInt(row.metricValues[0].value),
    })) || []
  );
};

exports.getGA4EntityPageViews = async (startDate, endDate, entityId) => {
  if (!entityId) throw new Error('Entity ID is required for entity page views.');

  const response = await runReport(['pagePath'], ['screenPageViews'], startDate, endDate, {
    dimensionFilter: {
      andGroup: {
        expressions: [
          {
            filter: {
              fieldName: 'eventName',
              stringFilter: { value: 'page_view' },
            },
          },
          {
            filter: {
              fieldName: 'custom_entity_id', // Assuming a custom dimension for entity ID
              stringFilter: { value: entityId },
            },
          },
        ],
      },
    },
    orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
  });
  return (
    response.rows?.map((row) => ({
      pagePath: row.dimensionValues[0].value,
      pageViews: parseInt(row.metricValues[0].value),
    })) || []
  );
};
