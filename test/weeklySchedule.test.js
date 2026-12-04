import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDay, parseTime, isTimeZone, getNextRun, formatInTimeZone } from '../src/utils/weeklySchedule.js';

const INDIA = 'Asia/Kolkata';
const NEW_YORK = 'America/New_York';
const wednesday10am = new Date('2025-12-03T04:30:00Z'); // Wed 3 Dec 2025, 10:00 in India

const nextRunText = (schedule, after) => formatInTimeZone(getNextRun(schedule, after), schedule.timeZone);

test('parseDay', () => {
  assert.equal(parseDay('monday'), 'Monday');
  assert.equal(parseDay(' FRIDAY '), 'Friday');
  assert.equal(parseDay('sun'), 'Sunday');
  for (const value of ['2025-12-05', 'someday', 'mo', '', undefined]) assert.equal(parseDay(value), null);
});

test('parseTime', () => {
  assert.equal(parseTime('9:05'), '09:05');
  assert.equal(parseTime('23:59'), '23:59');
  for (const value of ['24:00', '9.30', '09:60', '9:30 pm', '']) assert.equal(parseTime(value), null);
});

test('isTimeZone', () => {
  assert.ok(isTimeZone(INDIA));
  assert.ok(!isTimeZone('India/Somewhere'));
});

test('next run later this week', () => {
  assert.equal(nextRunText({ day: 'Friday', time: '08:00', timeZone: INDIA }, wednesday10am), '2025-12-05T08:00:00+05:30[Asia/Kolkata]');
});

test('same day: today if the time is ahead, else next week', () => {
  assert.equal(nextRunText({ day: 'Wednesday', time: '11:00', timeZone: INDIA }, wednesday10am), '2025-12-03T11:00:00+05:30[Asia/Kolkata]');
  assert.equal(nextRunText({ day: 'Wednesday', time: '09:00', timeZone: INDIA }, wednesday10am), '2025-12-10T09:00:00+05:30[Asia/Kolkata]');
});

test('exactly at run time, the next run is one week later', () => {
  const nextRun = getNextRun({ day: 'Wednesday', time: '10:00', timeZone: INDIA }, wednesday10am);
  assert.equal(nextRun - wednesday10am, 7 * 24 * 60 * 60 * 1000);
});

test('weekday is taken in the schedule time zone', () => {
  // still Tuesday night in New York
  assert.equal(nextRunText({ day: 'Wednesday', time: '09:00', timeZone: NEW_YORK }, wednesday10am), '2025-12-03T09:00:00-05:00[America/New_York]');
});

test('keeps 09:00 across a DST change', () => {
  const schedule = { day: 'Monday', time: '09:00', timeZone: NEW_YORK };
  const beforeDst = getNextRun(schedule, new Date('2026-02-24T00:00:00Z'));
  const afterDst = getNextRun(schedule, beforeDst);

  assert.equal(formatInTimeZone(beforeDst, NEW_YORK), '2026-03-02T09:00:00-05:00[America/New_York]');
  assert.equal(formatInTimeZone(afterDst, NEW_YORK), '2026-03-09T09:00:00-04:00[America/New_York]');
});
