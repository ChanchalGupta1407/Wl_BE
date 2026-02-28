const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const PromoCode = require('../../src/models/promoCodes');
const User = require('../../src/models/user');
const logger = require('../../src/utils/logger');
const app = require('../../src/app');

test('PromoCodes API Integration Tests', async (t) => {
    // We no longer need to mock console.log/error globally if we use the logger library
    // The logger is already configured for clean output in NODE_ENV=test
    logger.level = process.env.LOG_LEVEL || 'error';


    const mockUser = {
        _id: '111111111111111111111111',
        name: 'Test User',
        email: 'user@example.com',
        role: 'user'
    };

    t.mock.method(jwt, 'verify', () => ({
        user_id: '111111111111111111111111',
        role: 'user',
        isOtpAuth: false
    }));

    t.mock.method(User, 'findById', () => ({
        select: function () { return this; },
        populate: function () { return this; },
        lean: async function () { return mockUser; },
        session: async function () { return mockUser; },
        then: function (resolve) { return resolve(mockUser); }
    }));

    await t.test('POST /api/createPromoCode - successful creation', async (t) => {
        t.mock.method(PromoCode, 'create', async () => ({
            _id: 'promo_123',
            code: 'TEST20',
            discount_type: 'percentage',
            discount_value: 20
        }));

        const response = await request(app)
            .post('/api/createPromoCode')
            .set('Authorization', 'Bearer fake_token')
            .send({
                entity_id: 'entity_123',
                code: 'TEST20',
                discount_type: 'percentage',
                discount_value: 20
            })
            .expect(201);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.data.code, 'TEST20');
        assert.strictEqual(response.body.data.discount_value, 20);
    });

    await t.test('POST /api/validateForBooking - validates promo correctly', async (t) => {
        t.mock.method(PromoCode, 'findOne', () => ({
            _id: 'promo_123',
            code: 'TEST20',
            is_active: true,
            apply_to_bookings: true,
            discount_type: 'percentage',
            discount_value: 20,
            valid_until: new Date(Date.now() + 86400000) // valid tomorrow
        }));

        const response = await request(app)
            .post('/api/validateForBooking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                code: 'TEST20',
                user_id: '111111111111111111111111',
                entity_id: 'entity_123'
            })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.strictEqual(response.body.discountInfo.discount_percentage, 20);
    });

    await t.test('POST /api/validateForBooking - rejects expired promo', async (t) => {
        t.mock.method(PromoCode, 'findOne', () => ({
            _id: 'promo_123',
            code: 'TEST20',
            is_active: true,
            apply_to_bookings: true,
            discount_type: 'percentage',
            discount_value: 20,
            valid_until: new Date(Date.now() - 86400000) // expired yesterday
        }));

        const response = await request(app)
            .post('/api/validateForBooking')
            .set('Authorization', 'Bearer fake_token')
            .send({
                code: 'TEST20',
                user_id: '111111111111111111111111',
                entity_id: 'entity_123'
            })
            .expect(400);

        assert.strictEqual(response.body.success, false);
        assert.ok(response.body.message.includes('expired'));
    });
});
