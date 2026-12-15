'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeRoot, resolveInWorkspace, assertExistingInWorkspace } = require('../desktop/workspace-policy');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grokbot-workspace-'));
const realRoot = normalizeRoot(root);
const inside = path.join(root, 'notes.txt');
fs.writeFileSync(inside, 'inside');
assert.equal(realRoot, fs.realpathSync(root));
assert.equal(resolveInWorkspace(root, 'reports/summary.md'), path.join(realRoot, 'reports', 'summary.md'));
assert.equal(assertExistingInWorkspace(root, 'notes.txt'), fs.realpathSync(inside));
assert.throws(() => resolveInWorkspace(root, '../outside.txt'), /工作目录/);
assert.throws(() => resolveInWorkspace(root, path.join(path.parse(root).root, 'tmp', 'outside.txt')), /相对路径/);
console.log('Workspace policy tests passed');
