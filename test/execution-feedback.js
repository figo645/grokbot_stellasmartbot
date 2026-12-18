'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../public/app.js'), 'utf8');
const nodes = new Map();
const timers = new Map();
let timerId = 0;
const sandbox = {
  UI_ZH: true, thinkingSession: null, workingThreadBotId: null,
  streaming: false, controller: null, simToken: 0, pending: null,
  backgroundWorkCounts: new Map(), workingBotIds: new Set(),
  AbortController, Date, String,
  document: { querySelector: selector => nodes.get(selector) },
  $: selector => nodes.get(selector),
  setInterval: callback => { timers.set(++timerId, callback); return timerId; },
  clearInterval: id => timers.delete(id),
  resetScreenLog() {}, logLine() {}, renderSidebar() {},
  setWorking() {},
  stopWorkSim() {}, updateSendState() {},
};
vm.createContext(sandbox);
vm.runInContext(source.slice(source.indexOf('  var THINKING_PHASES_ZH'), source.indexOf('  // Work steps are visual progress')), sandbox);
// Render helpers are isolated so lifecycle tests do not need a browser or a DB.
sandbox.appendThinking = () => {
  nodes.set('#thinking-row', { remove() { nodes.clear(); } });
  for (const suffix of ['label', 'detail', 'elapsed']) nodes.set('#thinking-row .thinking-' + suffix, { textContent: '' });
};
const bot = { id: 'test-bot', color: '#abc' };
sandbox.beginWorkExperience(bot, 'test');
assert.equal(sandbox.streaming, true);
assert.equal(sandbox.thinkingSession.phase, 'routing');
assert.equal(timers.size, 1);
assert.match(nodes.get('#thinking-row .thinking-label').textContent, /理解/);
sandbox.updateThinkingStage('context');
assert.match(nodes.get('#thinking-row .thinking-label').textContent, /整理/);
sandbox.updateThinkingStage('generating', 'Lucy 正在执行协作任务…');
for (const tick of timers.values()) tick();
assert.equal(nodes.get('#thinking-row .thinking-label').textContent, 'Lucy 正在执行协作任务…');
sandbox.beginWorkExperience(bot, 'retry');
assert.equal(timers.size, 1, 'Retry must not leak the previous timer');
sandbox.controller.abort();
sandbox.failWorkExperience();
assert.equal(sandbox.streaming, false);
assert.equal(sandbox.controller, null);
assert.equal(sandbox.thinkingSession, null);
assert.equal(timers.size, 0);
assert.equal(nodes.size, 0);
sandbox.beginBackgroundWork(bot);
sandbox.beginBackgroundWork(bot);
sandbox.finishBackgroundWork(bot);
assert(sandbox.workingBotIds.has(bot.id), 'A concurrent file/image job must stay busy');
sandbox.workingThreadBotId = null;
sandbox.finishBackgroundWork(bot);
assert(!sandbox.workingBotIds.has(bot.id));
assert.equal(sandbox.backgroundWorkCounts.size, 0);
console.log('Execution feedback lifecycle tests passed');
