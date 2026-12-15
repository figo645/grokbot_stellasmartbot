'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { normalizeCommandSpec, commandRisk, executeWorkspaceCommand } = require('../desktop/command-policy');

assert.deepEqual(normalizeCommandSpec({ command: 'git', args: ['status', '--short'] }), { command: 'git', args: ['status', '--short'] });
assert.throws(() => normalizeCommandSpec({ command: 'bash', args: ['-c', 'whoami'] }), /允许范围/);
assert.throws(() => normalizeCommandSpec({ command: 'ls', args: ['../'] }), /工作目录外/);
assert.throws(() => normalizeCommandSpec({ command: 'ls', args: ['/tmp'] }), /工作目录外/);
assert.match(commandRisk({ command: 'rm', args: ['file.txt'] }), /修改或删除/);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grokbot-command-policy-'));
executeWorkspaceCommand(root, { command: 'node', args: ['--version'] }, { timeoutMs: 5000 })
  .then(result => {
    assert.equal(result.exitCode, 0);
    assert.match(result.stdout, /^v\d+/);
    console.log('Workspace command policy tests passed');
  })
  .catch(error => { console.error(error); process.exitCode = 1; });
