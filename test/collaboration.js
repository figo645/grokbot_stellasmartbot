'use strict';

const assert = require('node:assert/strict');
const { collaborate } = require('../collaboration');

async function main() {
  const requests = [];
  const events = [];
  const assignedTasks = [{ id: 'r-1', name: '早间简报', task: '总结行业新闻', enabled: true, nextRunAt: 1797296400000, timezone: 'Asia/Shanghai', lastStatus: 'completed' }];
  const queue = [
    { output: [{ type: 'function_call', call_id: 'call-1', name: 'contact_bot', arguments: JSON.stringify({ bot_id: 'account', message: '请核对团队成员清单；只报告你实际知道的信息。' }) }] },
    { output: [{ type: 'message', content: [{ type: 'output_text', text: '我没有后台账号状态数据，因此无法核实在线状态。' }] }] },
    { output: [{ type: 'message', content: [{ type: 'output_text', text: '我已咨询 Account Manager。它说明没有账号状态数据，无法核实在线情况。' }] }] }
  ];
  await collaborate({
    team: [{ id: 'chief', name: 'Chief of Staff', role: 'coordinate work' }, { id: 'account', name: 'Account Manager', role: 'manage accounts' }],
    activeId: 'chief', messages: [{ role: 'user', content: '问问 Account Manager 团队账号状态' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => events.push(event),
    botMemories: id => id === 'chief'
      ? [{ category: 'rapport', content: 'CHIEF_PRIVATE_MEMORY_ONLY' }]
      : [{ category: 'work-history', content: 'ACCOUNT_PRIVATE_MEMORY_ONLY' }],
    conversationForBot: id => id === 'account' ? {
      messages: [
        { role: 'user', content: 'ACCOUNT_CONVERSATION_HISTORY_SENTINEL: 我和用户聊过钢琴曲与圣诞插画。' },
        { role: 'assistant', content: '我们一起完成了几项创作。' }
      ],
      summary: null
    } : null,
    tasksForBot: id => id === 'chief' ? assignedTasks : [],
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://provider.invalid/v3/responses');
      const body = JSON.parse(options.body);
      requests.push(body);
      if (requests.length === 1) {
        assert.ok(body.input[0].content.includes('CHIEF_PRIVATE_MEMORY_ONLY'));
        assert.ok(!body.input[0].content.includes('ACCOUNT_PRIVATE_MEMORY_ONLY'), 'A Bot cannot see a teammate private memory before a conversation');
        assert.match(body.input[0].content, /Bot memory privacy and exchange rule/);
      }
      if (requests.length === 2) {
        assert.ok(body.input[0].content.includes('ACCOUNT_PRIVATE_MEMORY_ONLY'), 'The contacted Bot receives only its own retrieved memory');
        assert.match(body.input[0].content, /cannot see the caller's memories/);
        assert.ok(body.input.some(message => JSON.stringify(message).includes('ACCOUNT_CONVERSATION_HISTORY_SENTINEL')), 'The contacted Bot analyzes its own conversation history before replying');
        assert.ok(body.input[0].content.includes('inspect your own conversation history'));
      }
      const next = queue.shift();
      return { ok: true, status: 200, json: async () => next };
    }
  });
  assert.equal(requests.length, 3, 'main Bot → teammate → main Bot');
  assert.equal(requests[0].tools[0].type, 'web_search');
  assert.ok(requests[0].tools.some(tool => tool.name === 'list_bots'));
  assert.ok(requests[0].tools.some(tool => tool.name === 'list_my_tasks'));
  assert.ok(requests[0].tools.some(tool => tool.name === 'contact_bot'));
  assert.ok(requests[0].tools.some(tool => tool.name === 'assign_task_to_bot'));
  assert.ok(requests[0].input[0].content.includes('早间简报'));
  assert.ok(requests[1].input[0].content.includes('Account Manager'));
  assert.equal(requests[2].input.at(-1).type, 'function_call_output');
  assert.ok(events.some(e => e.collaboration?.status === 'completed' && e.collaboration.name === 'Account Manager'));
  assert.ok(events.some(e => e.choices?.[0]?.delta?.content?.includes('我已咨询')));

  let directorRequest;
  await collaborate({
    team: [{ id: 'director', name: 'Director', role: '协调团队', isDirector: true }], activeId: 'director',
    messages: [{ role: 'user', content: '今天有点累，想随便聊聊。' }], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit() {}, webSearch: false,
    fetchImpl: async (url, options) => {
      directorRequest = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '那我陪你缓一会儿。' }] }] }) };
    }
  });
  assert.match(directorRequest.input[0].content, /gentle, companionable presence/);
  assert.match(directorRequest.input[0].content, /not act as a therapist/);
  assert.match(directorRequest.input[0].content, /director status are changeable work settings/);
  assert.match(directorRequest.input[0].content, /update_my_workspace_profile/);
  assert.match(directorRequest.input[0].content, /update_my_growth_profile/);

  let taskLookupCalls = 0;
  const taskRequests = [];
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: 'coordinate' }], activeId: 'chief',
    messages: [{ role: 'user', content: '我等下有什么定时任务？' }], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses',
    signal: new AbortController().signal, emit() {}, tasksForBot: id => { assert.equal(id, 'chief'); return assignedTasks; },
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body); taskRequests.push(body); taskLookupCalls++;
      if (taskLookupCalls === 1) return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'tasks-1', name: 'list_my_tasks', arguments: '{}' }] }) };
      assert.equal(body.input.at(-1).type, 'function_call_output');
      assert.ok(body.input.at(-1).output.includes('Asia/Shanghai'));
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '我有一个早间简报任务。' }] }] }) };
    }
  });
  assert.ok(taskRequests[0].tools.some(tool => tool.name === 'list_my_tasks'));

  const meetingEvents = [];
  const meetingRequests = [];
  let speakerTurn = 0;
  await collaborate({
    team: [{ id: 'chief', name: 'Chief of Staff', role: '主持会议' }, { id: 'account', name: 'Account Manager', role: '管理客户' }, { id: 'scout', name: 'Talent Scout', role: '分析人才' }],
    activeId: 'chief', messages: [{ role: 'user', content: '请召集团队开会讨论客户流失风险。我觉得重点是识别价格、服务和产品适配方面的流失原因。' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => meetingEvents.push(event),
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      meetingRequests.push(body);
      let response;
      if (meetingRequests.length === 1) {
        response = { output: [{ type: 'function_call', call_id: 'meet-1', name: 'start_meeting', arguments: JSON.stringify({ topic: '客户流失风险', bot_ids: ['account', 'scout'] }) }] };
      } else if (meetingRequests.length < 4) {
        speakerTurn++;
        response = { output: [{ type: 'message', content: [{ type: 'output_text', text: '观点 ' + speakerTurn }] }] };
      } else {
        response = { output: [{ type: 'message', content: [{ type: 'output_text', text: '会议结论与方案' }] }] };
      }
      return { ok: true, status: 200, json: async () => response };
    }
  });
  assert.equal(meetingEvents.filter(e => e.meeting?.status === 'contribution').length, 2, 'participatory meeting yields after one round');
  assert.ok(meetingEvents.some(e => e.meeting?.status === 'awaiting_user'));
  assert.equal(meetingRequests.length, 3, 'participatory mode stops after attendee contributions without a host-generated final verdict');
  assert.ok(meetingEvents.some(e => e.choices?.[0]?.delta?.content.includes('你怎么看')));
  assert.ok(meetingRequests[1].input[1].content.includes('用户的开场观点') || meetingRequests[1].input[1].content.includes('User\'s opening view'), 'meeting brief includes the user\'s view');
  const resumedMeetingEvents = [];
  let resumedCalls = 0;
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: '主持' }, { id: 'account', name: 'Account Manager', role: '客户分析' }], activeId: 'chief',
    messages: [
      { role: 'assistant', content: '[TEAM_MEETING_START] 新产品方向' },
      { role: 'assistant', content: '[Account Manager] 第一轮观点：先访谈目标客户验证痛点。' },
      { role: 'assistant', content: '以上是大家第一轮的看法。你怎么看？可以直接补充。' },
      { role: 'user', content: '我觉得应该先聚焦现有企业客户，不要先做大众产品。' }
    ], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => resumedMeetingEvents.push(event),
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body); resumedCalls++;
      if (resumedCalls === 1) return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'meet-next-round', name: 'start_meeting', arguments: JSON.stringify({ topic: '新产品方向', bot_ids: ['account'] }) }] }) };
      assert.ok(body.input[1].content.includes('先访谈目标客户'), 'resumed meeting retains earlier Bot contributions');
      assert.ok(body.input[1].content.includes('现有企业客户'), 'resumed meeting includes the latest user interjection');
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '收到，我会按企业客户优先来评估。' }] }] }) };
    }
  });
  assert.equal(resumedMeetingEvents.filter(event => event.meeting?.status === 'contribution').length, 1, 'resumed user-led meeting speaks one round then pauses');
  assert.ok(resumedMeetingEvents.some(event => event.choices?.[0]?.delta?.content.includes('你怎么看')));

  const waitingEvents = [];
  let waitingCalls = 0;
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: '主持' }, { id: 'account', name: 'Account Manager', role: '分析客户' }],
    activeId: 'chief', messages: [{ role: 'user', content: '请召集大家讨论客户流失问题。如果我授权你们自己讨论，那么才讨论。' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => waitingEvents.push(event),
    fetchImpl: async () => {
      waitingCalls++;
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'meet-wait', name: 'start_meeting', arguments: JSON.stringify({ topic: '客户流失问题', bot_ids: ['account'] }) }] }) };
    }
  });
  assert.equal(waitingCalls, 0, 'meeting request waits for the user before even asking the model to convene teammates');
  assert.equal(waitingEvents.filter(event => event.meeting).length, 0, 'no Bot-only meeting is started without user input');
  assert.match(waitingEvents.find(event => event.choices)?.choices[0].delta.content || '', /你的意见/);

  let contactWasMade = false;
  const contactEvents = [];
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: '主持' }, { id: 'account', name: 'Account Manager', role: '分析客户' }],
    activeId: 'chief', messages: [{ role: 'user', content: '召集大家开会，问Account Manager客户流失的问题' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => contactEvents.push(event),
    fetchImpl: async () => {
      if (contactWasMade) throw new Error('should not send teammate contact before user input');
      contactWasMade = true;
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'contact-for-meeting', name: 'contact_bot', arguments: JSON.stringify({ bot_id: 'account', message: '请分析客户流失问题' }) }] }) };
    }
  });
  assert.equal(contactWasMade, false, 'the model is not called, so it cannot silently convert a meeting request into a teammate contact');
  assert.equal(contactEvents.filter(event => event.collaboration).length, 0, 'meeting contact is deferred until the user gives a view or permission');
  assert.match(contactEvents.find(event => event.choices)?.choices[0].delta.content || '', /你的意见/);

  const acknowledgmentEvents = [];
  let acknowledgmentCalls = 0;
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: '主持' }, { id: 'account', name: 'Account Manager', role: '分析客户' }],
    activeId: 'chief', messages: [
      { role: 'assistant', content: '关于客户流失问题，你怎么看？请告诉我你的意见。' },
      { role: 'user', content: '好的' }
    ], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => acknowledgmentEvents.push(event),
    fetchImpl: async () => {
      acknowledgmentCalls++;
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'meet-ack', name: 'start_meeting', arguments: JSON.stringify({ topic: '客户流失问题', bot_ids: ['account'] }) }] }) };
    }
  });
  assert.equal(acknowledgmentCalls, 1, 'a bare acknowledgement is not a user opinion or Bot-only authorization');
  assert.equal(acknowledgmentEvents.filter(event => event.meeting).length, 0);

  for (const prompt of ['请召集团队讨论客户流失风险', '不要让你们自己讨论，先问我', '请召集大家开会，如果我授权你们自己讨论，那么才讨论', '你们先自己讨论客户流失问题']) {
    let calls = 0;
    const seen = [];
    await collaborate({
      team: [{ id: 'chief', name: 'Chief', role: '主持' }, { id: 'account', name: 'Account', role: '客户' }],
      activeId: 'chief', messages: [{ role: 'user', content: prompt }],
      model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
      emit: event => seen.push(event),
      fetchImpl: async () => {
        calls++;
        return { ok: true, status: 200, json: async () => calls === 1
          ? { output: [{ type: 'function_call', call_id: 'permission', name: 'start_meeting', arguments: JSON.stringify({ topic: '客户流失', bot_ids: ['account'] }) }] }
          : { output: [{ type: 'message', content: [{ type: 'output_text', text: '观点或结论' }] }] } };
      }
    });
    const autonomous = prompt === '你们先自己讨论客户流失问题';
    assert.equal(seen.filter(event => event.meeting?.status === 'contribution').length, autonomous ? 2 : 0, prompt);
    assert.equal(calls === 0, prompt !== '不要让你们自己讨论，先问我' && !autonomous, 'only a specific Bot-only authorization bypasses the pre-meeting question: ' + prompt + ' (calls=' + calls + ')');
  }

  const memoryEvents = [];
  let persistedMemory = null;
  let memoryCalls = 0;
  await collaborate({
    team: [{ id: 'chief', name: 'Chief', role: 'coordinate' }], activeId: 'chief',
    messages: [{ role: 'user', content: '请记住我更喜欢简洁的中文回复' }], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses',
    signal: new AbortController().signal, emit: event => memoryEvents.push(event),
    memories: () => [{ id: 'mem-pref', content: '用户喜欢中文', tags: ['偏好'] }],
    saveMemory: memory => { persistedMemory = memory; return { id: 'mem-new', ...memory }; },
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      memoryCalls++;
      if (memoryCalls === 1) {
        assert.ok(body.input[0].content.includes('用户喜欢中文'));
        return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'save-1', name: 'save_memory', arguments: JSON.stringify({ content: '用户更喜欢简洁的中文回复', tags: ['回答偏好'] }) }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '好的，我会记住这个偏好。' }] }] }) };
    }
  });
  assert.equal(persistedMemory.content, '用户更喜欢简洁的中文回复');
  assert.ok(memoryEvents.some(e => e.memory?.status === 'saved'));

  let botMemoryCalls = 0;
  let persistedBotMemory = null;
  const botMemoryEvents = [];
  const botMemoryRequests = [];
  await collaborate({
    team: [{ id: 'writer', name: 'Writer', role: '写作与方案' }, { id: 'analyst', name: 'Analyst', role: '分析' }], activeId: 'writer',
    messages: [{ role: 'user', content: '以后所有方案先做小范围验证，再考虑扩展。' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => botMemoryEvents.push(event),
    botMemories: (botId, query) => { assert.equal(botId, 'writer'); assert.match(query, /方案/); return [{ id: 'bm-1', botId, category: 'voice', content: '先给结论，再列要点。' }]; },
    saveBotMemory: memory => { persistedBotMemory = memory; return { id: 'bm-new', ...memory }; },
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body); botMemoryRequests.push(body); botMemoryCalls++;
      if (botMemoryCalls === 1) {
        assert.ok(body.input[0].content.includes('先给结论，再列要点。'));
        return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'bot-memory-1', name: 'remember_bot_memory', arguments: JSON.stringify({ category: 'context', content: '用户希望方案先小范围验证，再逐步扩展。' }) }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '明白，我会先按小范围验证来设计。' }] }] }) };
    }
  });
  assert.equal(persistedBotMemory.botId, 'writer', 'automatic memory is scoped to the current Bot');
  assert.equal(persistedBotMemory.category, 'context');
  assert.ok(botMemoryEvents.some(event => event.botMemory?.status === 'saved'));
  assert.ok(botMemoryRequests[0].tools.some(tool => tool.name === 'remember_bot_memory'));

  let sensitiveBotMemoryCalls = 0;
  const sensitiveBotMemoryEvents = [];
  await collaborate({
    team: [{ id: 'writer', name: 'Writer', role: '写作与方案' }], activeId: 'writer',
    messages: [{ role: 'user', content: '请读取这份配置并总结。' }], model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit: event => sensitiveBotMemoryEvents.push(event),
    saveBotMemory: () => { throw new Error('Sensitive memory must not reach persistence'); },
    fetchImpl: async () => {
      sensitiveBotMemoryCalls++;
      if (sensitiveBotMemoryCalls === 1) return { ok: true, status: 200, json: async () => ({ output: [{ type: 'function_call', call_id: 'sensitive-memory', name: 'remember_bot_memory', arguments: JSON.stringify({ category: 'context', content: '配置中包含 API key，使用 Ark 接口。' }) }] }) };
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '我已总结配置，敏感值未保存。' }] }] }) };
    }
  });
  assert.equal(sensitiveBotMemoryCalls, 2, 'skipping a sensitive memory continues the model turn');
  assert.ok(sensitiveBotMemoryEvents.some(event => event.botMemory?.status === 'skipped'));
  assert.ok(!sensitiveBotMemoryEvents.some(event => event.collaboration?.status === 'failed'));

  let visualRequest;
  await collaborate({
    team: [{ id: 'viewer', name: 'Viewer', role: '视觉分析' }], activeId: 'viewer',
    messages: [{ role: 'user', content: [{ type: 'text', text: '请分析图中的结构关系' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } }] }],
    model: 'vision-test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit() {}, webSearch: false,
    fetchImpl: async (url, options) => {
      visualRequest = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text: '图中是分层结构图。' }] }] }) };
    }
  });
  const visualContent = visualRequest.input.find(item => item.role === 'user').content;
  assert.deepEqual(visualContent[0], { type: 'input_text', text: '请分析图中的结构关系' });
  assert.deepEqual(visualContent[1], { type: 'input_image', image_url: 'data:image/jpeg;base64,AA==' }, 'image attachment is transmitted as a Responses API visual input');

  const manualCancel = new AbortController();
  setTimeout(() => manualCancel.abort(new Error('用户取消')), 15);
  await assert.rejects(() => collaborate({
    team: [{ id: 'writer', name: 'Writer', role: '视觉分析' }], activeId: 'writer',
    messages: [{ role: 'user', content: [{ type: 'text', text: '分析这张图' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } }] }],
    model: 'text-only', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: new AbortController().signal,
    emit() {}, fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'input_image is not supported by this model' } }) })
  }), /不支持图片输入/, 'unsupported visual models yield an actionable Chinese error');

  await assert.rejects(() => collaborate({
    team: [{ id: 'writer', name: 'Writer', role: '' }], activeId: 'writer', messages: [{ role: 'user', content: 'hello' }],
    model: 'test', base: 'https://provider.invalid/v3', key: 'test', mode: 'responses', signal: manualCancel.signal,
    emit() {},
    fetchImpl: async (url, options) => new Promise((resolve, reject) => {
      const keepAlive = setTimeout(() => {}, 1000);
      options.signal.addEventListener('abort', () => { clearTimeout(keepAlive); reject(options.signal.reason); }, { once: true });
    })
  }), /用户取消/);

  await assert.rejects(() => collaborate({
    team: [{ id: 'chief', name: 'Chief', role: '' }], activeId: 'missing', messages: [], model: 'test', base: '', key: 'test', mode: 'responses', signal: new AbortController().signal, emit() {}
  }), /Active Bot not found/);
  console.log('collaboration flow tests passed');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
