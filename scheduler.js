'use strict';

const formatters = new Map();
function partsAt(timestamp, timezone) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formatters.set(timezone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(new Date(timestamp)).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
}
function dateString(y, m, d) { return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-'); }
function dateOrdinal(date) { return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000; }
function parseDate(value, fallback) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return fallback;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : fallback;
}
function wallClockToUtc(y, m, d, hour, minute, timezone) {
  for (let offset = 0; offset <= 180; offset++) {
    const target = new Date(Date.UTC(y, m - 1, d, hour, minute + offset));
    const targetParts = { year: target.getUTCFullYear(), month: target.getUTCMonth() + 1, day: target.getUTCDate(), hour: target.getUTCHours(), minute: target.getUTCMinutes() };
    const targetWall = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day, targetParts.hour, targetParts.minute);
    let candidate = targetWall;
    for (let i = 0; i < 5; i++) {
      const actual = partsAt(candidate, timezone);
      const actualWall = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
      candidate += targetWall - actualWall;
    }
    const resolved = partsAt(candidate, timezone);
    if (resolved.year === targetParts.year && resolved.month === targetParts.month && resolved.day === targetParts.day && resolved.hour === targetParts.hour && resolved.minute === targetParts.minute) return candidate;
  }
  throw new Error('Could not resolve routine time for timezone ' + timezone);
}

function nextRunAt(routine, after = Date.now()) {
  const timezone = routine.timezone || 'Asia/Shanghai';
  // Validate the time zone up front.
  partsAt(after, timezone);
  const match = /^(\d{2}):(\d{2})$/.exec(routine.time || '09:00');
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) throw new Error('Routine time must be HH:MM');
  const hour = Number(match[1]), minute = Number(match[2]);
  const localNow = partsAt(after, timezone);
  const start = new Date(Date.UTC(localNow.year, localNow.month - 1, localNow.day));
  const frequency = routine.freq || 'Daily';
  if (!['Once', 'Daily', 'Every week', 'Every 2 weeks'].includes(frequency)) throw new Error('Unsupported routine frequency');
  if (frequency === 'Once') {
    const date = parseDate(routine.anchorDate, null);
    if (!date) throw new Error('One-time routine requires a valid run date');
    return wallClockToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, minute, timezone);
  }
  const weekday = Number.isInteger(routine.weekday) ? routine.weekday : 1;
  if (weekday < 0 || weekday > 6) throw new Error('Routine weekday must be 0–6');
  const anchor = parseDate(routine.anchorDate, start);
  const firstBiweekly = new Date(anchor.getTime());
  firstBiweekly.setUTCDate(firstBiweekly.getUTCDate() + ((weekday - firstBiweekly.getUTCDay() + 7) % 7));
  const firstOrdinal = dateOrdinal(firstBiweekly);
  const anchorOrdinal = dateOrdinal(anchor);
  for (let offset = 0; offset <= 22; offset++) {
    const date = new Date(start.getTime());
    date.setUTCDate(date.getUTCDate() + offset);
    if (frequency !== 'Daily' && date.getUTCDay() !== weekday) continue;
    if (frequency === 'Every 2 weeks' && (dateOrdinal(date) < firstOrdinal || (dateOrdinal(date) - firstOrdinal) % 14 !== 0)) continue;
    const runAt = wallClockToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, minute, timezone);
    if (runAt > after) return runAt;
  }
  throw new Error('No next run found in the next 3 weeks');
}

module.exports = { nextRunAt };
