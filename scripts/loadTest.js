/**
 * @file loadTest.js
 * @description Enhanced load testing script with accurate metrics, connection pooling, and detailed performance analysis.
 *
 * Usage:
 *   node scripts/loadTest.js <endpointType> [options]
 *
 * Arguments:
 *   <endpointType> (required): 'admin' or 'public'
 *
 * Options:
 *   --concurrency, -c <number>    Number of concurrent requests (default: 1)
 *   --total, -t <number>          Total requests to send (default: same as concurrency)
 *   --warmup, -w <number>         Warmup requests before test (default: 5)
 *   --delay, -d <number>          Delay between batches in ms (default: 0)
 *
 * Environment Variables (required in .env):
 *   - ADMIN_TOKEN: JWT token for admin access
 *   - BASE_URL: API base URL (e.g., https://devbe.workleisure.in/api)
 *
 * Examples:
 *   node scripts/loadTest.js public -c 10 -t 100
 *   node scripts/loadTest.js admin --concurrency 50 --total 500 --warmup 10
 */

const axios = require('axios');
const dotenv = require('dotenv');
const http = require('http');
const https = require('https');

// Load environment variables
dotenv.config({ path: require('path').resolve(__dirname, '../.env') });

// Validate required environment variables
if (!process.env.BASE_URL) {
  console.error('❌ Error: BASE_URL not found in .env file');
  process.exit(1);
}

const BASE_URL = process.env.BASE_URL;

// Create HTTP agents with connection pooling for better performance
const httpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 100,
  maxFreeSockets: 10,
  timeout: 60000,
});

const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 100,
  maxFreeSockets: 10,
  timeout: 60000,
});

/**
 * Parse command line arguments
 */
function parseArgs() {
  const args = process.argv.slice(2);

  if (args.length === 0 || !['admin', 'public'].includes(args[0])) {
    console.error('Usage: node scripts/loadTest.js [admin|public] [options]');
    console.error('\nOptions:');
    console.error('  --concurrency, -c <number>  Concurrent requests (default: 1)');
    console.error('  --total, -t <number>        Total requests (default: same as concurrency)');
    console.error('  --warmup, -w <number>       Warmup requests (default: 5)');
    console.error('  --delay, -d <number>        Delay between batches in ms (default: 0)');
    process.exit(1);
  }

  const config = {
    endpointType: args[0],
    concurrency: 1,
    total: null,
    warmup: 5,
    delay: 0,
  };

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    const nextArg = args[i + 1];

    if ((arg === '--concurrency' || arg === '-c') && nextArg) {
      config.concurrency = parseInt(nextArg);
      i++;
    } else if ((arg === '--total' || arg === '-t') && nextArg) {
      config.total = parseInt(nextArg);
      i++;
    } else if ((arg === '--warmup' || arg === '-w') && nextArg) {
      config.warmup = parseInt(nextArg);
      i++;
    } else if ((arg === '--delay' || arg === '-d') && nextArg) {
      config.delay = parseInt(nextArg);
      i++;
    }
  }

  // Default total to concurrency if not specified
  if (!config.total) {
    config.total = config.concurrency;
  }

  return config;
}

/**
 * Get endpoint configuration
 */
function getEndpointConfig(endpointType) {
  if (endpointType === 'admin') {
    if (!process.env.ADMIN_TOKEN) {
      console.error('❌ Error: ADMIN_TOKEN not found in .env file');
      process.exit(1);
    }

    return {
      url: `${BASE_URL}/admin/entities`,
      method: 'get',
      headers: {
        Authorization: `Bearer ${process.env.ADMIN_TOKEN}`,
      },
      data: undefined,
    };
  } else {
    return {
      url: `${BASE_URL}/entities`,
      method: 'post',
      headers: {
        'Content-Type': 'application/json',
      },
      data: {},
    };
  }
}

/**
 * Execute a single request and return detailed timing
 */
async function executeRequest(config) {
  const startTime = process.hrtime.bigint();

  try {
    const response = await axios({
      method: config.method,
      url: config.url,
      headers: config.headers,
      data: config.data,
      httpAgent,
      httpsAgent,
      timeout: 30000,
    });

    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1e6; // Convert to milliseconds

    return {
      success: true,
      duration,
      status: response.status,
      dataSize: JSON.stringify(response.data).length,
    };
  } catch (error) {
    const endTime = process.hrtime.bigint();
    const duration = Number(endTime - startTime) / 1e6;

    return {
      success: false,
      duration,
      status: error.response?.status || 0,
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Run warmup requests
 */
async function runWarmup(config, count) {
  if (count === 0) return;

  console.log(`\n🔥 Running ${count} warmup requests...`);
  const warmupPromises = [];

  for (let i = 0; i < count; i++) {
    warmupPromises.push(executeRequest(config));
  }

  await Promise.all(warmupPromises);
  console.log('✓ Warmup complete');
}

/**
 * Calculate statistics from results
 */
function calculateStats(results) {
  const successful = results.filter((r) => r.success);
  const failed = results.filter((r) => !r.success);
  const durations = successful.map((r) => r.duration).sort((a, b) => a - b);

  if (durations.length === 0) {
    return {
      total: results.length,
      successful: 0,
      failed: failed.length,
      successRate: 0,
      durations: {},
      errors: failed.map((f) => ({ status: f.status, error: f.error })),
    };
  }

  const sum = durations.reduce((a, b) => a + b, 0);

  return {
    total: results.length,
    successful: successful.length,
    failed: failed.length,
    successRate: ((successful.length / results.length) * 100).toFixed(2),
    durations: {
      min: durations[0].toFixed(2),
      max: durations[durations.length - 1].toFixed(2),
      avg: (sum / durations.length).toFixed(2),
      median: durations[Math.floor(durations.length / 2)].toFixed(2),
      p95: durations[Math.floor(durations.length * 0.95)].toFixed(2),
      p99: durations[Math.floor(durations.length * 0.99)].toFixed(2),
    },
    statusCodes: successful.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
    errors: failed.slice(0, 5).map((f) => ({ status: f.status, error: f.error })),
  };
}

/**
 * Display results in a formatted way
 */
function displayResults(stats, totalTime, config) {
  console.log('\n' + '='.repeat(60));
  console.log('📊 LOAD TEST RESULTS');
  console.log('='.repeat(60));

  console.log('\n📋 Test Configuration:');
  console.log(`   Endpoint: ${config.method.toUpperCase()} ${config.url}`);
  console.log(`   Total Requests: ${stats.total}`);
  console.log(`   Success Rate: ${stats.successRate}%`);
  console.log(`   Total Duration: ${totalTime.toFixed(2)}s`);
  console.log(`   Throughput: ${(stats.total / totalTime).toFixed(2)} req/s`);

  console.log('\n⏱️  Response Times (ms):');
  console.log(`   Min:     ${stats.durations.min} ms`);
  console.log(`   Max:     ${stats.durations.max} ms`);
  console.log(`   Average: ${stats.durations.avg} ms`);
  console.log(`   Median:  ${stats.durations.median} ms`);
  console.log(`   P95:     ${stats.durations.p95} ms`);
  console.log(`   P99:     ${stats.durations.p99} ms`);

  console.log('\n✅ Status Codes:');
  Object.entries(stats.statusCodes).forEach(([code, count]) => {
    console.log(`   ${code}: ${count} requests`);
  });

  if (stats.failed > 0) {
    console.log(`\n❌ Failed Requests: ${stats.failed}`);
    console.log('   Sample errors (showing first 5):');
    stats.errors.forEach((err, idx) => {
      console.log(
        `   ${idx + 1}. Status ${err.status}: ${JSON.stringify(err.error).substring(0, 100)}`,
      );
    });
  }

  console.log('\n' + '='.repeat(60));
}

/**
 * Main function
 */
async function run() {
  const args = parseArgs();
  const endpointConfig = getEndpointConfig(args.endpointType);

  console.log('🚀 Starting Load Test...');
  console.log(`   Endpoint Type: ${args.endpointType}`);
  console.log(`   Concurrency: ${args.concurrency}`);
  console.log(`   Total Requests: ${args.total}`);
  console.log(`   Warmup Requests: ${args.warmup}`);

  // Run warmup
  await runWarmup(endpointConfig, args.warmup);

  // Prepare for load test
  const results = [];
  const totalBatches = Math.ceil(args.total / args.concurrency);
  let requestsSent = 0;

  console.log(`\n⚡ Executing load test (${totalBatches} batches)...`);
  const testStartTime = Date.now();

  // Execute requests in batches
  for (let batch = 0; batch < totalBatches; batch++) {
    const batchSize = Math.min(args.concurrency, args.total - requestsSent);
    const batchPromises = [];

    for (let i = 0; i < batchSize; i++) {
      batchPromises.push(executeRequest(endpointConfig));
    }

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
    requestsSent += batchSize;

    // Progress indicator
    const progress = ((requestsSent / args.total) * 100).toFixed(1);
    process.stdout.write(`\r   Progress: ${progress}% (${requestsSent}/${args.total} requests)`);

    // Delay between batches if specified
    if (args.delay > 0 && batch < totalBatches - 1) {
      await new Promise((resolve) => setTimeout(resolve, args.delay));
    }
  }

  const testEndTime = Date.now();
  const totalTime = (testEndTime - testStartTime) / 1000;

  console.log('\n✓ Load test complete\n');

  // Calculate and display statistics
  const stats = calculateStats(results);
  displayResults(stats, totalTime, endpointConfig);
}

// Execute the script
run().catch((error) => {
  console.error('\n❌ Fatal error:', error.message);
  process.exit(1);
});
