import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessDay, businessDayRange, nextOpening, orderingClosedReason, to12h } from './time.ts';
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
    assert.equal(orderingClosedReason(at(t), S), null, t);
  for (const t of ['2026-10-30T01:45', '2026-10-30T02:00', '2026-10-30T05:00', '2026-10-30T07:59'])
    assert.ok(orderingClosedReason(at(t), S), t);
});

test('closed message uses 12-hour times', () => {
  assert.equal(orderingClosedReason(at('2026-10-30T03:00'), S), 'We take orders from 8:00 AM to 1:45 AM.');
  assert.deepEqual(['00:05', '12:00', '13:30', '23:59'].map(to12h), ['12:05 AM', '12:00 PM', '1:30 PM', '11:59 PM']);
});

test('manual switches', () => {
  const noon = at('2026-10-29T12:00');
  assert.equal(orderingClosedReason(noon, S), null);
  assert.equal(orderingClosedReason(noon, { ...S, acceptingOrders: false }), 'We are not taking orders right now.');
});

test('weekly off day follows the business day, not the calendar day', () => {
  const s = { ...S, weeklyOffDay: new Date('2026-10-29').getUTCDay() };
  assert.ok(orderingClosedReason(at('2026-10-29T12:00'), s));
  assert.ok(orderingClosedReason(at('2026-10-30T01:00'), s)); // still the off day's night
  assert.equal(orderingClosedReason(at('2026-10-30T09:00'), s), null);
});

test('last order time the same as the opening time means open all day, not closed all day', () => {
  const s = { ...S, lastOrderTime: '08:00' };
  for (const t of ['2026-10-29T08:00', '2026-10-29T20:00', '2026-10-30T07:59']) assert.equal(orderingClosedReason(at(t), s), null, t);
});

test('when ordering opens next, around the weekly off day', () => {
  const s = { ...S, weeklyOffDay: 0 }; // closed on Sundays; 1 Nov 2026 is a Sunday
  assert.equal(nextOpening(at('2026-10-30T03:00'), s), 'at 8:00 AM'); // Friday night, opens this morning
  assert.equal(nextOpening(at('2026-11-01T03:00'), s), 'tomorrow at 8:00 AM'); // Saturday's night: Sunday is off
  assert.equal(nextOpening(at('2026-11-01T12:00'), s), 'tomorrow at 8:00 AM');
  assert.equal(nextOpening(at('2026-11-02T01:00'), s), 'at 8:00 AM'); // still Sunday's business day, opens this morning
  assert.equal(nextOpening(at('2026-10-31T23:30'), { ...s, lastOrderTime: '22:00' }), 'on Monday at 8:00 AM');
});
