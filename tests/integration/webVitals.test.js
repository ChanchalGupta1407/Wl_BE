const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const FrontendMetric = require('../../src/models/frontendMetric');
const User = require('../../src/models/user');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('WebVitals and Performance Admin API Integration Tests (In-Memory DB)', async (t) => {
  // Global setup for the test suite
  t.before(async () => {
    await dbSetup.connect();
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  const ADMIN_ID = new mongoose.Types.ObjectId();
  const USER_ID = new mongoose.Types.ObjectId();

  async function seedAdminUser() {
    await User.create({
      _id: ADMIN_ID,
      name: 'Admin User',
      email: 'admin@workleisure.in',
      password: 'hashedTestPswd123',
      role: 'admin',
      mobileNo: '1111111111',
    });
  }

  await t.test('POST /api/metrics/web-vitals - successfully logs metrics including screenWidth and pageLoadId', async (t) => {
    const payload = [
      {
        name: 'LCP',
        value: 1200,
        rating: 'good',
        path: '/workspace',
        pageLoadId: 'load-id-123',
        screenWidth: 1920,
        screenHeight: 1080,
        deviceMemory: 8,
        hardwareConcurrency: 4,
        effectiveType: '4g',
        downlink: 10,
        rtt: 50,
        targetElement: 'div.hero',
      }
    ];

    const response = await request(app)
      .post('/api/metrics/web-vitals')
      .send(payload)
      .expect(202);

    assert.strictEqual(response.body.success, true);
    assert.strictEqual(response.body.message, 'Metrics logged successfully');

    // Wait a short moment or query DB since it's fire-and-forget (insertMany.catch)
    let saved = [];
    for (let i = 0; i < 10; i++) {
      saved = await FrontendMetric.find({});
      if (saved.length > 0) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    assert.strictEqual(saved.length, 1);
    assert.strictEqual(saved[0].name, 'LCP');
    assert.strictEqual(saved[0].value, 1200);
    assert.strictEqual(saved[0].rating, 'good');
    assert.strictEqual(saved[0].path, '/workspace');
    assert.strictEqual(saved[0].pageLoadId, 'load-id-123');
    assert.strictEqual(saved[0].screenWidth, 1920);
    assert.strictEqual(saved[0].screenHeight, 1080);
    assert.strictEqual(saved[0].deviceMemory, 8);
    assert.strictEqual(saved[0].hardwareConcurrency, 4);
    assert.strictEqual(saved[0].effectiveType, '4g');
    assert.strictEqual(saved[0].downlink, 10);
    assert.strictEqual(saved[0].rtt, 50);
    assert.strictEqual(saved[0].targetElement, 'div.hero');
  });

  await t.test('DELETE /api/admin/performance/web-vitals/clear - successfully clears metrics', async (t) => {
    // Mock admin authorization
    t.mock.method(jwt, 'verify', () => ({
      user_id: ADMIN_ID.toString(),
      role: 'admin',
      isOtpAuth: false,
    }));

    await seedAdminUser();

    // Create a metric point
    await FrontendMetric.create({
      name: 'LCP',
      value: 1500,
      rating: 'good',
      path: '/workspace',
      pageLoadId: 'load-id-456',
      screenWidth: 1440,
      screenHeight: 900,
    });

    const checkCountBefore = await FrontendMetric.countDocuments({});
    assert.strictEqual(checkCountBefore, 1);

    // Call clear endpoint with clearAll
    const response = await request(app)
      .delete('/api/admin/performance/web-vitals/clear')
      .set('Authorization', 'Bearer fake_admin_token')
      .send({ clearAll: true })
      .expect(200);

    assert.strictEqual(response.body.success, true);
    assert.strictEqual(response.body.message, 'All metrics cleared successfully');

    const checkCountAfter = await FrontendMetric.countDocuments({});
    assert.strictEqual(checkCountAfter, 0);
  });
});
