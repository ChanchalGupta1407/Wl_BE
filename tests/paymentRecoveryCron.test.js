const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

process.env.RAZORPAY_KEY_ID = 'test_id';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';
process.env.ADMIN_ALERT_EMAIL = 'solutionsdeotech@gmail.com';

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
    t.mock.method(logger, 'info', () => { });
    t.mock.method(logger, 'warn', () => { });
    t.mock.method(logger, 'error', () => { });
    t.mock.method(emailService, 'sendEmail', async () => { });
    process.env.ADMIN_ALERT_EMAIL = 'solutionsdeotech@gmail.com';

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

    await t.test('runPaymentRecovery - recovers booking and applies promo code if valid', async (t) => {
        await seedDatabase();
        const PromoCode = require('../src/models/promoCodes');

        // Create a promo code
        await PromoCode.create({
            code: 'RECOVER10',
            discount_type: 'percentage',
            discount_value: 10,
            apply_to_bookings: true,
            is_active: true,
            is_global: true,
            special_promo_config: { one_time_per_user: true }
        });

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_promo_recovery',
            orderId: 'order_promo_recovery',
            amount: 1000,
            finalAmount: 900,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1,
                promo_code: 'RECOVER10'
            }
        });

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));

        const result = await runPaymentRecovery();

        assert.strictEqual(result.recovered, 1);
        
        // Verify Promo Usage
        const promo = await PromoCode.findOne({ code: 'RECOVER10' });
        assert.strictEqual(promo.current_uses, 1);
        assert.strictEqual(promo.used_by_users.length, 1);
        assert.strictEqual(promo.used_by_users[0].user_id.toString(), USER_ID.toString());

        // Verify Booking has promo
        const booking = await Booking.findOne({ user_id: USER_ID });
        assert.strictEqual(booking.promo_code, 'RECOVER10');
    });

    await t.test('runPaymentRecovery - recovers booking but skips promo if expired', async (t) => {
        await seedDatabase();
        const PromoCode = require('../src/models/promoCodes');

        // Create an expired promo code
        await PromoCode.create({
            code: 'EXPIRED10',
            discount_type: 'percentage',
            discount_value: 10,
            apply_to_bookings: true,
            is_active: true,
            is_global: true,
            valid_until: new Date(Date.now() - 10000)
        });

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_expired_promo',
            orderId: 'order_expired_promo',
            amount: 1000,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1,
                promo_code: 'EXPIRED10'
            }
        });

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));

        const result = await runPaymentRecovery();

        assert.strictEqual(result.recovered, 1);
        
        // Verify Promo was NOT used
        const promo = await PromoCode.findOne({ code: 'EXPIRED10' });
        assert.strictEqual(promo.current_uses, 0);

        // Verify Booking exists but no promo
        const booking = await Booking.findOne({ user_id: USER_ID });
        assert.ok(booking);
        assert.strictEqual(booking.promo_code, null);
    });

    await t.test('runPaymentRecovery - concurrency safety via processing_cron flag', async (t) => {
        await seedDatabase();

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_concurrency',
            orderId: 'order_concurrency',
            amount: 500,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1
            },
            processing_cron: true // Simulate another worker already picked this up
        });

        const result = await runPaymentRecovery();

        // Should skip it
        assert.strictEqual(result.recovered, 0);
        assert.strictEqual(result.skipped, 1);
    });

    await t.test('runPaymentRecovery - awards credit points on recovery', async (t) => {
        await seedDatabase();
        const CreditPoint = require('../src/models/creditpoint');

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_points_reward',
            orderId: 'order_points_reward',
            amount: 1000,
            finalAmount: 1000,
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 11 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1
            }
        });

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));

        await runPaymentRecovery();

        // Verify CreditPoint was created
        const points = await CreditPoint.findOne({ userId: USER_ID, source: 'BOOKING_PAYMENT' });
        assert.ok(points);
        assert.ok(points.points > 0);
        assert.strictEqual(points.remarks.includes('(recovered booking)'), true);
    });

    await t.test('runPaymentRecovery - sends admin alert on max retries', async (t) => {
        await seedDatabase();

        const transaction = await PaymentTransaction.create({
            user: USER_ID,
            status: 'payment_captured_booking_failed',
            paymentId: 'pay_max_retries',
            orderId: 'order_max_retries',
            amount: 500,
            recoveryAttempts: 2, // Threshold is MAX_RECOVERY_ATTEMPTS - 1 (3-1=2)
            bookingData: {
                entity_id: ENTITY_ID.toString(),
                booking_type: 'Day',
                booking_name: 'Individual',
                durationType: 'hourly',
                starts_at: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString(),
                ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
                table_no: [new mongoose.Types.ObjectId().toString()],
                no_of_guests: 1
            }
        });

        t.mock.method(razorpayService, 'fetchPayment', async () => ({ status: 'captured' }));
        
        // Mock emailService to check if alert sent
        const mockEmail = t.mock.method(emailService, 'sendEmail', async () => { });

        await runPaymentRecovery();

        // Check if sendEmail was called for the alert (adminEmail)
        // Note: The alert logic sends to process.env.ADMIN_ALERT_EMAIL or process.env.EMAIL_USER
        assert.ok(mockEmail.mock.callCount() >= 2); // 1 for booking confirmation, 1 for admin alert
    });
});

