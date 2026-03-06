const test = require('node:test');
const assert = require('node:assert');
const { getDaySchedule, calculateValidHours } = require('../src/utils/availabilityUtils');

test('Availability Utils', async (t) => {
  const mockWeeklyAvailability = {
    Monday: { open: '09:00', close: '18:00', status: 'Open' },
    Tuesday: { open: '09:00', close: '18:00', status: 'Open' },
    Wednesday: { open: '09:00', close: '18:00', status: 'Open' },
    Thursday: { open: '09:00', close: '18:00', status: 'Open' },
    Friday: { open: '09:00', close: '18:00', status: 'Open' },
    Saturday: { open: '09:00', close: '18:00', status: 'Closed' },
    Sunday: { open: '09:00', close: '18:00', status: 'Closed' },
  };

  await t.test('getDaySchedule returns correct open/close status', () => {
    // 2026-03-02 is a Monday
    const monday = new Date('2026-03-02T10:00:00Z');
    const monSchedule = getDaySchedule(monday, mockWeeklyAvailability);
    assert.strictEqual(monSchedule.isOpen, true);
    assert.strictEqual(monSchedule.open, '09:00');

    // 2026-03-07 is a Saturday
    const saturday = new Date('2026-03-07T10:00:00Z');
    const satSchedule = getDaySchedule(saturday, mockWeeklyAvailability);
    assert.strictEqual(satSchedule.isOpen, false);
  });

  await t.test('getDaySchedule handles missing availability', () => {
    const monday = new Date('2026-03-02T10:00:00Z');
    const schedule = getDaySchedule(monday, null);
    assert.strictEqual(schedule.isOpen, true, 'Defaults to open if no schedule provided');
  });

  await t.test('calculateValidHours excludes closed days for a weekly range', () => {
    // 7 days: Monday 2026-03-02 to Sunday 2026-03-08
    const startsAt = new Date('2026-03-02T09:00:00Z');
    const endsAt = new Date('2026-03-08T18:00:00Z');
    
    // Booking is for 9 hours each day (09:00 to 18:00)
    const dailyHours = 9;

    // Out of 7 days, Saturday and Sunday are closed. So 5 open days.
    // 5 days * 9 hours = 45 valid hours
    const validHours = calculateValidHours(startsAt, endsAt, mockWeeklyAvailability, dailyHours);
    
    assert.strictEqual(validHours, 45, 'Should only count the 5 open days');
  });

  await t.test('calculateValidHours includes all days if schedule is missing', () => {
    const startsAt = new Date('2026-03-02T09:00:00Z');
    const endsAt = new Date('2026-03-08T18:00:00Z'); // 7 days total
    const dailyHours = 9;

    const validHours = calculateValidHours(startsAt, endsAt, null, dailyHours);
    
    assert.strictEqual(validHours, 63, 'Should count all 7 days (7 * 9 = 63)');
  });
});
