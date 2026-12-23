'use strict';

function localParts(timestamp, timezone) {
  const values = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(timestamp)).forEach(part => { if (part.type !== 'literal') values[part.type] = Number(part.value); });
  return values;
}

// Fire at 00:05 China time on Jan 1, allowing the final day of the old year
// to be included. If the service was offline, catch up during Jan 1–7 only.
function dueAnnualReportYear(timestamp = Date.now(), timezone = 'Asia/Shanghai') {
  const local = localParts(timestamp, timezone);
  if (local.month !== 1 || local.day > 7 || (local.day === 1 && (local.hour < 0 || (local.hour === 0 && local.minute < 5)))) return null;
  return local.year - 1;
}

async function runAnnualReportTrigger({ database, start, now = Date.now(), timezone = 'Asia/Shanghai' }) {
  const local = localParts(now, timezone);
  const upcomingDueAt = Date.UTC(local.year + 1, 0, 1, 0, 5) - 8 * 60 * 60 * 1000;
  database.ensureAnnualReportTrigger(local.year, upcomingDueAt);
  const year = dueAnnualReportYear(now, timezone);
  if (!year) return { status: 'not-due' };
  const dueAt = Date.UTC(year + 1, 0, 1, 0, 5) - 8 * 60 * 60 * 1000;
  let trigger = database.ensureAnnualReportTrigger(year, dueAt);
  if (!trigger || trigger.status !== 'pending') return { status: trigger?.status || 'missing', year, trigger };
  const running = database.listAnnualReports().find(report => ['generating', 'pause_requested'].includes(report.status));
  if (running) return { status: 'deferred', year, reason: 'another-report-running' };
  if (!database.claimAnnualReportTrigger(year)) return { status: 'claimed-elsewhere', year };
  try {
    trigger = database.annualReportTrigger(year);
    const result = await start({ year, trigger, dueAt });
    database.finishAnnualReportTrigger(year, result?.completed ? 'completed' : 'running', result?.id || trigger.reportId, null);
    return { status: result?.resumed ? 'resumed' : 'started', year, reportId: result?.id };
  } catch (error) {
    database.finishAnnualReportTrigger(year, 'failed', trigger.reportId, error.message);
    return { status: 'failed', year, error: error.message };
  }
}

module.exports = { dueAnnualReportYear, runAnnualReportTrigger };
