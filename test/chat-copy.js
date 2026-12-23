'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const helpers = source.slice(source.indexOf('  function copyText('), source.indexOf('  function flashCopied('));

async function checkClipboard(clipboard, fallbackSuccess, expectSuccess) {
  let copied = 0, failed = 0, restored = false, removed = false;
  const context = {
    navigator: { clipboard }, UI_ZH: true,
    flashCopied() { copied++; }, toast() { failed++; },
    document: {
      activeElement: { focus() { restored = true; } },
      body: { appendChild() {}, removeChild() { removed = true; } },
      createElement() { return { style: {}, focus() {}, select() {} }; },
      execCommand() { return fallbackSuccess; }
    }
  };
  vm.runInNewContext(helpers, context);
  await context.copyWithFeedback('测试内容', {});
  assert.equal(copied, expectSuccess ? 1 : 0);
  assert.equal(failed, expectSuccess ? 0 : 1);
  if (!clipboard) { assert.ok(removed); assert.ok(restored); }
}

(async () => {
  assert.ok(source.includes("'<div class=\"msg-actions\" data-idx=\"' + i + '\">'"), 'assistant action group carries its message index');
  let value;
  await checkClipboard({ writeText: async text => { value = text; } }, false, true);
  assert.equal(value, '测试内容');
  await checkClipboard({ writeText: async () => { throw new Error('denied'); } }, true, true);
  await checkClipboard({ writeText() { throw new Error('blocked'); } }, true, true);
  await checkClipboard(undefined, true, true);
  await checkClipboard(undefined, false, false);
  console.log('Chat copy regression tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
