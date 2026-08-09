const test = require('node:test');
const assert = require('node:assert');

const Plan = require('../src/models/plan');
const { getPlans } = require('../src/controllers/planController');
const dbSetup = require('./setup');

/**
 * Invokes the real controller with a fake req/res. asyncErrorHandler returns undefined rather
 * than the inner promise, so settle on whichever comes first: res.json() or next(err).
 */
const callGetPlans = (query) =>
  new Promise((resolve, reject) => {
    const res = {
      status() {
        return this;
      },
      json(body) {
        resolve(body);
        return this;
      },
    };
    getPlans({ query }, res, reject);
  });

const seed = (planId, name, userType = 'individual') => ({
  planId,
  name,
  userType,
  planPrice: 199,
  period: 'month',
  features: ['a feature'],
});

test('Admin plan listing — server-side search', async (t) => {
  t.before(async () => {
    await dbSetup.connect();
  });

  t.beforeEach(async () => {
    await Plan.create([
      seed('gold_individual_monthly', 'Gold Monthly'),
      seed('silver_individual_monthly', 'Silver Monthly'),
      seed('platinum_individual_yearly', 'Platinum Yearly'),
      seed('gold_entity_monthly', 'Gold Venue Monthly', 'entity'),
      seed('basic_entity_monthly', 'Basic Venue Monthly', 'entity'),
    ]);
  });

  t.afterEach(async () => {
    await dbSetup.clearDatabase();
  });

  t.after(async () => {
    await dbSetup.closeDatabase();
  });

  await t.test('no search term returns every plan', async () => {
    const body = await callGetPlans({});
    assert.strictEqual(body.data.length, 5);
    assert.strictEqual(body.totalPlans, 5);
  });

  await t.test('matches on plan name, case-insensitively', async () => {
    const body = await callGetPlans({ search: 'SILVER' });
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.data[0].name, 'Silver Monthly');
  });

  await t.test('matches on planId as well as name', async () => {
    const body = await callGetPlans({ search: 'platinum_individual' });
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.data[0].planId, 'platinum_individual_yearly');
  });

  await t.test('totalPlans is counted over the search, not the whole collection', async () => {
    // This is what keeps the pagination control in step with the rows on screen.
    const body = await callGetPlans({ search: 'gold' });
    assert.strictEqual(body.data.length, 2);
    assert.strictEqual(body.totalPlans, 2);
    assert.strictEqual(body.totalPages, 1);
  });

  await t.test('search composes with the userType filter', async () => {
    // Two entity plans exist, so this only passes if the search actually narrows them.
    const body = await callGetPlans({ search: 'gold', userType: 'entity' });
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.data[0].planId, 'gold_entity_monthly');
    assert.strictEqual(body.totalPlans, 1);
  });

  await t.test('paginates the search result set', async () => {
    const page1 = await callGetPlans({ search: 'monthly', page: '1', limit: '2' });
    const page2 = await callGetPlans({ search: 'monthly', page: '2', limit: '2' });
    assert.strictEqual(page1.totalPlans, 4); // everything except Platinum Yearly
    assert.strictEqual(page1.data.length, 2);
    assert.strictEqual(page2.data.length, 2);
    assert.strictEqual(page1.totalPages, 2);
  });

  await t.test('a whitespace-only search is treated as no search', async () => {
    const body = await callGetPlans({ search: '   ' });
    assert.strictEqual(body.totalPlans, 5);
  });

  await t.test('regex metacharacters are matched literally, not as a pattern', async () => {
    // Unescaped, '.' would match every plan and '(' would throw an invalid-regex error.
    const dot = await callGetPlans({ search: '.' });
    assert.strictEqual(dot.totalPlans, 0);

    const paren = await callGetPlans({ search: 'Gold (' });
    assert.strictEqual(paren.totalPlans, 0);
  });

  await t.test('an unmatched search returns an empty page, not the full list', async () => {
    const body = await callGetPlans({ search: 'no-such-plan' });
    assert.strictEqual(body.data.length, 0);
    assert.strictEqual(body.totalPlans, 0);
  });

  await t.test('soft-deleted plans stay excluded when searching', async () => {
    await Plan.updateOne({ planId: 'gold_entity_monthly' }, { $set: { isDeleted: true } });
    const body = await callGetPlans({ search: 'gold' });
    assert.strictEqual(body.totalPlans, 1);
    assert.strictEqual(body.data[0].planId, 'gold_individual_monthly');
  });
});
