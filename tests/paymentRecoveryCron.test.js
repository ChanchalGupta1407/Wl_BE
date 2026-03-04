const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';

const PaymentTransaction = require('../src/models/paymentTransaction');
const Booking = require('../src/models/booking');
const User = require('../src/models/user');
const Entity = require('../src/models/entity');
const razorpayService = require('../src/services/razorpayService');
const emailService = require('../src/helper/emailService');
const logger = require('../src/utils/logger');
const { runPaymentRecovery } = require('../src/cron/paymentRecoveryCron');
const dbSetup = require('./setup');

test('Payment Recovery Cron Job tests (In-Memory DB)', async (t) => {
    logger.level = process.env.LOG_LEVEL || 'info';

    // Globally mock email service to avoid network reqs
    t.mock.method(emailService, 'sendEmail', async () => { });

    // Global setup for in-memory database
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
            name: 'Test Recovery User',
            email: 'recovery@example.com',
            password: 'hashedTestPswd123',
            role: 'professional',
            mobileNo: '1111111111'
        });

        await Entity.create({
            _id: ENTITY_ID,
            name: 'Recovery Entity',
            business_name: 'Rec Center',
            type: 'Cafe',
            address: new mongoose.Types.ObjectId(),
            city: 'Metro',
            state: 'State',
            owner: USER_ID,
            walletBalance: 0,
            location: { type: 'Point', coordinates: [77.123, 28.456] }
        });
    }

    await t.test('runPaymentRecovery - issues refund when booking creation fails due to conflict', async (t) => {
        await seedDatabase();

        // 1. Create a "failed" payment transaction that needs recovery
        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_rzp_txn1',
            orderId: 'order_1',
            amount: 1500,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1
            }
        });

        // 2. Create a conflicting booking occupying that exact time to force transaction recovery to abort/refund
        await Booking.create({
            entity_id: ENTITY_ID,
            user_id: new mongoose.Types.ObjectId(), // another user
            booking_type: 'Day',
            booking_name: 'Individual',
            durationType: 'hourly',
            starts_at: transaction.bookingData.starts_at,
            ends_at: transaction.bookingData.ends_at,
            table_no: transaction.bookingData.table_no,
            no_of_guests: 1,
            booking_status: 'CONFIRMED',
            total_price: 150,
            payment_id: 'pay_conflict'
        });

        // Mock Razorpay calls
        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));
        const mockRefund = t.mock.method(razorpayService, 'createRefund', async () => ({ id: 'rfnd_rzp_1' }));

        const result = await runPaymentRecovery();

        assert.strictEqual(result.refunded, 1, 'Should have refunded 1 transaction');

        // Assert transaction state was correctly updated
        const updatedTx = await PaymentTransaction.findById(transaction._id);
        assert.strictEqual(updatedTx.status, 'refunded');
        assert.strictEqual(updatedTx.refundId, 'rfnd_rzp_1');
        assert.strictEqual(mockRefund.mock.callCount(), 1);

        // Assert no new booking was created for our test user
        const bookings = await Booking.find({ user_id: USER_ID });
        assert.strictEqual(bookings.length, 0);
    });

    await t.test('runPaymentRecovery - recovers booking if payment captured and no conflict exists', async (t) => {
        await seedDatabase();

        const sixteenMinAgo = new Date(Date.now() - 16 * 60 * 1000);

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'pending', // A pending transaction where webhook was missed but payment actually succeeded
            paymentId: 'pay_rzp_txn2',
            orderId: 'order_2',
            amount: 500,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day', // Required enum for model validation
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1
            },
            createdAt: sixteenMinAgo
        });

        // Mock Razorpay to say payment indeed succeeded
        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));

        const result = await runPaymentRecovery();

        assert.strictEqual(result.recovered, 1, 'Should have recovered 1 transaction');

        // Validate transaction status updated
        const updatedTx = await PaymentTransaction.findById(transaction._id);
        assert.strictEqual(updatedTx.status, 'completed');
        assert.ok(updatedTx.bookingId); // Linked effectively

        // Validate booking actually created by cron
        const recoveredBooking = await Booking.findById(updatedTx.bookingId);
        assert.ok(recoveredBooking);
        assert.strictEqual(recoveredBooking.user_id.toString(), USER_ID.toString());
        assert.strictEqual(recoveredBooking.booking_status, 'CONFIRMED');
    });
});
