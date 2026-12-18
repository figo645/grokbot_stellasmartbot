'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stella-annual-api-'));
  let holdNextResponse = false;
  const mock = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const context = JSON.parse(body.input[1].content);
    let text = '用户反复确认共享记忆。';
    if (context.bot && !context.messages) text = JSON.stringify({ impression: '认真', message: '愿你被温柔回应。', expectation: '做好验收。', discussion: '赞同同事的观察。', questions: '双端是否一致', evidence: '来自对话' });
    if (context.observations) text = JSON.stringify({ title: '年度寄语', introduction: '有限的互动观察', questions: [{ text: '双端是否一致', weight: 5 }], traits: [{ text: '认真', weight: 7 }], abilities: [{ name: '系统思考', strength: '关注一致性', improvement: '明确验收', evidence: '对话' }], score: 80, deductions: [{ reason: '沟通效率', points: 20, evidence: '待验证观察' }] });
    if (context.stage === 'coordination') text = JSON.stringify({ message: '已核对现有资料，可以定稿；目前只有我一个成员，不虚构其他同事意见。', action: 'finalize' });
    if (holdNextResponse && context.bot) {
      holdNextResponse = false;
      await new Promise(resolve => { const timer = setTimeout(resolve, 1500); res.on('close', () => { clearTimeout(timer); resolve(); }); });
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }));
  });
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  const probe = http.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  let child;
  let logs = '';
  async function start() {
    child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port),
      MASTER_SQLITE_PATH: path.join(root, 'master.sqlite'), RUNTIME_SQLITE_PATH: path.join(root, 'runtime.sqlite'),
      LEGACY_SQLITE_PATH: 'disabled', CONFIG_ENV_PATH: path.join(root, 'no.env'),
      XAI_API_KEY: 'test-key', XAI_API_MODE: 'responses', XAI_BASE_URL: 'http://127.0.0.1:' + mock.address().port
    }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => { logs += data; }); child.stderr.on('data', data => { logs += data; });
    for (let attempt = 0; attempt < 100; attempt++) {
      try { if ((await fetch(origin + '/api/health')).ok) return; } catch {}
      if (child.exitCode !== null) throw new Error(logs);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('test server startup timed out: ' + logs);
  }
  async function stop() {
    if (child && child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill(); await exited;
    }
  }
  try {
    await start();
    const state = { bots: [{ id: 'director', name: '总监', role: '协调', color: '#123456', isDirector: true, messages: [] }], routines: [], settings: { model: 'test-model' }, onboarded: true };
    assert.equal((await fetch(origin + '/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) })).status, 200);
    const invalid = await fetch(origin + '/api/annual-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directorId: 'missing' }) });
    assert.equal(invalid.status, 400);
    const created = await fetch(origin + '/api/annual-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directorId: 'director', year: 2026 }) });
    assert.equal(created.status, 202);
    const { id } = await created.json();
    let report;
    for (let attempt = 0; attempt < 100; attempt++) {
      report = await fetch(origin + '/api/annual-reports/' + id).then(response => response.json());
      if (report.status !== 'generating') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(report.status, 'completed', report.error);
    assert.equal(report.data.birthday, '01-03');
    assert.equal(report.data.observations[0].name, '总监');
    assert.equal(Object.hasOwn(report, 'source'), false, 'conversation source data is not exposed by the report API');
    assert.equal(Object.hasOwn(report, 'checkpoint'), false, 'private evidence checkpoints are not exposed');
    assert.ok((await fetch(origin + '/annual-report.html').then(response => response.text())).includes('annual-report-view.js'));
    const originalData = report.data;
    holdNextResponse = true;
    const interrupted = await fetch(origin + '/api/annual-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directorId: 'director', year: 2026 }) }).then(response => response.json());
    for (let attempt = 0; attempt < 80; attempt++) {
      const current = await fetch(origin + '/api/annual-reports/' + interrupted.id).then(response => response.json());
      if (current.discussion.length) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    await fetch(origin + '/api/annual-reports/' + interrupted.id + '/pause', { method: 'POST' });
    let paused;
    for (let attempt = 0; attempt < 80; attempt++) {
      paused = await fetch(origin + '/api/annual-reports/' + interrupted.id).then(response => response.json());
      if (paused.status === 'paused') break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(paused.status, 'paused', 'pause saves a resumable checkpoint');
    assert.ok(paused.discussion.length, 'pause preserves the discussion transcript');
    await stop(); await start();
    paused = await fetch(origin + '/api/annual-reports/' + interrupted.id).then(response => response.json());
    assert.equal(paused.status, 'paused', 'paused discussion survives service restart');
    assert.equal((await fetch(origin + '/api/annual-reports/' + interrupted.id + '/resume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'test-model' }) })).status, 202);
    for (let attempt = 0; attempt < 100; attempt++) {
      report = await fetch(origin + '/api/annual-reports/' + interrupted.id).then(response => response.json());
      if (report.status !== 'generating') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(report.status, 'completed', report.error);
    holdNextResponse = true;
    const crashed = await fetch(origin + '/api/annual-reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directorId: 'director', year: 2026 }) }).then(response => response.json());
    for (let attempt = 0; attempt < 80; attempt++) {
      const current = await fetch(origin + '/api/annual-reports/' + crashed.id).then(response => response.json());
      if (current.discussion.length) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    await stop(); await start();
    paused = await fetch(origin + '/api/annual-reports/' + crashed.id).then(response => response.json());
    assert.equal(paused.status, 'paused', 'an unplanned service shutdown preserves a resumable discussion');
    assert.equal((await fetch(origin + '/api/annual-reports/' + crashed.id + '/resume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'test-model' }) })).status, 202);
    for (let attempt = 0; attempt < 100; attempt++) {
      report = await fetch(origin + '/api/annual-reports/' + crashed.id).then(response => response.json());
      if (report.status !== 'generating') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(report.status, 'completed', report.error);
    await stop(); await start();
    const restored = await fetch(origin + '/api/annual-reports/' + id).then(response => response.json());
    assert.deepEqual(restored.data, originalData, 'completed report persists across service restarts and clients');
    assert.ok((await fetch(origin + '/api/annual-reports').then(response => response.json())).reports.some(item => item.id === id));
    console.log('Annual report API generation and restart persistence tests passed');
  } finally { await stop(); await new Promise(resolve => mock.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
