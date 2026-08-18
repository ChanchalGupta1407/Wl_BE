const test = require('node:test');
const assert = require('node:assert');
const { FIRST_BOOKING_CONSUMED_STATUSES } = require('../src/services/firstBookingService');

test('firstBookingService — consumed statuses exclude cancelled bookings', () => {
  assert.deepStrictEqual(FIRST_BOOKING_CONSUMED_STATUSES, ['CONFIRMED', 'ACTIVE', 'COMPLETED']);
  assert.ok(!FIRST_BOOKING_CONSUMED_STATUSES.includes('CANCELLED'));
  assert.ok(!FIRST_BOOKING_CONSUMED_STATUSES.includes('PENDING'));
});
