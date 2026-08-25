const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * Global Test Runner
 * 1. Starts a single MongoMemoryReplSet
 * 2. Pre-builds all Mongoose model indexes (Optimization 4)
 * 3. Passes URI + GLOBAL_INDEXES_READY to child test processes
 */
async function runTests() {
  console.log('🚀 Starting Global MongoMemoryReplSet...');
  const startTime = Date.now();

  const mongod = await MongoMemoryReplSet.create({
    replSet: {
      name: 'rs0',
      count: 1,
      storageEngine: 'wiredTiger',
    },
    // mongodb-memory-server defaults to a 10s launch timeout, which WiredTiger can exceed on a
    // slow or loaded machine — the whole suite then fails before a single test runs. This only
    // takes effect from `instanceOpts`; `replSet` does not forward it. Override with
    // MONGOMS_LAUNCH_TIMEOUT (ms) if even this is not enough.
    instanceOpts: [{ launchTimeout: Number(process.env.MONGOMS_LAUNCH_TIMEOUT) || 60000 }],
  });

  const uri = mongod.getUri();
  console.log(`✅ Global MongoDB started at: ${uri}`);

  // ── Optimization 4: Pre-build indexes once ─────────────────────────────
  console.log('📦 Pre-building model indexes...');
  await mongoose.connect(uri);

  // Discover and require all model files to register them with Mongoose
  const modelsDir = path.join(__dirname, '..', 'src', 'models');
  const modelFiles = fs.readdirSync(modelsDir).filter((f) => f.endsWith('.js'));
  for (const file of modelFiles) {
    try {
      require(path.join(modelsDir, file));
    } catch (err) {
      // Some files may not be pure models, skip gracefully
    }
  }

  // Build indexes for all registered models
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  console.log(`✅ Indexes built for ${mongoose.modelNames().length} models`);
  await mongoose.disconnect();
  // ────────────────────────────────────────────────────────────────────────

  const setupTime = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`⏱️  Global setup completed in ${setupTime}s`);
  console.log('----------------------------------------------------');

  // Set environment variables for child test processes
  process.env.GLOBAL_MONGO_URI = uri;
  process.env.GLOBAL_INDEXES_READY = 'true';

  // The command to run is passed as arguments
  const commandArgs = process.argv.slice(2);
  if (commandArgs.length === 0) {
    console.error(
      '❌ No test command provided. Example: node tests/globalTestRunner.js npm run test:internal',
    );
    process.exit(1);
  }

  const [cmd, ...args] = commandArgs;

  const testProcess = spawn(cmd, args, {
    stdio: 'inherit',
    env: process.env,
    shell: true,
  });

  testProcess.on('exit', async (code) => {
    const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log('----------------------------------------------------');
    console.log(
      `🛑 Tests finished in ${totalTime}s (exit code: ${code}). Shutting down Global MongoDB...`,
    );
    await mongod.stop();
    console.log('✅ Global MongoDB stopped.');
    process.exit(code);
  });
}

runTests().catch(async (err) => {
  console.error('❌ Error in global test runner:', err);
  process.exit(1);
});
