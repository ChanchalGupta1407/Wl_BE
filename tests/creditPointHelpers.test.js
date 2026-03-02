const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const { deductCreditPointsFIFO } = require('../src/helper/creditPointHelpers');
const CreditPoint = require('../src/models/creditpoint');
const ErrorHandler = require('../src/utils/errorHandler');
const dbSetup = require('./setup');

test('Credit Point Helpers tests (Real DB)', async (t) => {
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
    const REF_ID = new mongoose.Types.ObjectId();

    await t.test('deductCreditPointsFIFO - returns 0 if pointsToDeduct <= 0', async () => {
        const result = await deductCreditPointsFIFO(USER_ID, 0, REF_ID, 'Booking');
        assert.strictEqual(result, 0);
    });

    await t.test('deductCreditPointsFIFO - throws if no active credits available', async () => {
        const session = await mongoose.startSession();
        await assert.rejects(
            deductCreditPointsFIFO(USER_ID, 100, REF_ID, 'Booking', session),
            (err) => err instanceof ErrorHandler && err.statusCode === 400 && err.message.includes('No credit points available')
        );
        await session.endSession();
    });

    await t.test('deductCreditPointsFIFO - deducts correctly from single entry', async () => {
        const session = await mongoose.startSession();
        session.startTransaction();

        await CreditPoint.create([{
            userId: USER_ID,
            points: 200,
            amount: 200,
            status: 'ACTIVE',
            expiryDate: new Date(Date.now() + 86400000) // tomorrow
        }], { session });

        const result = await deductCreditPointsFIFO(USER_ID, 150, REF_ID, 'Booking', session);

        assert.strictEqual(result, 150);
        
        const entry = await CreditPoint.findOne({ userId: USER_ID, points: 200 }).session(session);
        assert.strictEqual(entry.redeemedPoints, 150);
        assert.strictEqual(entry.redemptions.length, 1);
        assert.strictEqual(entry.redemptions[0].points, 150);
        assert.strictEqual(entry.status, 'ACTIVE');

        // Check the negative log entry
        const logEntry = await CreditPoint.findOne({ userId: USER_ID, points: -150 }).session(session);
        assert.ok(logEntry);
        assert.strictEqual(logEntry.status, 'REDEEMED');

        await session.commitTransaction();
        await session.endSession();
    });

    await t.test('deductCreditPointsFIFO - deducts across multiple entries (FIFO)', async () => {
        const session = await mongoose.startSession();
        session.startTransaction();

        // Entry 1: Expires sooner
        await CreditPoint.create([{
            userId: USER_ID,
            points: 100,
            amount: 100,
            status: 'ACTIVE',
            expiryDate: new Date(Date.now() + 86400000), // 1 day
            createdAt: new Date(Date.now() - 1000)
        }], { session });

        // Entry 2: Expires later
        await CreditPoint.create([{
            userId: USER_ID,
            points: 150,
            amount: 150,
            status: 'ACTIVE',
            expiryDate: new Date(Date.now() + 172800000) // 2 days
        }], { session });

        const result = await deductCreditPointsFIFO(USER_ID, 200, REF_ID, 'Booking', session);

        assert.strictEqual(result, 200);

        const e1 = await CreditPoint.findOne({ points: 100 }).session(session);
        assert.strictEqual(e1.redeemedPoints, 100);
        assert.strictEqual(e1.status, 'REDEEMED');

        const e2 = await CreditPoint.findOne({ points: 150 }).session(session);
        assert.strictEqual(e2.redeemedPoints, 100);
        assert.strictEqual(e2.status, 'ACTIVE');

        await session.commitTransaction();
        await session.endSession();
    });

    await t.test('deductCreditPointsFIFO - throws if points are insufficient', async () => {
        const session = await mongoose.startSession();
        session.startTransaction();

        await CreditPoint.create([{
            userId: USER_ID,
            points: 100,
            amount: 100,
            status: 'ACTIVE',
            expiryDate: new Date(Date.now() + 86400000)
        }], { session });

        await assert.rejects(
            deductCreditPointsFIFO(USER_ID, 500, REF_ID, 'Booking', session),
            (err) => err instanceof ErrorHandler && err.statusCode === 400 && err.message.includes('Insufficient points')
        );

        await session.abortTransaction();
        await session.endSession();
    });

    await t.test('deductCreditPointsFIFO - ignores expired points', async () => {
        const session = await mongoose.startSession();
        session.startTransaction();

        // Expired entry
        await CreditPoint.create([{
            userId: USER_ID,
            points: 1000,
            amount: 1000,
            status: 'ACTIVE',
            expiryDate: new Date(Date.now() - 1000) // 1 second ago
        }], { session });

        await assert.rejects(
            deductCreditPointsFIFO(USER_ID, 100, REF_ID, 'Booking', session),
            (err) => err instanceof ErrorHandler && err.statusCode === 400 && err.message.includes('No credit points available')
        );

        await session.abortTransaction();
        await session.endSession();
    });
});