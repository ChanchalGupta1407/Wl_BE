const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const bcrypt = require('bcryptjs');
const emailService = require('../src/helper/emailService');

// Globally mock the sendEmail function to prevent any real emails from being dispatched during tests
emailService.sendEmail = async (to, subject, templateName, templateData) => {
    console.log(`[TEST MOCK] Intercepted email to: ${to}, subject: ${subject}`);
    return Promise.resolve();
};

// ── Optimization 1: Fast Bcrypt ──────────────────────────────────────────────
// Override bcrypt to use salt round 1 instead of 10 in tests (~10x faster)
const originalGenSalt = bcrypt.genSalt.bind(bcrypt);
bcrypt.genSalt = async (rounds, ...rest) => originalGenSalt(1, ...rest);

const originalHash = bcrypt.hash.bind(bcrypt);
bcrypt.hash = async (data, saltOrRounds, ...rest) => {
    // If called with a numeric salt round, force it to 1
    if (typeof saltOrRounds === 'number') {
        return originalHash(data, 1, ...rest);
    }
    // If called with a pre-generated salt string, use it as-is
    return originalHash(data, saltOrRounds, ...rest);
};

// Set dummy values for all required env variables in tests
process.env.WIFI_SECRET = 'test_wifi_secret_key_32_chars_long';
process.env.JWT_SECRET = 'test_jwt_secret';
process.env.REFRESH_TOKEN_SECRET = 'test_refresh_token_secret';
process.env.AWS_REGION = 'ap-south-1';
process.env.AWS_ACCESS_KEY_ID = 'test_aws_key';
process.env.AWS_SECRET_ACCESS_KEY = 'test_aws_secret';
process.env.EMAIL_USER = 'solutionsdeotech@gmail.com';
process.env.EMAIL_PASS = 'xauc etbj uhaq qiod';

let mongod;

/**
 * Connect to the in-memory database.
 * Optimization 4: Skip index building when globalTestRunner has already warmed them.
 */
module.exports.connect = async () => {
    let uri;
    if (process.env.GLOBAL_MONGO_URI) {
        // Use the globally started instance
        uri = process.env.GLOBAL_MONGO_URI;
    } else {
        mongod = await MongoMemoryReplSet.create({
            replSet: {
                name: 'rs0',
                count: 1,
                storageEngine: 'wiredTiger',
            },
        });
        uri = mongod.getUri();
    }

    // Disconnect if already connected to prevent connection leaks
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }

    await mongoose.connect(uri);

    // Increase transaction lock timeout from default (usually 5ms in some envs) to 3000ms
    try {
        await mongoose.connection.db.admin().command({
            setParameter: 1,
            maxTransactionLockRequestTimeoutMillis: 3000
        });
    } catch (err) {
        console.warn('Failed to set maxTransactionLockRequestTimeoutMillis:', err.message);
    }

    // Optimization 4: Skip index building if global runner already warmed them
    if (!process.env.GLOBAL_INDEXES_READY) {
        await Promise.all(mongoose.modelNames().map(modelName => mongoose.model(modelName).init()));
    }
};

/**
 * Drop database, close the connection and stop the server.
 */
module.exports.closeDatabase = async () => {
    if (mongoose.connection.readyState !== 0) {
        if (!process.env.GLOBAL_MONGO_URI) {
            await mongoose.connection.dropDatabase();
        }
        await mongoose.connection.close();
    }
    
    if (mongod && !process.env.GLOBAL_MONGO_URI) {
        await mongod.stop();
    }
};

/**
 * Remove all documents from all exported collections.
 */
module.exports.clearDatabase = async () => {
    if (mongoose.connection.readyState !== 0) {
        const collections = mongoose.connection.collections;
        for (const key in collections) {
            const collection = collections[key];
            await collection.deleteMany({});
        }
    }
};
