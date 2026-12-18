'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function run(reports, fail) {
  const elements = {};
  function element() {
    const classes = new Set();
    return { style: {}, setAttribute() {}, append() {}, textContent: '', classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, contains(name) { return classes.has(name); } }, showModal() { this.open = true; }, close() { this.open = false; } };
  }
  ['btn-annual-report'].forEach(id => { elements[id] = element(); });
  const created = [];
  const document = { body: element(), hidden: false, addEventListener() {}, getElementById: id => elements[id], createElement() { const el = element(); created.push(el); return el; } };
  const window = { addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/annual-report-launch.js'), 'utf8'), {
    document, window, setInterval() {}, fetch: async () => ({ ok: !fail, json: async () => ({ reports }) })
  });
  await new Promise(resolve => setImmediate(resolve));
  return { elements, frame: created[2] };
}

(async () => {
  let ui = await run([{ id: 'new', year: 2026, status: 'paused' }, { id: 'saved', year: 2025, status: 'completed' }]);
  ui.elements['btn-annual-report'].onclick();
  assert.equal(ui.frame.src, '/annual-report.html', 'annual report opens from the menu');
  ui = await run([{ id: 'pending', year: 2026, status: 'generating' }]);
  console.log('Annual report permanent entry tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
