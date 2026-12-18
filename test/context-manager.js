'use strict';

const assert = require('node:assert/strict');
const { assembleContext, estimateTokens, sourceHash } = require('../context-manager');

const history = [];
for (let index = 0; index < 40; index++) {
  history.push({ role: 'user', content: '用户第 ' + index + ' 条。' + (index === 5 ? '重要决定：年度报告优先展示客户留存。' : '') });
  history.push({ role: 'assistant', content: 'Bot 回复第 ' + index + ' 条。' });
}
history[0].content = [{ type: 'text', text: '最早的会议里确认：产品叫星河，截止日期 12 月 31 日。' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + 'a'.repeat(100000) } }];
const summary = { coveredCount: 50, sourceHash: sourceHash(history.slice(0, 50)), summary: '产品叫星河，截止日期为 12 月 31 日。年度报告优先展示客户留存。' };
const query = '星河项目的截止日期和年度报告重点是什么？';
const result = assembleContext({ messages: history, summary, query, tokenBudget: 12000, reserveTokens: 2000, systemTokens: 1000, recentMessages: 14 });

assert.equal(result.metadata.sourceMessages, 80);
assert.equal(result.messages.at(-1).content, history.at(-1).content, 'the newest turn and its image remain verbatim');
assert.ok(result.messages.some(message => message.role === 'system' && message.content.includes('较早对话的连续性摘要')), 'source-range summary is included');
assert.ok(result.messages.some(message => String(message.content).includes('星河') && String(message.content).includes('12 月 31 日')), 'question-relevant older source messages can be retrieved');
assert.ok(result.metadata.recentMessages <= 14);
assert.ok(result.metadata.estimatedTokens < result.metadata.tokenBudget);
assert.ok(estimateTokens([{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,' + 'x'.repeat(10000) } }] }]) >= 1500, 'image payloads reserve estimated vision tokens without counting base64 characters');

const recentStart = history.length - 14;
const priorCoveredCount = recentStart - 2;
const batchedSummary = {
  coveredCount: priorCoveredCount,
  sourceHash: sourceHash(history.slice(0, priorCoveredCount)),
  summary: 'Earlier history summary'
};
const withPendingGap = assembleContext({ messages: history, summary: batchedSummary, query: 'unrelated query', recentMessages: 14 });
assert.equal(withPendingGap.metadata.carryoverMessages, 2, 'un-summarized messages between summary and recent window are carried verbatim');
assert.ok(withPendingGap.messages.some(message => String(message.content).includes('用户第 32 条。')));
assert.ok(withPendingGap.messages.some(message => String(message.content).includes('Bot 回复第 32 条。')));

const staleSummary = assembleContext({
  messages: history,
  summary: { ...batchedSummary, sourceHash: '0'.repeat(64) },
  query: 'unrelated query', recentMessages: 14
});
assert.ok(!staleSummary.messages.some(message => String(message.content).includes('Earlier history summary')), 'edited source invalidates its stored summary');
assert.equal(staleSummary.metadata.summaryCoveredMessages, 0);

const oversizedSystem = assembleContext({
  messages: history.slice(-4), query: 'current', systemTokens: 11000,
  tokenBudget: 12000, reserveTokens: 2000, recentMessages: 14
});
assert.equal(oversizedSystem.metadata.overBudget, true, 'system prompt and memories count against the same usable input window');

const noSummary = assembleContext({ messages: history.slice(-10), query: '最近的内容', recentMessages: 14 });
assert.equal(noSummary.messages.length, 10, 'short conversations are passed through without compression');
assert.ok(noSummary.messages.every((message, index) => message.content === history.slice(-10)[index].content), 'raw recent turns remain unchanged');

console.log('Conversation context assembly tests passed');
