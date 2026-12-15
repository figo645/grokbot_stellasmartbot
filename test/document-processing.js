'use strict';
const assert = require('node:assert/strict');
const { chunkDocument, processDocuments } = require('../document-processing');

const source = ('页码与换行保留。\n' + '内容'.repeat(12000) + '\n').repeat(3);
const chunks = chunkDocument(source, 9000);
assert.ok(chunks.length > 1, 'long content is split into multiple model-sized pieces');
assert.equal(chunks.join(''), source, 'chunking preserves every source character and ordering');
assert.ok(chunks.every(chunk => chunk.length <= 9000));

(async () => {
  const calls = [];
  const result = await processDocuments([{ name: 'long.pdf', text: source }], '提取重点', async part => {
    calls.push(part);
    return part.mode === 'compress' ? '合并提要' : '第' + part.index + '段要点';
  }, { maxSummaryChars: 20 });
  assert.equal(result.chunkCount, chunks.length);
  assert.ok(calls.filter(call => call.mode === 'extract').length === chunks.length);
  assert.ok(calls.some(call => call.mode === 'compress'), 'large sets of chunk notes are compressed without dropping the workflow');
  assert.ok(calls.filter(call => call.mode === 'extract').every(call => call.name === 'long.pdf'));
  assert.match(result.text, /综合提要/);
  console.log('Long document chunking tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
