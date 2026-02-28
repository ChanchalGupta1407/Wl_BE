const test = require('node:test');
const assert = require('node:assert');

// Mock Razorpay ENV variables so require doesn't fail
process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const mongoose = require('mongoose');
const ActiveSubscription = require('../src/models/activeSubscription');
const Plan = require('../src/models/plan');
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const CreditPoint = require('../src/models/creditpoint');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runSubscriptionRecovery } = require('../src/cron/subscriptionRecoveryCron');

test('Subscription Recovery Cron Job tests', async (t) => {
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'warn', () => { });
    t.mock.method(logger, 'error', () => { });
    t.mock.method(emailService, 'sendEmail', async () => { });

    // Mock mongoose transaction
    const mockSession = {
        startTransaction: () => { },
        commitTransaction: async () => { },
        abortTransaction: async () => { },
        endSession: () => { }
    };
    t.mock.method(mongoose, 'startSession', async () => mockSession);

    await t.test('runSubscriptionRecovery - activates subscription if payment is captured (recurring)', async (t) => {
        const mockSave = t.mock.fn(async () => { });
        const mockUserSave = t.mock.fn(async () => { });

        const mockPlan = { _id: 'plan1', period: 'month', name: 'Monthly Plan', planPrice: 100 };
        const dummySub = {
            _id: 'sub1',
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_123',
            subscriberType: 'User',
            subscriber: 'user1',
            plan: mockPlan,
            recoveryAttempts: 0,
            save: mockSave
        };

        t.mock.method(ActiveSubscription, 'find', () => ({
            populate: () => ({
                populate: () => ({
                    limit: () => [dummySub]
                })
            })
        }));

        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'active',
            payment_id: 'pay_rzp_123'
        }));

        const mockUser = { _id: 'user1', save: mockUserSave };
        t.mock.method(mongoose.Model, 'findById', (id) => {
            return {
                session: () => mockUser
            }
        });

        const mockCreditCreate = t.mock.method(CreditPoint, 'create', async () => { });

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.recovered, 1);
        assert.strictEqual(dummySub.status, 'active');
        assert.strictEqual(dummySub.recoveryAttempts, 0);
        assert.ok(dummySub.paymentDetails);
        assert.strictEqual(dummySub.paymentDetails.paymentId, 'pay_rzp_123');

        assert.strictEqual(mockSave.mock.callCount(), 1);
        assert.strictEqual(mockUser.activeSubscription, 'sub1');
        assert.strictEqual(mockUserSave.mock.callCount(), 1);

        assert.strictEqual(mockCreditCreate.mock.callCount(), 1); // Credit points for monthly plan
    });

    await t.test('runSubscriptionRecovery - increments attempts if payment is not captured yet', async (t) => {
        const mockSave = t.mock.fn(async () => { });
        const dummySub = {
            _id: 'sub2',
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_456',
            recoveryAttempts: 0,
            createdAt: new Date(), // Just created, well within 24h
            save: mockSave
        };

        t.mock.method(ActiveSubscription, 'find', () => ({
            populate: () => ({
                populate: () => ({
                    limit: () => [dummySub]
                })
            })
        }));

        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'created' // Not active/authenticated
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.skipped, 1);
        assert.strictEqual(dummySub.recoveryAttempts, 1);
        assert.strictEqual(mockSave.mock.callCount(), 1);
    });

    await t.test('runSubscriptionRecovery - marks failed_payment if >24 hours stuck', async (t) => {
        const mockSave = t.mock.fn(async () => { });

        // 25 hours ago
        const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);
        const dummySub = {
            _id: 'sub3',
            status: 'pending_payment',
            paymentGatewaySubscriptionId: 'sub_rzp_789',
            recoveryAttempts: 0,
            createdAt: twentyFiveHoursAgo,
            save: mockSave
        };

        t.mock.method(ActiveSubscription, 'find', () => ({
            populate: () => ({
                populate: () => ({
                    limit: () => [dummySub]
                })
            })
        }));

        t.mock.method(razorpayService, 'fetchSubscription', async () => ({
            status: 'halted'
        }));

        const result = await runSubscriptionRecovery();

        assert.strictEqual(result.failed, 1);
        assert.strictEqual(dummySub.status, 'failed_payment');
        assert.strictEqual(dummySub.recoveryAttempts, 1);
        assert.strictEqual(mockSave.mock.callCount(), 1);
    });
});
