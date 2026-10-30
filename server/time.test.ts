import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessDay, businessDayRange, orderingClosedReason, to12h } from './time.ts';
import { DEFAULT_SETTINGS as S } from './settings.ts';

const at = (ist: string) => Date.parse(`${ist}:00+05:30`); // '2026-10-30T01:00' in India time

test('business day runs 08:00 to 07:59 next morning', () => {
  assert.equal(businessDay(at('2026-10-29T08:00')), '2026-10-29');
  assert.equal(businessDay(at('2026-10-29T23:59')), '2026-10-29');
  assert.equal(businessDay(at('2026-10-30T01:00')), '2026-10-29'); // 1 AM on the 30th belongs to the 29th
  assert.equal(businessDay(at('2026-10-30T07:59')), '2026-10-29');
  assert.equal(businessDay(at('2026-10-30T08:00')), '2026-10-30');
  assert.equal(businessDay(at('2027-01-01T03:00')), '2026-12-31'); // New Year night
  assert.equal(businessDay(at('2028-03-01T02:00')), '2028-02-29'); // leap year
});

test('business day range for reports', () => {
  assert.deepEqual(businessDayRange('2026-10-29'), [at('2026-10-29T08:00'), at('2026-10-30T08:00')]);
});

test('orders accepted 08:00 to 01:45', () => {
  for (const t of ['2026-10-29T08:00', '2026-10-29T14:00', '2026-10-29T23:59', '2026-10-30T00:30', '2026-10-30T01:44'])
    assert.equal(orderingClosedReason(at(t), S, 'pickup'), null, t);
  for (const t of ['2026-10-30T01:45', '2026-10-30T02:00', '2026-10-30T05:00', '2026-10-30T07:59'])
    assert.ok(orderingClosedReason(at(t), S, 'pickup'), t);
});

test('closed message uses 12-hour times', () => {
  assert.equal(orderingClosedReason(at('2026-10-30T03:00'), S, 'pickup'), 'We take orders from 8:00 AM to 1:45 AM.');
  assert.deepEqual(['00:05', '12:00', '13:30', '23:59'].map(to12h), ['12:05 AM', '12:00 PM', '1:30 PM', '11:59 PM']);
});

test('manual switches', () => {
  const noon = at('2026-10-29T12:00');
  assert.ok(orderingClosedReason(noon, { ...S, acceptingOrders: false }, 'pickup'));
  const noDelivery = { ...S, deliveryEnabled: false };
  assert.equal(orderingClosedReason(noon, noDelivery, 'pickup'), null);
  assert.ok(orderingClosedReason(noon, noDelivery, 'delivery'));
});

test('delivery has its own cut-off', () => {
  const s = { ...S, deliveryCutoffTime: '23:00' };
  assert.equal(orderingClosedReason(at('2026-10-29T22:59'), s, 'delivery'), null);
  assert.ok(orderingClosedReason(at('2026-10-29T23:30'), s, 'delivery'));
  assert.equal(orderingClosedReason(at('2026-10-29T23:30'), s, 'pickup'), null);
});

test('weekly off day follows the business day, not the calendar day', () => {
  const s = { ...S, weeklyOffDay: new Date('2026-10-29').getUTCDay() };
  assert.ok(orderingClosedReason(at('2026-10-29T12:00'), s, 'pickup'));
  assert.ok(orderingClosedReason(at('2026-10-30T01:00'), s, 'pickup')); // still the off day's night
  assert.equal(orderingClosedReason(at('2026-10-30T09:00'), s, 'pickup'), null);
});
