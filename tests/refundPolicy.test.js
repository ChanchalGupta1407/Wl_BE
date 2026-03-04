const test = require('node:test');
const assert = require('node:assert');
const { getRefundPercentage, getCreditRefundAmount, REFUND_POLICY } = require('../src/config/refundPolicy');

test('Refund Policy tests', async (t) => {
    // Mock current date to a fixed point for deterministic testing
    const CURRENT_TIME = new Date('2024-06-01T12:00:00.000Z');

    // Override global Date for the scope of these tests to simulate 'now'
    const OriginalDate = global.Date;
    global.Date = class extends OriginalDate {
        constructor(...args) {
            if (args.length === 0) return new OriginalDate(CURRENT_TIME);
            return new OriginalDate(...args);
        }
    };

    await t.test('getRefundPercentage - 24+ hours before (100% refund)', () => {
        // 25 hours from now
        const bookingStart = new Date(CURRENT_TIME.getTime() + (25 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 100);
        assert.strictEqual(result.hoursBefore, 25);
    });

    await t.test('getRefundPercentage - 12-24 hours before (75% refund)', () => {
        // 15 hours from now
        const bookingStart = new Date(CURRENT_TIME.getTime() + (15 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 75);
        assert.strictEqual(result.hoursBefore, 15);
    });

    await t.test('getRefundPercentage - 6-12 hours before (50% refund)', () => {
        // 10 hours from now
        const bookingStart = new Date(CURRENT_TIME.getTime() + (10 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 50);
        assert.strictEqual(result.hoursBefore, 10);
    });

    await t.test('getRefundPercentage - 2-6 hours before (25% refund)', () => {
        // 4 hours from now
        const bookingStart = new Date(CURRENT_TIME.getTime() + (4 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 25);
        assert.strictEqual(result.hoursBefore, 4);
    });

    await t.test('getRefundPercentage - <2 hours before (0% refund)', () => {
        // 1 hour from now
        const bookingStart = new Date(CURRENT_TIME.getTime() + (1 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 0);
        assert.strictEqual(result.hoursBefore, 1);
    });

    await t.test('getRefundPercentage - already started/passed (0% refund)', () => {
        // 1 hour ago
        const bookingStart = new Date(CURRENT_TIME.getTime() - (1 * 60 * 60 * 1000));
        const result = getRefundPercentage(bookingStart);
        assert.strictEqual(result.refundPercentage, 0);
        assert.strictEqual(result.hoursBefore, -1);
    });

    await t.test('getRefundPercentage - exactly on boundaries', () => {
        // Exactly 24 hours
        assert.strictEqual(getRefundPercentage(new Date(CURRENT_TIME.getTime() + (24 * 60 * 60 * 1000))).refundPercentage, 100);
        // Exactly 12 hours
        assert.strictEqual(getRefundPercentage(new Date(CURRENT_TIME.getTime() + (12 * 60 * 60 * 1000))).refundPercentage, 75);
        // Exactly 6 hours
        assert.strictEqual(getRefundPercentage(new Date(CURRENT_TIME.getTime() + (6 * 60 * 60 * 1000))).refundPercentage, 50);
        // Exactly 2 hours
        assert.strictEqual(getRefundPercentage(new Date(CURRENT_TIME.getTime() + (2 * 60 * 60 * 1000))).refundPercentage, 25);
    });

    await t.test('getCreditRefundAmount - accurate tiers', () => {
        assert.strictEqual(getCreditRefundAmount(-50).creditAmount, 0);
        assert.strictEqual(getCreditRefundAmount(0).creditAmount, 0);
        assert.strictEqual(getCreditRefundAmount(50).creditAmount, 50); // 1-100 tier
        assert.strictEqual(getCreditRefundAmount(150).creditAmount, 100); // 100-250 tier
        assert.strictEqual(getCreditRefundAmount(300).creditAmount, 150); // 250-500 tier
        assert.strictEqual(getCreditRefundAmount(750).creditAmount, 300); // 500-1000 tier
        assert.strictEqual(getCreditRefundAmount(1500).creditAmount, 600); // 1000-2500 tier
        assert.strictEqual(getCreditRefundAmount(5000).creditAmount, 1000); // 2500+ tier
    });

    // Restore the original Date
    global.Date = OriginalDate;
});
