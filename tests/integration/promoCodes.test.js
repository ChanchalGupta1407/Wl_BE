const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const PromoCode = require('../../src/models/promoCodes');
const User = require('../../src/models/user');
const Entity = require('../../src/models/entity');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('PromoCodes API Integration Tests (In-Memory DB)', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'error';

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

    const USER_ID = new mongoose.Types.ObjectId();
    const ENTITY_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Promo User',
            email: 'promo@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1234567890'
        });

        await Entity.create({
            _id: ENTITY_ID,
            owner: USER_ID,
            name: 'Promo Entity',
            business_name: 'Biz Center',
            type: 'Cafe',
            address: new mongoose.Types.ObjectId(),
            city: 'Metro',
            state: 'State',
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });
    }

    await t.test('POST /api/createPromoCode - successful creation', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        const response = await request(app)
            .post('/api/createPromoCode')
            .set('Authorization', 'Bearer fake_token')
            .send({
                entity_id: ENTITY_ID.toString(),
                code: 'TEST20',
                discount_type: 'percentage',
                discount_value: 20,
                apply_to_bookings: true,
                valid_until: new Date(Date.now() + 86400000).toISOString()
            });

        if (response.status !== 201) console.error(response.body);

        assert.strictEqual(response.status, 201);
        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.code, 'TEST20');
        assert.strictEqual(response.body.data.discount_value, 20);

        // Verify DB
        const savedPromo = await PromoCode.findOne({ code: 'TEST20' });
        assert.ok(savedPromo);
        assert.strictEqual(savedPromo.entity_id.toString(), ENTITY_ID.toString());
    });

    await t.test('POST /api/validateForBooking - validates promo correctly', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        // Seed an active promo code
        await PromoCode.create({
            entity_id: ENTITY_ID,
            code: 'TEST20',
            is_active: true,
            apply_to_bookings: true,
            discount_type: 'percentage',
            discount_value: 20,
            valid_until: new Date(Date.now() + 86400000) // valid tomorrow
        });

        const response = await request(app)
            .post('/api/validateForBooking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                code: 'TEST20',
                user_id: USER_ID.toString(),
                entity_id: ENTITY_ID.toString()
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.discountInfo.discount_percentage, 20);
    });

    await t.test('POST /api/promo-codes/validateForBooking - validates promo correctly via namespaced route', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        await PromoCode.create({
            entity_id: ENTITY_ID,
            code: 'TEST20NS',
            is_active: true,
            apply_to_bookings: true,
            discount_type: 'percentage',
            discount_value: 20,
            valid_until: new Date(Date.now() + 86400000)
        });

        const response = await request(app)
            .post('/api/promo-codes/validateForBooking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                code: 'TEST20NS',
                user_id: USER_ID.toString(),
                entity_id: ENTITY_ID.toString()
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.discountInfo.discount_percentage, 20);
    });

    await t.test('POST /api/validateForBooking - rejects expired promo', async (t) => {
        await seedDatabase();

        t.mock.method(jwt, 'verify', () => ({
            user_id: USER_ID.toString(),
            role: 'professional',
            isOtpAuth: false
        }));

        await PromoCode.create({
            entity_id: ENTITY_ID,
            code: 'EXPIRED',
            is_active: true,
            apply_to_bookings: true,
            discount_type: 'percentage',
            discount_value: 20,
            valid_until: new Date(Date.now() - 86400000) // expired yesterday
        });

        const response = await request(app)
            .post('/api/validateForBooking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                code: 'EXPIRED',
                user_id: USER_ID.toString(),
                entity_id: ENTITY_ID.toString()
            })
            .expect(400);

        assert.strictEqual(response.body.success, false);
        assert.ok(response.body.message.includes('expired'));
    });
});
