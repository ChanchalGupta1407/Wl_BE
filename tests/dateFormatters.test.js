const test = require('node:test');
const assert = require('node:assert');
const { formatDateIST, formatTimeIST, formatDateTimeIST } = require('../src/utils/dateFormatters');

test('Date Formatter tests', async (t) => {
    await t.test('formatDateIST formats correctly to IST', () => {
        // 2024-05-15T12:00:00.000Z in UTC is 2024-05-15T17:30:00 in IST
        const date = new Date('2024-05-15T12:00:00.000Z');
        assert.strictEqual(formatDateIST(date), '15/05/2024');
    });

    await t.test('formatTimeIST formats correctly to IST with AM/PM', () => {
        // 2024-05-15T12:00:00.000Z in UTC is 2024-05-15T17:30:00 in IST (5:30 PM)
        const date = new Date('2024-05-15T12:00:00.000Z');
        // en-IN format returns '5:30 pm', '05:30 pm', or '5:30 PM' depending on environment
        const expectedRegex = /^0?5:30(?:\s)*(pm|PM)$/i;
        assert.match(formatTimeIST(date), expectedRegex);
    });

    await t.test('formatDateTimeIST combines date and time', () => {
        // 2024-05-15T12:00:00.000Z in UTC is 2024-05-15T17:30:00 in IST
        const date = new Date('2024-05-15T12:00:00.000Z');
        const result = formatDateTimeIST(date);
        assert.ok(result.startsWith('15/05/2024 '));
        assert.ok(result.toLowerCase().includes('5:30') && result.toLowerCase().includes('pm'));
    });

    await t.test('handle invalid dates gracefully', () => {
        assert.strictEqual(formatDateIST(null), 'Invalid Date');
        assert.strictEqual(formatDateIST(undefined), 'Invalid Date');
        assert.strictEqual(formatDateIST('not-a-date'), 'Invalid Date');

        assert.strictEqual(formatTimeIST(null), 'Invalid Time');
        assert.strictEqual(formatTimeIST(new Date('invalid')), 'Invalid Time');

        assert.strictEqual(formatDateTimeIST(null), 'Invalid DateTime');
    });
});
