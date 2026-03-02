const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const WalletTransaction = require('../src/models/walletTransaction');
const Entity = require('../src/models/entity');
const User = require('../src/models/user');
const CreditPoint = require('../src/models/creditpoint');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runWalletTransactionExpiry } = require('../src/cron/walletTransactionExpiryCron');
const dbSetup = require('./setup');

test('Wallet Transaction Expiry Cron Job tests (In-Memory DB)', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'info';
    t.mock.method(emailService, 'sendEmail', async () => { });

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
    const ENTITY_MANAGER_ID = new mongoose.Types.ObjectId();
    const ENTITY_ID = new mongoose.Types.ObjectId();

    async function seedDatabase() {
        await User.create({
            _id: USER_ID,
            name: 'Test Consumer',
            email: 'consumer@example.com',
            role: 'professional',
            mobileNo: '1111111111'
        });

        await User.create({
            _id: ENTITY_MANAGER_ID,
            name: 'Entity Mgr',
            email: 'manager@example.com',
            role: 'entity_manager',
            mobileNo: '2222222222'
        });

        await Entity.create({
            _id: ENTITY_ID,
            owner: ENTITY_MANAGER_ID,
            name: 'Test Entity Base',
            business_name: 'Biz Center',
            type: 'Cafe',
            address: '123 St',
            city: 'Metro',
            state: 'State',
            walletBalance: 0 // Will increment if test succeeds
        });
    }

    await t.test('runWalletTransactionExpiry - completes stuck transaction if payment captured', async (t) => {
        await seedDatabase();

        // 1. A purchase that stalled in server, but was captured in Razorpay
        const transaction = await WalletTransaction.create({
            status: 'pending',
            transaction_type: 'purchase',
            amount: 500,
            orderId: 'order_rzp_1',
            professionalId: USER_ID,
            related_entity: ENTITY_ID,
            recoveryAttempts: 0
        });

        // 2. Razorpay returns captured!
        t.mock.method(razorpayService.razorpay.orders, 'fetchPayments', async () => ({
            items: [{ status: 'captured', amount: 50000, id: 'pay_rzp_1' }] // amount is in paise (500 INR = 50000)
        }));

        const result = await runWalletTransactionExpiry();

        assert.strictEqual(result.completed, 1);

        const updatedTx = await WalletTransaction.findById(transaction._id);
        assert.strictEqual(updatedTx.status, 'completed');
        assert.strictEqual(updatedTx.paymentId, 'pay_rzp_1');

        // Verify Entity Wallet got funds
        const updatedEntity = await Entity.findById(ENTITY_ID);
        assert.strictEqual(updatedEntity.walletBalance, 500); // 1 transaction of 500

        // Verify User got credit points for purchase
        const awardedPoints = await CreditPoint.find({ user: USER_ID, entity: ENTITY_ID });
        assert.ok(awardedPoints.length > 0);
        assert.strictEqual(awardedPoints.reduce((acc, cr) => acc + cr.points, 0), 500); // Usually 1:1, depends on pricing
    });

    await t.test('runWalletTransactionExpiry - issues refund if completion fails/maxes out', async (t) => {
        await seedDatabase();

        // Transaction failing > 24 hours
        const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);

        const transaction = await WalletTransaction.create({
            status: 'pending',
            transaction_type: 'purchase', // Must be purchase for refunding logic
            amount: 500,
            orderId: 'order_rzp_2',
            professionalId: USER_ID,
            related_entity: ENTITY_ID,
            recoveryAttempts: 0,
            createdAt: twentyFiveHoursAgo
        });

        // Let's pretend it was captured, but cron determines it's too old/exceeded retries, or Entity is suddenly gone?
        // Let's mock Razorpay to say 'captured' (so it tries to fulfill)
        t.mock.method(razorpayService.razorpay.orders, 'fetchPayments', async () => ({
            items: [{ status: 'captured', amount: 50000, id: 'pay_rzp_2' }]
        }));

        // Force an error during the fulfillment db transaction, to trigger the 'catch' rollback logic of returning a refund
        t.mock.method(Entity, 'findById', () => ({
            session: async () => { throw new Error('Simulated atomic failure'); }
        }));

        const mockRefund = t.mock.method(razorpayService.razorpay.payments, 'refund', async () => ({ id: 'rfnd_1' }));

        const result = await runWalletTransactionExpiry();

        assert.strictEqual(result.refunded, 1);

        const reversedTx = await WalletTransaction.findById(transaction._id);
        assert.strictEqual(reversedTx.status, 'reversed');
        assert.strictEqual(reversedTx.refundId, 'rfnd_1');

        assert.strictEqual(mockRefund.mock.callCount(), 1);

        // Ensure entity was NOT funded
        t.mock.restoreAll(); // Clear mocks for direct DB access

        const pristineEntity = await Entity.findById(ENTITY_ID);
        assert.strictEqual(pristineEntity.walletBalance, 0);
    });
});
