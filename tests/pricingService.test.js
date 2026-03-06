const test = require('node:test');
const assert = require('node:assert');
const { calculateStandardPrice } = require('../src/services/pricingService');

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
