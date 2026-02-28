const test = require('node:test');
const assert = require('node:assert');

// Mock Razorpay ENV variables so require doesn't fail
process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const mongoose = require('mongoose');
const WalletTransaction = require('../src/models/walletTransaction');
const Entity = require('../src/models/entity');
const User = require('../src/models/user');
const CreditPoint = require('../src/models/creditpoint');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runWalletTransactionExpiry } = require('../src/cron/walletTransactionExpiryCron');

test('Wallet Transaction Expiry Cron Job tests', async (t) => {
    // Standardize logging for tests - use the real logger with a configurable level
    logger.level = process.env.LOG_LEVEL || 'info';
    t.mock.method(emailService, 'sendEmail', async () => { });

    // Mock mongoose transaction
    const mockSession = {
        startTransaction: () => { },
        commitTransaction: async () => { },
        abortTransaction: async () => { },
        endSession: () => { }
    };
    t.mock.method(mongoose, 'startSession', async () => mockSession);

    await t.test('runWalletTransactionExpiry - completes stuck transaction if payment captured', async (t) => {
        const mockSave = t.mock.fn(async () => { });
        const mockEntitySave = t.mock.fn(async () => { });

        const mockPopulate = t.mock.fn(async function () {
            this.entityId = { _id: '333333333333333333333333', name: 'Test Entity', owner: '444444444444444444444444' };
            return this;
        });
        const dummyTransaction = {
            _id: '111111111111111111111111',
            status: 'pending',
            type: 'purchase',
            orderId: 'order_rzp_1',
            professionalId: { _id: '222222222222222222222222', email: 'user@test.com' },
            entityId: '333333333333333333333333',
            save: mockSave,
            populate: mockPopulate,
            get: function (key) { return this[key]; },
            set: function (key, val) { this[key] = val; }
        };

        t.mock.method(WalletTransaction, 'find', () => ({
            populate: () => [dummyTransaction]
        }));

        // Mock Razorpay API
        t.mock.method(razorpayService.razorpay.orders, 'fetchPayments', async () => ({
            items: [{ status: 'captured', amount: 50000, id: 'pay_rzp_1' }] // 500 INR
        }));

        t.mock.method(Entity, 'findById', () => ({
            session: async () => ({
                _id: '333333333333333333333333',
                walletBalance: 0,
                save: mockEntitySave,
                owner: '444444444444444444444444'
            }),
            select: async () => ({ name: 'Test Entity' }) // Mocking select('name') used in email
        }));

        t.mock.method(Entity, 'findByIdAndUpdate', async () => ({}));

        t.mock.method(User, 'findById', () => ({
            session: async () => ({
                _id: '222222222222222222222222',
                email: 'user@test.com',
                name: 'Test User'
            })
        }));

        const mockCreditCreate = t.mock.method(CreditPoint, 'create', async () => { });

        const result = await runWalletTransactionExpiry();

        assert.strictEqual(result.completed, 1);
        assert.strictEqual(dummyTransaction.status, 'completed');
        assert.strictEqual(mockSave.mock.callCount(), 1);
        assert.strictEqual(mockCreditCreate.mock.callCount(), 1);
    });

    await t.test('runWalletTransactionExpiry - issues refund if completion fails (e.g. max attempts)', async (t) => {
        const mockSave = t.mock.fn(async () => { });

        const mockPopulate = t.mock.fn(async function () {
            this.entityId = { _id: '777777777777777777777777', name: 'Test Entity 2', owner: '888888888888888888888888' };
            return this;
        });
        const dummyTransaction = {
            _id: '555555555555555555555555',
            status: 'pending',
            type: 'purchase',
            orderId: 'order_rzp_2',
            professionalId: { _id: '666666666666666666666666', email: 'user@test.com' },
            entityId: '777777777777777777777777',
            recoveryAttempts: 0,
            save: mockSave,
            populate: mockPopulate,
            get: function (key) { return this[key]; },
            set: function (key, val) { this[key] = val; }
        };

        t.mock.method(WalletTransaction, 'find', () => ({
            populate: () => [dummyTransaction]
        }));

        t.mock.method(razorpayService.razorpay.orders, 'fetchPayments', async () => ({
            items: [{ status: 'captured', amount: 50000, id: 'pay_rzp_2' }]
        }));

        // Simulate Entity findById throw explicitly to cause failure -> fallback to refund
        t.mock.method(Entity, 'findById', () => ({
            session: async () => { throw new Error('Database Error'); }
        }));

        const mockRefund = t.mock.method(razorpayService.razorpay.payments, 'refund', async () => ({ id: 'rfnd_1' }));

        const result = await runWalletTransactionExpiry();

        assert.strictEqual(result.refunded, 1);
        assert.strictEqual(dummyTransaction.status, 'reversed'); // Status on fallback to refund
        assert.strictEqual(mockRefund.mock.callCount(), 1);
        assert.strictEqual(mockSave.mock.callCount(), 1);
    });
});
