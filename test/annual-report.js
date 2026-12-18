'use strict';

const assert = require('node:assert/strict');
const { generateAnnualReport, validateSummary } = require('../annual-report');

const summary = {
  title: '把认真留给值得的事', introduction: '这份总结来自有限的共同对话。',
  questions: [{ text: '双端记忆是否一致', weight: 8 }], traits: [{ text: '认真', weight: 7 }],
  abilities: [{ name: '系统思维', strength: '关注跨端一致性', improvement: '先列验收条件', evidence: '讨论共享后台' }],
  score: 85, deductions: [{ reason: '验收标准可更早明确', points: 15, evidence: '协作中的观察，待用户核对' }]
};

async function main() {
  const calls = [];
  const stages = [];
  const result = await generateAnnualReport({
    year: 2026, directorId: 'director', base: 'https://test.invalid/v3', key: 'test-key', model: 'test-model', mode: 'responses',
    signal: new AbortController().signal, memories: [], botMemories: id => [{ botId: id, content: '私有记忆' }], progress: (text, workers, discussion) => stages.push(structuredClone({ text, workers, discussion })),
    bots: [
      { id: 'one', name: '研究员', role: '研究', color: '#123456', messages: [{ role: 'user', content: '双端记忆是否一致', time: Date.UTC(2026, 10, 1) }, { role: 'user', content: '上年消息', time: Date.UTC(2025, 1, 1) }] },
      { id: 'director', name: '总监', role: '协调', color: '#654321', messages: [] }
    ],
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      const context = JSON.parse(body.input[1].content);
      calls.push({ url, body, context });
      let output = '本批用户关注双端共享记忆。';
      if (context.bot && !context.messages) output = JSON.stringify({ impression: '认真而细致', message: '愿你的认真也被温柔回应。', expectation: '把目标逐一实现。', discussion: '赞同同事的观察，补充关注验收。', questions: '双端记忆是否一致', evidence: '资料有限' });
      if (context.observations) output = JSON.stringify(summary);
      if (context.stage === 'coordination') output = JSON.stringify(calls.filter(call => call.context.stage === 'coordination').length === 1 ? { message: '研究员，请核对验收的例子。', action: 'invite', botId: 'one', request: '请补充具体例子，不要推断经营绩效。' } : { message: '补充已核对，可以按共识定稿。', action: 'finalize' });
      return { ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: output }] }] }) };
    }
  });
  assert.equal(result.observations.length, 2);
  assert.equal(result.birthday, '01-03');
  assert.equal(result.conversationCount, 1);
  assert.equal(calls.length, 8);
  assert.equal(calls.find(call => call.context.messages).context.messages.length, 1, 'only selected-year conversations are summarized');
  const initialDirector = calls.find(call => call.context.bot?.id === 'director');
  assert.equal(initialDirector.context.colleagues[0].name, '研究员', 'later Bots receive earlier discussion');
  assert.equal(JSON.parse(initialDirector.context.privateMemories)[0].botId, 'director', 'private memory is scoped to the speaker');
  const revision = calls.find(call => call.context.stage === 'revision');
  assert.equal(revision.context.bot.id, 'one', 'director chooses the next speaker');
  assert.match(revision.context.discussion, /研究员，请核对验收的例子/, 'speaker sees director feedback');
  assert.equal(calls.at(-1).context.observations.length, 2);
  assert.match(calls.at(-1).context.discussion, /补充已核对/, 'final artifact uses the agreed discussion');
  assert.deepEqual(stages[0].workers, ['director']);
  assert.ok(stages.some(stage => stage.workers.includes('one')));
  assert.equal(result.discussion.length, 6, 'opening, contributions, director feedback and revision are retained');
  assert.throws(() => validateSummary({ ...summary, score: 90 }), /不一致/);
  assert.throws(() => validateSummary({ ...summary, abilities: [] }), /abilities/);
  assert.throws(() => validateSummary({ ...summary, questions: [{ text: '问题', weight: 50 }] }), /词墙/);
  let decisions = 0;
  let finalized = false;
  await assert.rejects(() => generateAnnualReport({
    year: 2026, directorId: 'director', base: 'https://test.invalid/v3', key: 'test', model: 'test', mode: 'responses',
    signal: new AbortController().signal, memories: [], botMemories: () => [], progress() {},
    bots: [{ id: 'director', name: '总监', role: '协调', messages: [] }],
    fetchImpl: async (_url, options) => {
      const context = JSON.parse(JSON.parse(options.body).input[1].content);
      let output = '请大家共同商议。';
      if (context.bot) output = JSON.stringify({ impression: '认真', message: '愿你更好', expectation: '共同成长', discussion: '证据不足，仍需核对。', questions: '怎样验收', evidence: '资料有限' });
      if (context.stage === 'coordination') { decisions++; output = JSON.stringify({ message: '还需要核对。', action: 'invite', botId: 'director', request: '再核对资料' }); }
      if (context.observations && !context.stage) finalized = true;
      return { ok: true, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: output }] }] }) };
    }
  }), /安全预算/);
  assert.equal(decisions, 24);
  assert.equal(finalized, false, 'budget exhaustion must not fabricate consensus or a final report');
  console.log('Annual report discussion and validation tests passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
