#!/usr/bin/env node
/**
 * WorkLeisure API Stress Test Suite
 *
 * Uses autocannon under the hood for production-grade benchmarking.
 * Simulates realistic traffic patterns across multiple endpoints and query shapes.
 *
 * Usage:
 *   node src/scripts/stress_test.js                                  # Run all modes against LAN
 *   node src/scripts/stress_test.js --target dev                     # Target dev server
 *   node src/scripts/stress_test.js --mode cache-hit                 # Run a specific mode
 *   node src/scripts/stress_test.js --mode all                       # Run all modes sequentially
 *   node src/scripts/stress_test.js --network 4g --mode cache-hit    # Simulate 4G network
 *   node src/scripts/stress_test.js --network 3g --mode sustained    # Simulate 3G network
 *   node src/scripts/stress_test.js --list                           # List available modes
 *   node src/scripts/stress_test.js --list-networks                  # List network profiles
 *   node src/scripts/stress_test.js --timeout 15                     # Custom request timeout (seconds)
 *   node src/scripts/stress_test.js --cooldown 5000                  # Cooldown between modes (ms)
 *   node src/scripts/stress_test.js --export results.json            # Export results to JSON
 *
 * Network simulation requires: sudo privileges (uses Linux tc/netem)
 * Requires: npm install -D autocannon
 */

const autocannon = require('autocannon');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

// Load env for DB connection if available
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

// ─── Configuration ───────────────────────────────────────────────────────────

const TARGETS = {
  local: 'http://localhost:3000',
  lan: 'http://192.168.29.75:3000',
  dev: 'https://devbe.workleisure.in',
  stage: 'https://stagebe.workleisure.in',
  prod: 'https://restaurant-be.workleisure.in',
};

// Sample data pools for realistic variation
const SEARCH_TERMS = ['', 'cafe', 'work', 'quiet', 'hub', 'studio', 'lounge'];
const AMENITY_SETS = [
  [],
  ['WiFi'],
  ['WiFi', 'AC'],
  ['Parking'],
  ['WiFi', 'Parking', 'AC'],
  ['Power Backup'],
];
const SPACE_TYPES = [[], ['Hot Desk'], ['Meeting Room'], ['Private Cabin'], ['Conference Room']];
const PRICE_RANGES = [null, 'under15', '15to25', 'over25'];
const LOCATIONS = [
  // Major Indian cities — simulates geo-diverse users
  { lat: 12.9716, lng: 77.5946 }, // Bangalore
  { lat: 19.076, lng: 72.8777 }, // Mumbai
  { lat: 28.6139, lng: 77.209 }, // Delhi
  { lat: 13.0827, lng: 80.2707 }, // Chennai
  { lat: 17.385, lng: 78.4867 }, // Hyderabad
  { lat: 22.5726, lng: 88.3639 }, // Kolkata
  { lat: 23.0225, lng: 72.5714 }, // Ahmedabad
  { lat: 26.9124, lng: 75.7873 }, // Jaipur
];

// Known entity IDs for entity-detail mode (fetched dynamically in preflight)
let ENTITY_IDS = [];

// ─── Test Mode Definitions ───────────────────────────────────────────────────

/**
 * Each mode simulates a different real-world traffic pattern.
 * `setupRequest` is called per-request by autocannon to vary payloads.
 */
const MODES = {
  // Mode 1: Identical requests — measures pure cache HIT performance
  'cache-hit': {
    title: '🎯 Cache Hit (Identical Requests)',
    description:
      'All 1000 requests send the exact same payload. Measures cache stampede lock efficiency.',
    connections: 50,
    amount: 1000,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: 1, limit: 10 }),
    setupRequest: null, // Static body, no variation
  },

  // Mode 2: Pagination sweep — same filters, different pages
  pagination: {
    title: '📄 Pagination Sweep',
    description:
      'Cycles through pages 1-10 with the same base query. Tests per-page cache key isolation.',
    connections: 20,
    amount: 500,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    setupRequest: (req, context) => {
      const page = (context.currentId % 10) + 1;
      req.body = JSON.stringify({ page, limit: 10 });
      return req;
    },
  },

  // Mode 3: Diverse search queries — simulates real user browsing
  'diverse-search': {
    title: '🔍 Diverse Search Queries',
    description:
      'Randomizes search terms, amenities, spacetypes, and priceRange. Stress-tests cache key cardinality.',
    connections: 30,
    amount: 600,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    setupRequest: (req, context) => {
      const id = context.currentId;
      const body = {
        page: (id % 3) + 1,
        limit: 10,
        search: SEARCH_TERMS[id % SEARCH_TERMS.length],
        amenities: AMENITY_SETS[id % AMENITY_SETS.length],
        spacetypes: SPACE_TYPES[id % SPACE_TYPES.length],
        priceRange: PRICE_RANGES[id % PRICE_RANGES.length],
      };
      // Only include openNow for ~30% of requests
      if (id % 3 === 0) body.openNow = true;
      req.body = JSON.stringify(body);
      return req;
    },
  },

  // Mode 4: Geo-diverse — different locations (worst case for current cache key design)
  'geo-diverse': {
    title: '🌍 Geo-Diverse Nearby Search',
    description:
      'Each request uses a different lat/lng (8 Indian cities). Exposes cache key explosion from location params.',
    connections: 30,
    amount: 500,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    setupRequest: (req, context) => {
      const loc = LOCATIONS[context.currentId % LOCATIONS.length];
      req.body = JSON.stringify({
        page: 1,
        limit: 10,
        nearby: true,
        lat: loc.lat,
        lng: loc.lng,
        maxDistance: 50,
      });
      return req;
    },
  },

  // Mode 5: High concurrency burst — tests server under extreme connection count
  burst: {
    title: '💥 High Concurrency Burst',
    description:
      '200 simultaneous connections, 2000 total requests. Simulates a traffic spike (e.g., marketing campaign).',
    connections: 200,
    amount: 2000,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: 1, limit: 10 }),
    setupRequest: null,
  },

  // Mode 6: Sustained load — low rate over longer duration
  sustained: {
    title: '⏱️  Sustained Load (30s)',
    description:
      '10 connections at steady pace for 30 seconds. Tests CPU credit stability on t3a burstable instances.',
    connections: 10,
    duration: 30,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: 1, limit: 10 }),
    setupRequest: null,
  },

  // Mode 7: Mixed realistic — combines searches, pagination, and geo
  'realistic-mix': {
    title: '🎭 Realistic Traffic Mix',
    description:
      'Simulates real-world mix: 40% simple browse, 30% search, 20% geo-nearby, 10% filtered. The ultimate test.',
    connections: 50,
    amount: 1000,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    setupRequest: (req, context) => {
      const id = context.currentId;
      const roll = id % 10;
      let body;

      if (roll < 4) {
        // 40% — Simple browse (high cache hit potential)
        body = { page: (id % 5) + 1, limit: 10 };
      } else if (roll < 7) {
        // 30% — Search with text
        body = {
          page: 1,
          limit: 10,
          search: SEARCH_TERMS[id % SEARCH_TERMS.length],
        };
      } else if (roll < 9) {
        // 20% — Nearby with location
        const loc = LOCATIONS[id % LOCATIONS.length];
        body = {
          page: 1,
          limit: 10,
          nearby: true,
          lat: loc.lat,
          lng: loc.lng,
          maxDistance: 30,
        };
      } else {
        // 10% — Heavy filtered
        body = {
          page: 1,
          limit: 10,
          search: SEARCH_TERMS[id % SEARCH_TERMS.length],
          amenities: AMENITY_SETS[id % AMENITY_SETS.length],
          spacetypes: SPACE_TYPES[id % SPACE_TYPES.length],
          priceRange: PRICE_RANGES[id % PRICE_RANGES.length],
          openNow: true,
        };
      }

      req.body = JSON.stringify(body);
      return req;
    },
  },

  // Mode 8: Entity Detail — tests GET /api/entities/:id
  'entity-detail': {
    title: '📋 Entity Detail (GET /:id)',
    description:
      'Cycles through known entity IDs. Tests single-entity fetch, population, and per-entity caching.',
    connections: 30,
    amount: 500,
    method: 'GET',
    headers: {},
    isGetById: true, // Flag for runner to use GET URL pattern
    setupRequest: (req, context) => {
      if (ENTITY_IDS.length === 0) return req;
      const entityId = ENTITY_IDS[context.currentId % ENTITY_IDS.length];
      req.path = `/api/entities/${entityId}`;
      return req;
    },
  },
};

// ─── Network Simulation Profiles ─────────────────────────────────────────────

/**
 * Network profiles use Linux tc (traffic control) + netem to inject real
 * network conditions on the loopback or outgoing interface.
 * This adds ACTUAL kernel-level latency and packet loss — not fake timers.
 *
 * Requires: sudo privileges and iproute2 package (pre-installed on Ubuntu)
 */
const NETWORK_PROFILES = {
  '3g': {
    title: '📱 3G Mobile',
    description: 'RTT ~300ms, 50ms jitter, 1% packet loss — typical rural 3G',
    delay: '150ms', // One-way delay (RTT = 2x)
    jitter: '50ms',
    loss: '1%',
    rate: '1.5mbit',
  },
  '4g': {
    title: '📶 4G LTE',
    description: 'RTT ~80ms, 20ms jitter, 0.1% packet loss — urban 4G',
    delay: '40ms',
    jitter: '20ms',
    loss: '0.1%',
    rate: '12mbit',
  },
  'wifi-slow': {
    title: '📡 Slow WiFi',
    description: 'RTT ~50ms, 30ms jitter, 0.5% packet loss — congested cafe WiFi',
    delay: '25ms',
    jitter: '30ms',
    loss: '0.5%',
    rate: '5mbit',
  },
  satellite: {
    title: '🛰️  Satellite',
    description: 'RTT ~600ms, 100ms jitter, 2% packet loss — worst case remote',
    delay: '300ms',
    jitter: '100ms',
    loss: '2%',
    rate: '1mbit',
  },
};

/**
 * Detects the primary network interface for applying tc rules.
 * Returns 'lo' for local/LAN targets, or the default outgoing interface for remote.
 */
function detectInterface(targetUrl) {
  const url = new URL(targetUrl);
  const host = url.hostname;

  // For localhost/LAN, apply to loopback
  if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.')) {
    return 'lo';
  }

  // For remote targets, detect the default outgoing interface
  try {
    const route = execSync('ip route get 8.8.8.8 2>/dev/null', { encoding: 'utf-8' });
    const match = route.match(/dev\s+(\S+)/);
    return match ? match[1] : 'eth0';
  } catch {
    return 'eth0';
  }
}

/**
 * Applies network simulation rules using tc (traffic control).
 * @returns {string} The interface name (needed for cleanup)
 */
function applyNetworkProfile(profileName, targetUrl) {
  const profile = NETWORK_PROFILES[profileName];
  if (!profile) return null;

  const iface = detectInterface(targetUrl);
  console.log(`\n🌐 Applying network profile: ${profile.title}`);
  console.log(`   Interface: ${iface}`);
  console.log(`   ${profile.description}`);

  try {
    // Clean any existing rules first
    try {
      execSync(`sudo tc qdisc del dev ${iface} root 2>/dev/null`);
    } catch {
      /* ignore */
    }

    // Apply netem delay + loss, then tbf for rate limiting
    const netemCmd = `sudo tc qdisc add dev ${iface} root handle 1: netem delay ${profile.delay} ${profile.jitter} distribution normal loss ${profile.loss}`;
    execSync(netemCmd, { stdio: 'pipe' });

    if (profile.rate) {
      // tbf (token bucket filter) for bandwidth throttling
      // burst = rate / 8 / 10 (100ms worth of tokens), latency = max queue delay
      const rateBits = parseInt(profile.rate) * (profile.rate.includes('mbit') ? 1000000 : 1000);
      const burst = Math.max(Math.floor(rateBits / 8 / 10), 1600); // min 1600 bytes
      const tbfCmd = `sudo tc qdisc add dev ${iface} parent 1: handle 2: tbf rate ${profile.rate} burst ${burst} latency 100ms`;
      execSync(tbfCmd, { stdio: 'pipe' });
    }

    console.log(`   ✅ Network simulation active\n`);
    return iface;
  } catch (err) {
    console.error(`   ⚠️  Failed to apply network simulation: ${err.message}`);
    console.error(
      `   Make sure you have sudo privileges: sudo node src/scripts/stress_test.js ...`,
    );
    return null;
  }
}

/**
 * Removes all tc rules from the interface.
 */
function cleanupNetworkProfile(iface) {
  if (!iface) return;
  try {
    execSync(`sudo tc qdisc del dev ${iface} root 2>/dev/null`, { stdio: 'pipe' });
    console.log(`\n🧹 Network simulation cleaned up (${iface})`);
  } catch {
    /* ignore */
  }
}

// ─── Runner ──────────────────────────────────────────────────────────────────

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {
    target: 'lan',
    mode: 'all',
    list: false,
    listNetworks: false,
    network: null,
    timeout: 10,
    cooldown: 2000,
    exportFile: null,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--target' && args[i + 1]) {
      parsed.target = args[++i];
    } else if (args[i] === '--mode' && args[i + 1]) {
      parsed.mode = args[++i];
    } else if (args[i] === '--network' && args[i + 1]) {
      parsed.network = args[++i];
    } else if (args[i] === '--timeout' && args[i + 1]) {
      parsed.timeout = parseInt(args[++i], 10);
    } else if (args[i] === '--cooldown' && args[i + 1]) {
      parsed.cooldown = parseInt(args[++i], 10);
    } else if (args[i] === '--export' && args[i + 1]) {
      parsed.exportFile = args[++i];
    } else if (args[i] === '--list') {
      parsed.list = true;
    } else if (args[i] === '--list-networks') {
      parsed.listNetworks = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      console.log(`
WorkLeisure Stress Test Suite

Usage:
  node src/scripts/stress_test.js [options]

Options:
  --target <name>     Target server: local, lan, dev, stage, prod (default: lan)
  --mode <name>       Test mode to run, or "all" (default: all)
  --network <name>    Simulate network conditions: 3g, 4g, wifi-slow, satellite
  --timeout <sec>     Request timeout in seconds (default: 10)
  --cooldown <ms>     Cooldown between modes in ms (default: 2000)
  --export <file>     Export results to JSON file
  --list              List available test modes
  --list-networks     List available network profiles
  -h, --help          Show this help

Examples:
  node src/scripts/stress_test.js --target dev --mode cache-hit
  node src/scripts/stress_test.js --mode realistic-mix
  node src/scripts/stress_test.js --network 4g --mode sustained
  node src/scripts/stress_test.js --mode entity-detail --target local
  node src/scripts/stress_test.js --export results.json --mode all
  sudo node src/scripts/stress_test.js --network 3g --mode realistic-mix
`);
      process.exit(0);
    }
  }
  return parsed;
}

function formatLatency(result) {
  return [
    `  P50:  ${result.latency.p50}ms`,
    `  P99:  ${result.latency.p99}ms`,
    `  Avg:  ${result.latency.average.toFixed(1)}ms`,
    `  Max:  ${result.latency.max}ms`,
  ].join('\n');
}

function formatThroughput(result) {
  const totalReqs = result.requests.total;
  const duration = (result.finish.getTime() - result.start.getTime()) / 1000;
  const rps = (totalReqs / duration).toFixed(1);
  const dataTransferred = (result.throughput.total / 1024 / 1024).toFixed(2);
  return [
    `  Total Requests:  ${totalReqs}`,
    `  Req/Sec (avg):   ${rps}`,
    `  Data Received:   ${dataTransferred} MB`,
    `  Errors:          ${result.errors}`,
    `  Timeouts:        ${result.timeouts}`,
    `  Non-2xx:         ${result.non2xx}`,
    `  Duration:        ${duration.toFixed(2)}s`,
  ].join('\n');
}

function printResult(modeName, modeConfig, result) {
  const status2xx = result.non2xx === 0 && result.errors === 0;

  console.log('');
  console.log('═'.repeat(70));
  console.log(modeConfig.title);
  console.log('─'.repeat(70));
  console.log(modeConfig.description);
  console.log('─'.repeat(70));
  console.log('Latency:');
  console.log(formatLatency(result));
  console.log('');
  console.log('Throughput:');
  console.log(formatThroughput(result));
  console.log('');
  console.log(`Verdict: ${status2xx ? '✅ PASSED' : '⚠️  ISSUES DETECTED'}`);
  if (!status2xx) {
    if (result.errors > 0)
      console.log(`  ⛔ ${result.errors} connection errors (server may be overloaded)`);
    if (result.timeouts > 0) console.log(`  ⏰ ${result.timeouts} timeouts (requests took > 10s)`);
    if (result.non2xx > 0)
      console.log(`  🔴 ${result.non2xx} non-2xx responses (rate limited or auth errors)`);
  }
  console.log('═'.repeat(70));
}

async function runMode(modeName, baseUrl, { timeout = 10 } = {}) {
  const mode = MODES[modeName];
  if (!mode) {
    console.error(`Unknown mode: "${modeName}". Use --list to see available modes.`);
    process.exit(1);
  }

  // Entity-detail needs IDs; skip if none available
  if (mode.isGetById && ENTITY_IDS.length === 0) {
    console.log(`\n  ⏭️  Skipping "${modeName}" — no entity IDs discovered during preflight.`);
    return null;
  }

  const url = mode.isGetById
    ? `${baseUrl}/api/entities/${ENTITY_IDS[0] || 'unknown'}`
    : `${baseUrl}/api/entities`;

  // ── Warmup (3s, low concurrency, not measured) ──
  console.log(`\n  🔥 Warming up for "${modeName}" (3s)...`);
  await new Promise((resolve) => {
    const warmup = autocannon(
      {
        url: mode.isGetById ? url : `${baseUrl}/api/entities`,
        connections: 2,
        duration: 3,
        method: mode.isGetById ? 'GET' : 'POST',
        headers: mode.isGetById ? {} : { 'Content-Type': 'application/json' },
        body: mode.isGetById ? undefined : JSON.stringify({ page: 1, limit: 10 }),
      },
      () => resolve(),
    );
    // Suppress warmup output
    warmup.on('done', () => {});
  });

  const opts = {
    url,
    connections: mode.connections,
    method: mode.method,
    headers: mode.headers,
    timeout,
  };

  if (mode.amount) opts.amount = mode.amount;
  if (mode.duration) opts.duration = mode.duration;
  if (mode.body) opts.body = mode.body;

  // Track response validation stats
  let validResponses = 0;
  let invalidResponses = 0;

  // Track request ID for setupRequest
  let requestCounter = 0;

  if (mode.setupRequest) {
    opts.setupClient = (client) => {
      client.on('reset', () => {
        // This fires before each new request on this client
      });
    };
    opts.requests = [
      {
        method: mode.method,
        headers: mode.headers,
        setupRequest: (req) => {
          const context = { currentId: requestCounter++ };
          return mode.setupRequest(req, context);
        },
        onResponse: (status, body) => {
          if (status === 200) {
            try {
              const parsed = JSON.parse(body);
              if (parsed.success) {
                validResponses++;
              } else {
                invalidResponses++;
              }
            } catch {
              invalidResponses++;
            }
          }
        },
      },
    ];
    // Remove static body if using setupRequest
    delete opts.body;
  }

  return new Promise((resolve) => {
    const instance = autocannon(opts, (err, result) => {
      if (err) {
        console.error(`Error running mode "${modeName}":`, err.message);
        resolve(null);
        return;
      }
      printResult(modeName, mode, result);

      // Show response validation stats if we tracked any
      if (validResponses + invalidResponses > 0) {
        console.log(
          `  📊 Response Validation: ${validResponses} valid, ${invalidResponses} invalid`,
        );
      }

      resolve(result);
    });

    // Show progress
    autocannon.track(instance, { renderProgressBar: true });
  });
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const { target, mode, list, listNetworks, network } = parseArgs();

  if (list) {
    console.log('\nAvailable Test Modes:\n');
    for (const [name, config] of Object.entries(MODES)) {
      console.log(`  ${name.padEnd(18)} ${config.title}`);
      console.log(`  ${''.padEnd(18)} ${config.description}\n`);
    }
    process.exit(0);
  }

  if (listNetworks) {
    console.log('\nAvailable Network Profiles:\n');
    for (const [name, config] of Object.entries(NETWORK_PROFILES)) {
      console.log(`  ${name.padEnd(14)} ${config.title}`);
      console.log(`  ${''.padEnd(14)} ${config.description}`);
      console.log(
        `  ${''.padEnd(14)} delay=${config.delay} jitter=${config.jitter} loss=${config.loss} rate=${config.rate}\n`,
      );
    }
    console.log('  Usage: sudo node src/scripts/stress_test.js --network 4g --mode cache-hit\n');
    process.exit(0);
  }

  const baseUrl = TARGETS[target];
  if (!baseUrl) {
    console.error(`Unknown target: "${target}". Available: ${Object.keys(TARGETS).join(', ')}`);
    process.exit(1);
  }

  // Apply network simulation if requested
  let simulatedIface = null;
  if (network) {
    if (!NETWORK_PROFILES[network]) {
      console.error(`Unknown network profile: "${network}". Use --list-networks to see options.`);
      process.exit(1);
    }
    simulatedIface = applyNetworkProfile(network, baseUrl);
  }

  // Ensure cleanup on exit (Ctrl+C, errors, etc.)
  const cleanup = () => {
    if (simulatedIface) cleanupNetworkProfile(simulatedIface);
  };
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════════════════╗');
    console.log('║            WorkLeisure API Stress Test Suite                        ║');
    console.log('╚══════════════════════════════════════════════════════════════════════╝');
    console.log(`  Target:   ${target} (${baseUrl})`);
    console.log(`  Mode:     ${mode}`);
    console.log(
      `  Network:  ${network ? NETWORK_PROFILES[network].title : '🔗 Direct (no simulation)'}`,
    );
    console.log(`  Time:     ${new Date().toLocaleString()}`);
    console.log('');

    const results = {};

    if (mode === 'all') {
      const modeOrder = [
        'cache-hit',
        'pagination',
        'diverse-search',
        'geo-diverse',
        'realistic-mix',
        'burst',
        // 'sustained' excluded from "all" to avoid long waits — run explicitly
      ];

      for (const modeName of modeOrder) {
        results[modeName] = await runMode(modeName, baseUrl);
        // Small cooldown between modes to let the server reset
        await new Promise((r) => setTimeout(r, 2000));
      }

      // Print summary comparison table
      console.log('\n');
      console.log('╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║                        Summary Comparison                           ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝');
      if (network) {
        console.log(
          `  Network: ${NETWORK_PROFILES[network].title} — ${NETWORK_PROFILES[network].description}`,
        );
      }
      console.log('');
      console.log(
        '  Mode'.padEnd(22) +
          'P50'.padStart(8) +
          'P99'.padStart(8) +
          'Avg'.padStart(8) +
          'Req/s'.padStart(10) +
          'Errors'.padStart(8) +
          'Status'.padStart(10),
      );
      console.log('  ' + '─'.repeat(72));

      for (const modeName of modeOrder) {
        const r = results[modeName];
        if (!r) continue;
        const duration = (r.finish.getTime() - r.start.getTime()) / 1000;
        const rps = (r.requests.total / duration).toFixed(0);
        const hasErrors = r.errors > 0 || r.timeouts > 0 || r.non2xx > 0;
        console.log(
          `  ${modeName.padEnd(20)}` +
            `${r.latency.p50}ms`.padStart(8) +
            `${r.latency.p99}ms`.padStart(8) +
            `${r.latency.average.toFixed(0)}ms`.padStart(8) +
            `${rps}`.padStart(10) +
            `${r.errors + r.timeouts}`.padStart(8) +
            `${hasErrors ? '⚠️' : '✅'}`.padStart(10),
        );
      }
      console.log('');
      console.log(
        '  Note: "sustained" mode excluded from "all" (30s runtime). Run with --mode sustained',
      );
      console.log('');
    } else {
      await runMode(mode, baseUrl);
    }

    // Fetch Web Vitals correlation
    await fetchRecentWebVitals();
  } finally {
    cleanup();
  }
}

async function fetchRecentWebVitals() {
  if (!process.env.MONGODB_URI) {
    console.log('\n  ⏭️  Skipping Web Vitals correlation — MONGODB_URI not found in environment.');
    return;
  }

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const FrontendMetric = require('../models/frontendMetric');

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const metrics = await FrontendMetric.aggregate([
      { $match: { createdAt: { $gte: oneHourAgo }, name: { $in: ['TTFB', 'LCP', 'FID', 'CLS'] } } },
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
          p75: {
            $let: {
              vars: {
                index: {
                  $floor: { $multiply: [{ $subtract: ['$count', 1] }, 0.75] },
                },
              },
              in: { $arrayElemAt: ['$values', '$$index'] },
            },
          },
          count: 1,
        },
      },
    ]);

    if (metrics.length > 0) {
      console.log('\n');
      console.log('╔══════════════════════════════════════════════════════════════════════╗');
      console.log('║               Real User Web Vitals (Last 1 Hour)                     ║');
      console.log('╚══════════════════════════════════════════════════════════════════════╝');
      console.log('  Correlate these P75 values with the load test latencies above.');
      console.log('');
      metrics.forEach((m) => {
        const val = m.name === 'CLS' ? m.p75?.toFixed(3) : m.p75?.toFixed(0) + 'ms';
        console.log(`  ${m.name.padEnd(8)} P75: ${val.padEnd(8)} (Samples: ${m.count})`);
      });
      console.log('═'.repeat(70));
    }

    await mongoose.disconnect();
  } catch (err) {
    console.log(`\n  ⚠️  Failed to fetch Web Vitals for correlation: ${err.message}`);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
