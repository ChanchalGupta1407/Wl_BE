const test = require('node:test');
const assert = require('node:assert');

// Mock Razorpay ENV variables so require doesn't fail
process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const mongoose = require('mongoose');
const PaymentTransaction = require('../src/models/paymentTransaction');
const Booking = require('../src/models/booking');
const CreditPoint = require('../src/models/creditpoint');
const PromoCode = require('../src/models/promoCodes');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runPaymentRecovery } = require('../src/cron/paymentRecoveryCron');

test('Payment Recovery Cron Job tests', async (t) => {
    // Standardize logging for tests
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

    // Mock Booking query session
    t.mock.method(mongoose.Model, 'findOne', () => ({
        session: async () => null // Means no conflicting bookings or no promo codes
    }));

    await t.test('runPaymentRecovery - issues refund when booking creation fails (conflicting booking)', async (t) => {
        const mockSave = t.mock.fn(async () => { });
        const dummyTransaction = {
            _id: '111111111111111111111111',
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_rzp_txn1',
            user: '222222222222222222222222',
            amount: 1500,
            bookingData: {
                entity_id: '333333333333333333333333',
                starts_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                table_no: ['444444444444444444444444']
            },
            save: mockSave
        };

        t.mock.method(PaymentTransaction, 'find', () => ({
            limit: () => [dummyTransaction]
        }));

        t.mock.method(razorpayService, 'fetchPayment', async () => ({
            status: 'captured'
        }));

        // Mock conflicting booking exception
        t.mock.method(Booking, 'findOne', () => ({
            session: async () => ({ _id: 'conflicting1' }) // Conflict!
        }));

        const mockRefund = t.mock.method(razorpayService, 'createRefund', async () => ({
            id: 'rfnd_rzp_1'
        }));

        const result = await runPaymentRecovery();

        assert.strictEqual(result.refunded, 1);
        assert.strictEqual(dummyTransaction.status, 'refunded');
        assert.strictEqual(dummyTransaction.refundId, 'rfnd_rzp_1');
        assert.strictEqual(mockRefund.mock.callCount(), 1);
        assert.strictEqual(mockSave.mock.callCount(), 1);
    });

    await t.test('runPaymentRecovery - recovers booking if payment is captured and no conflict', async (t) => {
        const mockSave = t.mock.fn(async () => { });
        const mockBookingSave = t.mock.fn(async () => { });

        // Overwrite Booking mock constructor for creation
        const originalBooking = Booking;
        t.mock.method(mongoose, 'model', () => {
            return function (doc) {
                return { ...doc, _id: 'new_booking_1', save: mockBookingSave };
            }
        });

        const dummyTransaction2 = {
            _id: '555555555555555555555555',
            status: 'pending',
            paymentId: 'pay_rzp_txn2',
            user: '666666666666666666666666',
            amount: 500,
            bookingData: {
                entity_id: '777777777777777777777777',
                booking_type: 'Day',
                starts_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                table_no: ['888888888888888888888888']
            },
            save: mockSave
        };

        t.mock.method(PaymentTransaction, 'find', () => ({
            limit: () => [dummyTransaction2]
        }));

        t.mock.method(razorpayService, 'fetchPayment', async () => ({
            status: 'captured'
        }));

        // Clear findOne to return null (no conflict)
        t.mock.method(Booking, 'findOne', () => ({
            session: async () => null
        }));

        // Replace booking creation constructor using object properties
        const mockCreditCreate = t.mock.method(CreditPoint, 'create', async () => { });

        // We can't easily mock `new Booking()` gracefully using node:test without monkeypatching module imports deeply
        // However, instead of asserting the deeply internal side effect `newBooking.save()`, 
        // we can assert the final consequence -- transaction.status = 'completed' and bookingId is set.

        // Let mongoose try to `new Booking()`. Let's mock the prototype save
        t.mock.method(Booking.prototype, 'save', async function () { this._id = 'mockbookingid'; });

        const result = await runPaymentRecovery();

        assert.strictEqual(result.recovered, 1);
        assert.strictEqual(dummyTransaction2.status, 'completed');
        assert.ok(dummyTransaction2.bookingId); // ObjectId is auto-generated by Mongoose
        assert.strictEqual(mockSave.mock.callCount(), 1);
    });
});
