'use strict';
const assert = require('node:assert/strict');
const { nextRunAt } = require('../scheduler');

const afterMondayLate = Date.UTC(2026, 0, 5, 18, 0); // Monday 18:00 UTC
assert.equal(nextRunAt({ freq: 'Daily', time: '09:00', timezone: 'UTC' }, afterMondayLate), Date.UTC(2026, 0, 6, 9));
assert.equal(nextRunAt({ freq: 'Every week', weekday: 2, time: '10:30', timezone: 'UTC' }, afterMondayLate), Date.UTC(2026, 0, 6, 10, 30));
assert.equal(nextRunAt({ freq: 'Every 2 weeks', weekday: 1, anchorDate: '2026-01-05', time: '09:00', timezone: 'UTC' }, afterMondayLate), Date.UTC(2026, 0, 19, 9));
assert.equal(nextRunAt({ freq: 'Once', anchorDate: '2026-01-06', time: '09:00', timezone: 'UTC' }, afterMondayLate), Date.UTC(2026, 0, 6, 9));
assert.ok(nextRunAt({ freq: 'Daily', time: '09:00', timezone: 'America/Los_Angeles' }, Date.UTC(2026, 2, 7, 18)) > Date.UTC(2026, 2, 7, 18));
assert.throws(() => nextRunAt({ time: '25:99', timezone: 'UTC' }, afterMondayLate), /HH:MM/);
console.log('Routine scheduler date tests passed');
