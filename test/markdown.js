'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../public/markdown.js'), 'utf8');
const window = {};
vm.runInNewContext(source, { window });

const html = window.MD.render('查看[年度惊喜报告](/annual-report.html?id=annual_123)。');
assert.match(html, /<a href="\/annual-report\.html\?id=annual_123" target="_blank" rel="noopener">年度惊喜报告<\/a>/);
assert.doesNotMatch(window.MD.render('[外链](//example.com)'), /<a\s/);
assert.doesNotMatch(window.MD.render('[危险](javascript:alert\(1\))'), /<a\s/);
assert.match(window.MD.render('[文档](https://example.com/report)'), /<a href="https:\/\/example\.com\/report"/);
console.log('Markdown relative and external link tests passed');
