const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const { deductCreditPointsFIFO } = require('../src/helper/creditPointHelpers');
const CreditPoint = require('../src/models/creditpoint');
const ErrorHandler = require('../src/utils/errorHandler');

test('Credit Point Helpers tests', async (t) => {
    // Mock the Mongoose operations
    const mockSave = t.mock.fn(async () => { });
    const mockCreate = t.mock.fn(async () => { });

    t.mock.method(CreditPoint, 'create', mockCreate);

    await t.test('deductCreditPointsFIFO - returns 0 if pointsToDeduct <= 0', async () => {
        const result = await deductCreditPointsFIFO('user1', 0, 'ref1', 'Booking');
        assert.strictEqual(result, 0);
    });

    await t.test('deductCreditPointsFIFO - throws if no active credits available', async () => {
        t.mock.method(CreditPoint, 'find', () => ({
            sort: () => ({
                session: async () => []
            })
        }));

        await assert.rejects(
            deductCreditPointsFIFO('user1', 100, 'ref1', 'Booking', {}),
            (err) => err instanceof ErrorHandler && err.statusCode === 400 && err.message.includes('No credit points available')
        );
    });

    await t.test('deductCreditPointsFIFO - deducts correctly from single entry', async () => {
        const entry = {
            _id: 'entry1',
            points: 200,
            redeemedPoints: 0,
            redemptions: [],
            save: mockSave
        };

        t.mock.method(CreditPoint, 'find', () => ({
            sort: () => ({
                session: async () => [entry]
            })
        }));

        mockSave.mock.resetCalls();
        mockCreate.mock.resetCalls();

        const result = await deductCreditPointsFIFO('user1', 150, 'ref1', 'Booking', {});

        assert.strictEqual(result, 150);
        assert.strictEqual(entry.redeemedPoints, 150);
        assert.strictEqual(entry.redemptions.length, 1);
        assert.strictEqual(entry.redemptions[0].points, 150);
        assert.strictEqual(entry.status, undefined); // Should not be 'REDEEMED' yet
        assert.strictEqual(mockSave.mock.callCount(), 1);
        assert.strictEqual(mockCreate.mock.callCount(), 1);
    });

    await t.test('deductCreditPointsFIFO - deducts across multiple entries', async () => {
        const entry1 = {
            _id: 'entry1',
            points: 100,
            redeemedPoints: 0,
            redemptions: [],
            save: mockSave
        };
        const entry2 = {
            _id: 'entry2',
            points: 150,
            redeemedPoints: 0,
            redemptions: [],
            save: mockSave
        };

        t.mock.method(CreditPoint, 'find', () => ({
            sort: () => ({
                session: async () => [entry1, entry2]
            })
        }));

        mockSave.mock.resetCalls();
        mockCreate.mock.resetCalls();

        const result = await deductCreditPointsFIFO('user1', 200, 'ref1', 'Booking', {});

        assert.strictEqual(result, 200);

        assert.strictEqual(entry1.redeemedPoints, 100);
        assert.strictEqual(entry1.status, 'REDEEMED'); // Fully used

        assert.strictEqual(entry2.redeemedPoints, 100);
        assert.strictEqual(entry2.status, undefined); // Partially used

        assert.strictEqual(mockSave.mock.callCount(), 2);
        assert.strictEqual(mockCreate.mock.callCount(), 1);
    });

    await t.test('deductCreditPointsFIFO - throws if points are insufficient after checking all entries', async () => {
        const entry1 = {
            _id: 'entry1',
            points: 100,
            redeemedPoints: 0,
            redemptions: [],
            save: mockSave
        };

        t.mock.method(CreditPoint, 'find', () => ({
            sort: () => ({
                session: async () => [entry1]
            })
        }));

        await assert.rejects(
            deductCreditPointsFIFO('user1', 500, 'ref1', 'Booking', {}),
            (err) => err instanceof ErrorHandler && err.statusCode === 400 && err.message.includes('Insufficient points')
        );

        assert.strictEqual(entry1.redeemedPoints, 100);
    });
});
