const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');

const Event = require('../src/models/event');
const PromoCode = require('../src/models/promoCodes');
const {
  validateEventCouponsPayload,
  syncEventPromoCodes,
  attachPromoCodesToEvents,
} = require('../src/utils/promoCodeUtils');
const { calculateEventPrice } = require('../src/services/eventPricingService');
const dbSetup = require('./setup');

/** A coupon exactly as CreateEvent.jsx normalizes it before submitting. */
const couponPayload = ({
  code,
  discountType = 'Percentage',
  discountValue = 10,
  maxTotalUses = 0,
  maxUsesPerUser = 1,
  expiryDateTime = '',
  isActive = true,
  isHidden = false,
}) => ({
  code,
  discountType,
  discountValue,
  maxTotalUses,
  maxUsesPerUser,
  expiryDateTime,
  isActive,
  isHidden,
});

test('Event coupon (Percentage / Value) tests', async (t) => {
  t.before(async () => {
    await dbSetup.connect();
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  const seedEvent = async (price = 500) =>
    Event.create({
      title: 'Coupon Test Event',
      description: 'Coupon test',
      startDateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
      endDateTime: new Date(Date.now() + 25 * 60 * 60 * 1000),
      capacity: 50,
      remainingSeats: 50,
      pricingType: 'Paid',
      price,
      status: 'Approved',
      visibility: 'public',
      hostId: new mongoose.Types.ObjectId(),
      createdBy: new mongoose.Types.ObjectId(),
    });

  /** Full write → public read → redemption round trip. */
  const roundTrip = async (event, coupons, { bookedSeats = 1, couponCode } = {}) => {
    await syncEventPromoCodes(event._id, coupons);
    const publicEvent = await attachPromoCodesToEvents(event.toObject());
    const pricing = await calculateEventPrice(publicEvent, bookedSeats, {
      couponCode: couponCode ?? coupons[0]?.code,
    });
    return { publicEvent, pricing };
  };

  // ── Round trip: the shape a coupon keeps from form to public page to checkout ──

  await t.test(
    'a percentage coupon survives the write → public read → redemption trip',
    async () => {
      const event = await seedEvent(500);
      const { publicEvent, pricing } = await roundTrip(event, [
        couponPayload({ code: 'PCT20', discountType: 'Percentage', discountValue: 20 }),
      ]);

      assert.deepStrictEqual(
        publicEvent.coupons.map((c) => ({ t: c.discountType, v: c.discountValue })),
        [{ t: 'Percentage', v: 20 }],
      );
      assert.strictEqual(pricing.couponDiscount, 100);
      assert.strictEqual(pricing.amount, 400);
    },
  );

  await t.test('a flat coupon survives the same trip and reads back as Value', async () => {
    const event = await seedEvent(500);
    const { publicEvent, pricing } = await roundTrip(event, [
      couponPayload({ code: 'VAL100', discountType: 'Value', discountValue: 100 }),
    ]);

    assert.strictEqual(publicEvent.coupons[0].discountType, 'Value');
    assert.strictEqual(publicEvent.coupons[0].discountValue, 100);
    assert.strictEqual(pricing.amount, 400);
  });

  await t.test('a flat coupon comes off the order subtotal, not each seat', async () => {
    const event = await seedEvent(500);
    const { pricing } = await roundTrip(
      event,
      [couponPayload({ code: 'VAL100', discountType: 'Value', discountValue: 100 })],
      { bookedSeats: 3 },
    );

    assert.strictEqual(pricing.subtotal, 1500);
    assert.strictEqual(pricing.couponDiscount, 100);
    assert.strictEqual(pricing.amount, 1400);
  });

  await t.test('a flat coupon larger than the subtotal is capped, never negative', async () => {
    const event = await seedEvent(500);
    const { pricing } = await roundTrip(event, [
      couponPayload({ code: 'HUGE', discountType: 'Value', discountValue: 1000 }),
    ]);

    assert.strictEqual(pricing.couponDiscount, 500);
    assert.strictEqual(pricing.amount, 0);
  });

  // ── Switching Percentage ↔ Value on an existing coupon ──

  await t.test(
    'switching Value → Percentage keeps the coupon redeemable at the new rate',
    async () => {
      const event = await seedEvent(500);
      await syncEventPromoCodes(event._id, [
        couponPayload({ code: 'SWAP', discountType: 'Value', discountValue: 500 }),
      ]);
      await syncEventPromoCodes(event._id, [
        couponPayload({ code: 'SWAP', discountType: 'Percentage', discountValue: 50 }),
      ]);

      const promos = await PromoCode.find({ event_id: event._id });
      assert.strictEqual(promos.length, 1, 'the switch must update the promo, not add another');
      assert.strictEqual(promos[0].discount_type, 'percentage');
      assert.strictEqual(promos[0].discount_value, 50);

      const publicEvent = await attachPromoCodesToEvents(event.toObject());
      const pricing = await calculateEventPrice(publicEvent, 1, { couponCode: 'SWAP' });
      assert.strictEqual(pricing.amount, 250);
    },
  );

  await t.test(
    'switching Percentage → Value keeps the coupon redeemable at the new rate',
    async () => {
      const event = await seedEvent(500);
      await syncEventPromoCodes(event._id, [
        couponPayload({ code: 'SWAP', discountType: 'Percentage', discountValue: 50 }),
      ]);
      await syncEventPromoCodes(event._id, [
        couponPayload({ code: 'SWAP', discountType: 'Value', discountValue: 50 }),
      ]);

      const publicEvent = await attachPromoCodesToEvents(event.toObject());
      assert.strictEqual(publicEvent.coupons[0].discountType, 'Value');

      const pricing = await calculateEventPrice(publicEvent, 1, { couponCode: 'SWAP' });
      assert.strictEqual(pricing.couponDiscount, 50);
      assert.strictEqual(pricing.amount, 450);
    },
  );

  // ── validateEventCouponsPayload: rejects up front what the promo write cannot store ──

  await t.test(
    'rejects a discount value below 1, so a blank field cannot destroy the coupon',
    async () => {
      for (const discountValue of ['', 0, 0.5]) {
        const error = validateEventCouponsPayload([
          couponPayload({ code: 'BLANK', discountValue }),
        ]);
        assert.match(
          String(error),
          /whole number of at least 1/,
          `expected a rejection for discountValue=${JSON.stringify(discountValue)}`,
        );
      }
    },
  );

  await t.test('rejects a percentage above 100 but allows a flat value above 100', async () => {
    assert.match(
      String(
        validateEventCouponsPayload([
          couponPayload({ code: 'PCT', discountType: 'Percentage', discountValue: 500 }),
        ]),
      ),
      /percentage discount cannot exceed 100/,
    );

    assert.strictEqual(
      validateEventCouponsPayload([
        couponPayload({ code: 'FLAT', discountType: 'Value', discountValue: 500 }),
      ]),
      null,
    );
  });

  await t.test('rejects a blank coupon code instead of silently dropping the coupon', async () => {
    assert.match(
      String(validateEventCouponsPayload([couponPayload({ code: '   ' })])),
      /coupon code is required/,
    );
  });

  await t.test('rejects the same code twice in one payload', async () => {
    assert.match(
      String(
        validateEventCouponsPayload([
          couponPayload({ code: 'DUP', discountValue: 10 }),
          couponPayload({ code: 'dup', discountType: 'Value', discountValue: 400 }),
        ]),
      ),
      /used more than once/,
    );
  });

  await t.test('allows a code that another event already uses', async () => {
    // Codes are scoped per event at lookup time, so reuse across events is legitimate.
    const first = await seedEvent(500);
    await syncEventPromoCodes(first._id, [couponPayload({ code: 'TAKEN', discountValue: 20 })]);

    assert.strictEqual(validateEventCouponsPayload([couponPayload({ code: 'TAKEN' })]), null);
  });

  await t.test('accepts a payload with no coupons at all', async () => {
    assert.strictEqual(validateEventCouponsPayload([]), null);
    assert.strictEqual(validateEventCouponsPayload(undefined), null);
  });

  // ── Two events can now share a coupon code (the unique index is scoped per event) ──

  await t.test('two different events can each define the same coupon code', async () => {
    const first = await seedEvent(500);
    const second = await seedEvent(800);

    await syncEventPromoCodes(first._id, [
      couponPayload({ code: 'SAVE20', discountType: 'Percentage', discountValue: 20 }),
    ]);
    await syncEventPromoCodes(second._id, [
      couponPayload({ code: 'SAVE20', discountType: 'Percentage', discountValue: 50 }),
    ]);

    const [publicFirst, publicSecond] = await attachPromoCodesToEvents([
      first.toObject(),
      second.toObject(),
    ]);

    assert.strictEqual(publicFirst.coupons.length, 1);
    assert.strictEqual(publicSecond.coupons.length, 1);
    assert.strictEqual(
      (await calculateEventPrice(publicFirst, 1, { couponCode: 'SAVE20' })).amount,
      400,
    );
    assert.strictEqual(
      (await calculateEventPrice(publicSecond, 1, { couponCode: 'SAVE20' })).amount,
      400,
    );
  });

  await t.test('a duplicated code in one payload produces a single promo, not two', async () => {
    const event = await seedEvent(500);
    await syncEventPromoCodes(event._id, [
      couponPayload({ code: 'DUP', discountType: 'Percentage', discountValue: 10 }),
      couponPayload({ code: 'DUP', discountType: 'Value', discountValue: 400 }),
    ]);

    const promos = await PromoCode.find({ event_id: event._id });
    assert.strictEqual(promos.length, 1);
    assert.strictEqual(promos[0].discount_type, 'fixed_amount');
    assert.strictEqual(promos[0].discount_value, 400);
  });

  await t.test('a global promo code still cannot be duplicated', async () => {
    await PromoCode.create({ code: 'GLOBAL1', is_global: true, discount_value: 10 });
    await assert.rejects(
      () => PromoCode.create({ code: 'GLOBAL1', is_global: true, discount_value: 20 }),
      (err) => err.code === 11000,
    );
  });

  // ── Removing / deactivating ──

  await t.test(
    'a coupon removed from the payload is deactivated and disappears from reads',
    async () => {
      const event = await seedEvent(500);
      await syncEventPromoCodes(event._id, [couponPayload({ code: 'GONE', discountValue: 10 })]);
      await syncEventPromoCodes(event._id, []);

      const promo = await PromoCode.findOne({ event_id: event._id, code: 'GONE' });
      assert.strictEqual(promo.is_active, false);

      const publicEvent = await attachPromoCodesToEvents(event.toObject());
      assert.deepStrictEqual(publicEvent.coupons, []);
    },
  );

  await t.test('hidden coupons are withheld from public reads but kept for the host', async () => {
    const event = await seedEvent(500);
    await syncEventPromoCodes(event._id, [
      couponPayload({ code: 'SECRET', discountValue: 25, isHidden: true }),
    ]);

    const publicEvent = await attachPromoCodesToEvents(event.toObject());
    assert.deepStrictEqual(publicEvent.coupons, []);

    const hostEvent = await attachPromoCodesToEvents(event.toObject(), {
      includeHiddenCoupons: true,
    });
    assert.strictEqual(hostEvent.coupons.length, 1);
    assert.strictEqual(hostEvent.coupons[0].isHidden, true);
  });

  // ── Expiry is authored in IST and must read back in IST ──

  await t.test('expiryTime reads back in IST, matching how it was authored', async () => {
    const event = await seedEvent(500);
    await syncEventPromoCodes(event._id, [
      couponPayload({ code: 'ENDOFDAY', discountValue: 30, expiryDateTime: '2030-01-15T23:59:00' }),
    ]);

    const publicEvent = await attachPromoCodesToEvents(event.toObject());
    assert.strictEqual(publicEvent.coupons[0].expiryTime, '23:59');
  });

  await t.test('an expired coupon is rejected at redemption', async () => {
    const event = await seedEvent(500);
    await syncEventPromoCodes(event._id, [
      couponPayload({ code: 'OLD', discountValue: 30, expiryDateTime: '2020-01-01T23:59:00' }),
    ]);

    const publicEvent = await attachPromoCodesToEvents(event.toObject());
    await assert.rejects(
      () => calculateEventPrice(publicEvent, 1, { couponCode: 'OLD' }),
      /expired/i,
    );
  });

  // ── Model-level messages ──

  await t.test(
    'an over-100 percentage reports the percentage rule, not the min-1 rule',
    async () => {
      await assert.rejects(
        () =>
          PromoCode.create({
            code: 'BADPCT',
            discount_type: 'percentage',
            discount_value: 500,
            is_global: true,
          }),
        /Percentage discount must be between 1 and 100, got 500/,
      );
    },
  );
});
