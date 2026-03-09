const test = require('node:test');
const assert = require('node:assert');
const { calculateStandardPrice, calculatePointsEarned } = require('../src/services/pricingService');

test('Pricing Service tests', async (t) => {
    await t.test('calculateStandardPrice - handles durations < 3 hours', () => {
        // Rate is 149/hr
        assert.strictEqual(calculateStandardPrice(1), 149);
        assert.strictEqual(calculateStandardPrice(2), 298);
        // Handles partial hours by ceil'ing
        assert.strictEqual(calculateStandardPrice(1.5), 298); // ceil(1.5) = 2, 2 * 149
    });

    await t.test('calculateStandardPrice - handles durations >=3 and < 6 hours', () => {
        // Rate is 49/hr
        assert.strictEqual(calculateStandardPrice(3), 147); // 3 * 49
        assert.strictEqual(calculateStandardPrice(4), 196); // 4 * 49
        assert.strictEqual(calculateStandardPrice(5), 245); // 5 * 49
        assert.strictEqual(calculateStandardPrice(4.2), 245); // ceil(4.2) = 5
    });

    await t.test('calculateStandardPrice - handles exactly 6 hours', () => {
        // Flat rate 250
        assert.strictEqual(calculateStandardPrice(6), 250);
    });

    await t.test('calculateStandardPrice - handles > 6 hours as 250 + overage', () => {
        // Flat rate 250 + (hours - 6) * 49
        assert.strictEqual(calculateStandardPrice(7), 299); // 250 + 1 * 49
        assert.strictEqual(calculateStandardPrice(8), 348); // 250 + 2 * 49
        assert.strictEqual(calculateStandardPrice(10.5), 495); // ceil(10.5) = 11. 250 + 5 * 49
    });

    await t.test('calculateStandardPrice - handles 0 gracefully', () => {
        assert.strictEqual(calculateStandardPrice(0), 0);
    });
});

test('calculatePointsEarned tests', async (t) => {
    // --- >= 3 payable hours: 1 point per rupee paid ---
    await t.test('>= 3hrs: earns 1 point per rupee', () => {
        assert.strictEqual(calculatePointsEarned(147, 3), 147);
        assert.strictEqual(calculatePointsEarned(500, 5), 500);
    });

    await t.test('>= 3hrs: floors fractional rupees', () => {
        assert.strictEqual(calculatePointsEarned(299.5, 4), 299);
    });

    await t.test('>= 3hrs: fractional duration that ceils to >= 3', () => {
        // 2.1 hrs ceils to 3 payable hours → 1pt/rupee path
        assert.strictEqual(calculatePointsEarned(200, 2.1), 200);
    });

    // --- < 3 payable hours: 50 points per payable hour (ceil'd) ---
    await t.test('< 3hrs: earns 50 points per payable hour', () => {
        assert.strictEqual(calculatePointsEarned(298, 2), 100);  // 2 hrs * 50
        assert.strictEqual(calculatePointsEarned(149, 1), 50);   // 1 hr * 50
    });

    await t.test('< 3hrs: fractional hours ceil to payable hours', () => {
        // 1.5 hrs → ceil = 2 payable hours → 100 pts, capped at money (298)
        assert.strictEqual(calculatePointsEarned(298, 1.5), 100);
        // 0.5 hrs → ceil = 1 payable hour → 50 pts
        assert.strictEqual(calculatePointsEarned(149, 0.5), 50);
    });

    await t.test('< 3hrs: points capped at realMoneyPaid', () => {
        // 1 hr → 50 pts, but only paid 30 → capped at 30
        assert.strictEqual(calculatePointsEarned(30, 1), 30);
    });

    // --- Edge cases ---
    await t.test('zero realMoneyPaid returns 0', () => {
        assert.strictEqual(calculatePointsEarned(0, 5), 0);
    });

    await t.test('null realMoneyPaid returns 0', () => {
        assert.strictEqual(calculatePointsEarned(null, 3), 0);
    });

    await t.test('undefined realMoneyPaid returns 0', () => {
        assert.strictEqual(calculatePointsEarned(undefined, 2), 0);
    });

    await t.test('negative realMoneyPaid returns 0', () => {
        assert.strictEqual(calculatePointsEarned(-50, 2), 0);
    });

    await t.test('zero duration returns 0 points', () => {
        // 0 hrs → ceil = 0 → 0 * 50 = 0
        assert.strictEqual(calculatePointsEarned(149, 0), 0);
    });

    await t.test('boundary: exactly 3 hrs uses 1pt/rupee path', () => {
        assert.strictEqual(calculatePointsEarned(147, 3), 147);
    });
});
