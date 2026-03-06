const test = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const PaymentTransaction = require('../../src/models/paymentTransaction');
const WalletTransaction = require('../../src/models/walletTransaction');
const User = require('../../src/models/user');
const razorpayService = require('../../src/services/razorpayService');

const logger = require('../../src/utils/logger');
const app = require('../../src/app');
const dbSetup = require('../setup');

test('Admin Transaction API Integration Tests (In-Memory DB)', async (t) => {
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

    const ADMIN_ID = new mongoose.Types.ObjectId();
    const USER_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: ADMIN_ID,
            name: 'Admin User',
            email: 'admin@workleisure.in',
            password: 'hashedTestPswd123',
            role: 'admin',
            mobileNo: '1111111111'
        });

        await User.create({
            _id: USER_ID,
            name: 'Regular User',
            email: 'user@workleisure.in',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '2222222222'
        });
    }

    await t.test('GET /api/admin/transactions/payments - fetches all payments', async (t) => {
        // Mock authorization
        t.mock.method(jwt, 'verify', () => ({
            user_id: ADMIN_ID.toString(),
            role: 'admin',
            isOtpAuth: false
        }));

        await seedDatabase();

        // Seed some payment transactions
        await PaymentTransaction.create([
            {
                user: USER_ID,
                paymentId: 'pay_1',
                orderId: 'order_1',
                amount: 1000,
                finalAmount: 1000,
                status: 'completed'
            },
            {
                user: USER_ID,
                paymentId: 'pay_2',
                orderId: 'order_2',
                amount: 2000,
                finalAmount: 2000,
                status: 'pending'
            }
        ]);

        const response = await request(app)
            .get('/api/admin/transactions/payments')
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(Array.isArray(response.body.data));
        assert.strictEqual(response.body.data.length, 2);
        // Ensure populate triggers correctly for user lookup
        assert.ok(response.body.data[0].user.name);
    });

    await t.test('POST /api/admin/transactions/payments/:id/refund - issues refund', async (t) => {
        t.mock.method(jwt, 'verify', () => ({
            user_id: ADMIN_ID.toString(),
            role: 'admin',
            isOtpAuth: false
        }));

        await seedDatabase();

        const tx = await PaymentTransaction.create({
            user: USER_ID,
            paymentId: 'pay_refund_me',
            orderId: 'order_3',
            amount: 500,
            finalAmount: 500,
            status: 'completed'
        });

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));
        t.mock.method(razorpayService, 'createRefund', async () => ({ id: 'rfnd_123' }));

        const response = await request(app)
            .post(`/api/admin/transactions/payments/${tx._id}/refund`)
            .set('Authorization', 'Bearer fake_admin_token')
            .send({ reason: 'Customer requested' })
            .expect(200);

        assert.strictEqual(response.body.success, true);
        assert.ok(response.body.message.includes('successfully'));
        assert.strictEqual(response.body.data.refundId, 'rfnd_123');

        // Verify status in Database
        const updatedTx = await PaymentTransaction.findById(tx._id);
        assert.strictEqual(updatedTx.status, 'refunded');
    });

    await t.test('GET /api/admin/transactions/stats - returns summary stats', async (t) => {
        t.mock.method(jwt, 'verify', () => ({
            user_id: ADMIN_ID.toString(),
            role: 'admin',
            isOtpAuth: false
        }));

        await seedDatabase();

        await PaymentTransaction.create([
            { user: USER_ID, paymentId: 'p1', orderId: 'o1', amount: 500, finalAmount: 500, status: 'completed' },
            { user: USER_ID, paymentId: 'p2', orderId: 'o2', amount: 1500, finalAmount: 1500, status: 'completed' }
        ]);

        await WalletTransaction.create([
            { 
                professionalId: USER_ID, 
                entityId: new mongoose.Types.ObjectId(), 
                amount: 200, 
                type: 'purchase', 
                status: 'completed' 
            }
        ]);

        const response = await request(app)
            .get('/api/admin/transactions/stats')
            .set('Authorization', 'Bearer fake_admin_token')
            .expect(200);

        assert.strictEqual(response.body.success, true);

        // Assert aggregations worked correctly through mongoose
        assert.ok(response.body.data.payments.completed);
        assert.strictEqual(response.body.data.payments.completed.count, 2);
        assert.strictEqual(response.body.data.payments.completed.totalAmount, 2000);

        assert.ok(response.body.data.wallet.completed);
        assert.strictEqual(response.body.data.wallet.completed.count, 1);
        assert.strictEqual(response.body.data.wallet.completed.totalAmount, 200);
    });
});
