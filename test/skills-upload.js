'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/skills.js'), 'utf8');
function element() {
  const classes = new Set();
  return { value: '', innerHTML: '', textContent: '', disabled: false, open: true, listeners: {},
    classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
    addEventListener(name, handler) { this.listeners[name] = handler; }, setAttribute() {}, before() {}, after() {}, click() { this.clicked = true; } };
}
const elements = {};
const $ = selector => elements[selector] || (elements[selector] = element());
const document = { createElement: element, addEventListener() {} };
const context = vm.createContext({ $, document, window: { documentParserReady: Promise.resolve() }, state: { images: [] }, Promise });
const setup = source.slice(source.indexOf('  var dialog ='), source.indexOf('  function esc('));
const helpers = source.slice(source.indexOf('  function esc('), source.indexOf('  function time('));
const addFiles = source.slice(source.indexOf('  function addFiles('), source.indexOf('  function testSkill('));
vm.runInContext(setup + helpers + addFiles, context);
const file = name => ({ name, size: 15, lastModified: 1 });

(async () => {
  let calls = [];
  context.window.parseDocumentFile = async entry => { calls.push(entry.name); if (entry.name === 'bad.docx') throw new Error('损坏'); return entry.name.endsWith('.png') ? { kind: 'image', url: 'data:image/png;base64,test' } : { kind: 'text', text: '内容 ' + entry.name }; };
  const first = context.addFiles([file('one.pdf'), file('two.pptx')]);
  assert.equal($('#derive-skill').disabled, true, 'draft generation is blocked while files are being parsed');
  await first;
  assert.match($('#skill-material').value, /one.pdf/);
  assert.match($('#skill-material').value, /two.pptx/);
  assert.equal($('#derive-skill').disabled, false);
  await context.addFiles([file('one.pdf'), file('photo.png'), file('bad.docx'), file('three.xlsx')]);
  assert.equal(calls.filter(name => name === 'one.pdf').length, 1, 'duplicate successful files are not appended twice');
  assert.equal(context.state.images.length, 1, 'image files remain available to the visual model');
  assert.match($('#skill-source-ref').value, /one.pdf、two.pptx、photo.png、three.xlsx/);
  assert.doesNotMatch($('#skill-source-ref').value, /bad.docx/, 'failed files do not become successful sources');
  assert.match(context.uploadList.innerHTML, /解析失败：损坏/);
  assert.match($('#skill-material').value, /three.xlsx/, 'one failure does not interrupt the rest of a batch');
  context.dropZone.listeners.click();
  assert.equal($('#skill-file').clicked, true, 'keyboard/click alternative opens the multi-file picker');
  context.dropZone.listeners.dragenter({ dataTransfer: { types: ['Files'] }, preventDefault() {} });
  assert.equal(context.dropZone.classList.contains('drag-over'), true);
  context.dropZone.listeners.drop({ dataTransfer: { files: [file('drop-a.pdf'), file('drop-b.pdf')] }, preventDefault() {} });
  await context.uploadQueue;
  assert.match($('#skill-material').value, /drop-a.pdf/);
  assert.match($('#skill-material').value, /drop-b.pdf/);
  let finish, started;
  const parserStarted = new Promise(resolve => { started = resolve; });
  context.window.parseDocumentFile = () => new Promise(resolve => { finish = resolve; started(); });
  const pending = context.addFiles([file('stale.pdf')]);
  await parserStarted;
  context.resetUploads(); $('#skill-material').value = '';
  finish({ kind: 'text', text: '旧编辑器内容' }); await pending;
  assert.equal($('#skill-material').value, '', 'late completion cannot pollute a newly opened editor');
  assert.equal(context.uploadList.innerHTML, '');
  console.log('Skills multi-file drag/drop queue tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
