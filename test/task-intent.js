'use strict';
const assert = require('node:assert/strict');
const { parseScheduledRequest } = require('../public/task-intent');

const now = new Date(2026, 11, 14, 13, 18, 0).getTime();
const parsed = parseScheduledRequest('你好，我需要你等下13:20给我一个AI新闻播报前十的科技新闻', now);
assert.ok(parsed && parsed.matched);
assert.equal(parsed.task, 'AI新闻播报前十的科技新闻');
assert.equal(parsed.date, '2026-12-14');
assert.equal(parsed.time, '13:20');
assert.equal(parsed.runAt, new Date(2026, 11, 14, 13, 20, 0).getTime());

const tomorrow = parseScheduledRequest('明天下午1点20分提醒我整理报告', now);
assert.equal(tomorrow.date, '2026-12-15');
assert.equal(tomorrow.time, '13:20');
assert.equal(tomorrow.task, '整理报告');
assert.equal(parseScheduledRequest('请解释一下13:20是什么意思', now), null, 'ordinary time mentions are not tasks');
assert.match(parseScheduledRequest('等下13:05给我播报新闻', now).error, /已经过去/);
console.log('One-time task intent tests passed');
