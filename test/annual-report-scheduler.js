'use strict';

const assert = require('node:assert/strict');
const { dueAnnualReportYear, runAnnualReportTrigger } = require('../annual-report-scheduler');
const shanghai = value => Date.parse(value + '+08:00');

assert.equal(dueAnnualReportYear(shanghai('2026-12-31T23:59:00')), null, 'the previous year remains open until midnight');
assert.equal(dueAnnualReportYear(shanghai('2027-01-01T00:04:00')), null, 'the scheduler waits five minutes after year rollover');
assert.equal(dueAnnualReportYear(shanghai('2027-01-01T00:05:00')), 2026, 'the new year triggers a report for the year that just ended');
assert.equal(dueAnnualReportYear(shanghai('2027-01-06T12:00:00')), 2026, 'a service that was offline catches up during the first week');
assert.equal(dueAnnualReportYear(shanghai('2027-01-08T00:00:00')), null, 'a stale year-end trigger is not fired weeks late');

function fakeDatabase(hasRunning = false) {
  const triggers = new Map(), reports = [];
  return { triggers, reports,
    ensureAnnualReportTrigger(year, dueAt) { if (!triggers.has(year)) triggers.set(year, { year, dueAt, status:'pending', reportId:null }); return triggers.get(year); },
    listAnnualReports() { return hasRunning ? [{ status:'generating' }] : reports; },
    claimAnnualReportTrigger(year) { const trigger = triggers.get(year); if (!trigger || trigger.status !== 'pending') return false; trigger.status = 'running'; return true; },
    finishAnnualReportTrigger(year, status, reportId) { Object.assign(triggers.get(year), { status, reportId }); },
    annualReportTrigger(year) { return triggers.get(year); }
  };
}

(async () => {
  const database = fakeDatabase(); let starts = 0;
  const now = shanghai('2027-01-01T00:05:00');
  const first = await runAnnualReportTrigger({ database, now, start: async () => { starts++; return { id:'annual-year-2026' }; } });
  assert.equal(first.status, 'started');
  assert.equal(database.annualReportTrigger(2026).status, 'running');
  const second = await runAnnualReportTrigger({ database, now, start: async () => { starts++; return { id:'duplicate' }; } });
  assert.equal(second.status, 'running');
  assert.equal(starts, 1, 'the trigger is idempotent for a given report year');
  const busyDatabase = fakeDatabase(true);
  assert.equal((await runAnnualReportTrigger({ database:busyDatabase, now, start: async () => { throw new Error('must defer'); } })).status, 'deferred');
  assert.equal(busyDatabase.annualReportTrigger(2026).status, 'pending', 'an existing report defers without consuming the trigger');
  console.log('Annual report year-end scheduler tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
