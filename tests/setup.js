const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

// Set dummy values for all required env variables in tests
// process.env.WIFI_SECRET = 'test_wifi_secret_key_32_chars_long';
// process.env.JWT_SECRET = 'test_jwt_secret';
// process.env.REFRESH_TOKEN_SECRET = 'test_refresh_token_secret';
// process.env.AWS_REGION = 'ap-south-1';
// process.env.AWS_ACCESS_KEY_ID = 'test_aws_key';
// process.env.AWS_SECRET_ACCESS_KEY = 'test_aws_secret';
// process.env.EMAIL_USER = 'test@example.com';
// process.env.EMAIL_PASS = 'test_pass';

let mongod;

/**
 * Connect to the in-memory database.
 */
module.exports.connect = async () => {
    mongod = await MongoMemoryReplSet.create({
        replSet: {
            name: 'rs0',
            count: 1,
            storageEngine: 'wiredTiger',
        },
    });
    const uri = mongod.getUri();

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

    // Wait for all models to finish building indexes to avoid CatalogChange errors in transactions
    await Promise.all(mongoose.modelNames().map(modelName => mongoose.model(modelName).init()));
};

/**
 * Drop database, close the connection and stop the server.
 */
module.exports.closeDatabase = async () => {
    if (mongod) {
        await mongoose.connection.dropDatabase();
        await mongoose.connection.close();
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
