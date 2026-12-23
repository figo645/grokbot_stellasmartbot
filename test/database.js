'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const testDbRoot = path.join(os.tmpdir(), 'grokbot-test-' + process.pid);
process.env.MASTER_SQLITE_PATH = path.join(testDbRoot, 'master.sqlite');
process.env.RUNTIME_SQLITE_PATH = path.join(testDbRoot, 'runtime.sqlite');
process.env.LEGACY_SQLITE_PATH = path.join(testDbRoot, 'no-legacy.sqlite');
const database = require('../database');

assert.deepEqual(database.readState(), { initialized: false, state: null });
database.replaceState({
  bots: [
    { id: 'bot-one', name: 'Planner', role: 'Plans projects', color: '#123456', avatarShape: 'hexagon', isDirector: true, officeName: '12F · Strategy Studio', officeDescription: 'A quiet planning room.', personalityTraits: ['好奇', '耐心'], interactionNotes: '先听清需求。', growthSummary: '擅长把复杂任务拆解。', messages: [{ role: 'user', content: 'Persist me', time: 1 }] },
    { id: 'bot-two', name: 'Writer', role: 'Writes', color: '#654321', messages: [] }
  ],
  routines: [
    { id: 'routine-1', name: 'Weekly plan', freq: 'Every week', botId: 'bot-one' },
    { id: 'routine-live', name: 'Live run', task: 'Write a brief', freq: 'Daily', botId: 'bot-one', time: '09:00', timezone: 'UTC', weekday: 1, anchorDate: '2026-01-05', enabled: true },
    { id: 'routine-once', name: 'One-time brief', task: 'Write one brief', freq: 'Once', botId: 'bot-one', time: '09:00', timezone: 'UTC', weekday: 1, anchorDate: '2026-01-06', enabled: true }
  ],
  active: 'bot-two', settings: { model: 'test-model', apiKey: 'must-not-persist' }, onboarded: true
});
const restored = database.readState();
const summaryHash = require('node:crypto').createHash('sha256').update(JSON.stringify([{ role: 'user', content: '旧话题' }])).digest('hex');
database.saveConversationSummary({ botId: 'bot-one', coveredCount: 1, sourceHash: summaryHash, summary: '旧话题摘要。' });
assert.equal(database.getConversationSummary('bot-one').coveredCount, 1, 'conversation summary and source range persist in runtime SQLite');
assert.equal(database.getConversationSummary('bot-two'), null, 'conversation summaries are isolated per Bot');
assert.equal(database.getBotConversation('bot-one').messages[0].content, 'Persist me', 'a Bot can load its own saved conversation history for a direct consultation');
assert.equal(database.getBotConversation('bot-two').messages.length, 0, 'conversation history lookup is scoped to exactly one Bot');
assert.equal(database.getBotConversation('bot-one').summary.summary, '旧话题摘要。', 'the Bot receives its own continuity summary when consulted');
assert.equal(database.getBotConversation('missing-bot'), null, 'archived or unknown Bots cannot load conversation context');
database.createAnnualReport('annual-test', 2026, 'bot-one');
assert.equal(database.getAnnualReport('annual-test').status, 'generating');
database.updateAnnualReport('annual-test', 'completed', '完成', { title: '年度寄语' });
assert.equal(database.getAnnualReport('annual-test').data.title, '年度寄语');
database.updateAnnualReport('annual-test', 'generating', '正在撰写', null, null, { workers: ['bot-1'], discussion: [{ name: 'Lucy', text: '先从日常观察开始。' }] });
assert.deepEqual(database.getAnnualReport('annual-test').workers, ['bot-1']);
assert.equal(database.listAnnualReports()[0].discussion[0].text, '先从日常观察开始。');
assert.equal(database.listAnnualReports()[0].id, 'annual-test');
assert.equal(database.getAnnualReport('missing'), null);
const yearEndDue = Date.parse('2027-01-01T00:05:00+08:00');
assert.equal(database.ensureAnnualReportTrigger(2026, yearEndDue).status, 'pending', 'the annual regeneration trigger is persisted before its due time');
assert.equal(database.ensureAnnualReportTrigger(2026, yearEndDue + 10).dueAt, yearEndDue, 'a yearly trigger cannot be silently rescheduled by repeated startup checks');
assert.equal(database.claimAnnualReportTrigger(2026), true);
assert.equal(database.claimAnnualReportTrigger(2026), false, 'a yearly trigger is claimed at most once');
database.finishAnnualReportTrigger(2026, 'completed', 'annual_year_end_2026', null);
assert.equal(database.annualReportTrigger(2026).status, 'completed');
const systemSkills = database.listSkills().filter(skill => skill.isSystem);
assert.ok(systemSkills.length >= 3, 'built-in Skills are seeded into the shared Skills pool');
assert.equal(systemSkills.every(skill => skill.status === 'published'), true, 'built-in Skills are available for automatic selection');
assert.equal(database.deleteSkill(systemSkills[0].id), false, 'built-in Skills cannot be deleted');
const revisedSystemSkill = database.updateSkill(systemSkills[0].id, { description: systemSkills[0].description + '（已编辑）' });
assert.equal(revisedSystemSkill.isSystem, true, 'built-in Skill remains protected after editing');
assert.ok(database.skillVersions(systemSkills[0].id).length >= 2, 'built-in Skill edits remain versioned');
const customSkill = database.createSkill({ name: '结构化复盘', description: '复盘任务', instructions: '先对照目标，再总结偏差。', tags: ['复盘'], scope: 'all', status: 'published' });
assert.equal(customSkill.isSystem, false, 'user-created Skills are distinguished from system defaults');
assert.ok(database.matchSkills('复盘目标偏差', 'bot-one').some(skill => skill.id === customSkill.id), 'published Skills can be matched to applicable tasks');
assert.equal(database.deleteSkill(customSkill.id), true, 'custom Skills can be soft-deleted');
const workflow = database.recordTaskWorkflow({ id: 'workflow-test', botId: 'bot-one', botName: 'Planner', task: '复盘本季度目标', status: 'completed', steps: [{ title: '任务路由', detail: '识别为复盘' }, { title: '结果交付', detail: '完成复盘' }], matchedSkillIds: [systemSkills[0].id], resultSummary: '完成季度复盘。', model: 'test-model', startedAt: 100, finishedAt: 200 });
assert.equal(database.getTaskWorkflow(workflow.id).steps.length, 2, 'completed task workflow persists its auditable steps');
assert.equal(database.getLatestTaskWorkflow('bot-one').id, workflow.id, 'the latest completed workflow is available to the same Bot');
assert.equal(database.getLatestTaskWorkflow('bot-two'), null, 'workflows are isolated per Bot');
assert.equal(restored.state.bots.length, 2);
assert.equal(restored.state.bots[0].messages[0].content, 'Persist me');
assert.equal(restored.state.bots[0].genderPresentation, 'female');
assert.equal(restored.state.bots[0].conversationStyle, 'playful');
assert.equal(restored.state.bots[0].avatarShape, 'hexagon', 'Bot avatar shape persists in master data');
assert.equal(restored.state.bots[0].isDirector, true, 'director pin persists in master data');
assert.equal(restored.state.bots[0].officeName, '12F · Strategy Studio', 'office identity persists in master data');
assert.deepEqual(restored.state.bots[0].personalityTraits, ['好奇', '耐心'], 'growth traits persist in master data');
assert.equal(database.readState().state.bots.find(bot => bot.id === 'bot-two').presence.affinity, 0, 'every Bot starts with zero hearts');
const happyPresence = database.updateBotPresence('bot-one', { mood: 'happy', affinity: 4, note: '完成了一次有意义的协作。' });
assert.equal(happyPresence.affinity, 4);
assert.equal(database.updateBotPresence('bot-one', { affinity: 150 }).affinity, 100, 'heart count is capped at 100');
assert.equal(database.readState().state.bots.find(bot => bot.id === 'bot-one').presence.mood, 'happy', 'presence is shared runtime state');
assert.equal(restored.state.routines[0].botId, 'bot-one');
assert.equal(restored.state.routines[1].enabled, true);
assert.equal(database.tasksForBot('bot-one').length, 3);
assert.equal(database.tasksForBot('bot-two').length, 0, 'task lists are scoped to the assigned Bot');
const delegatedTask = database.createBotTask({ assignedBotId: 'bot-two', assignedByBotId: 'bot-one', title: '选择办公室', instructions: '选择并保存自己的办公室与门牌。' });
assert.equal(database.listBotTasks('bot-two')[0].id, delegatedTask.id, 'a Bot can receive a persistent task from another Bot');
assert.equal(database.updateBotTask(delegatedTask.id, 'bot-two', { status: 'completed', result: '已保存 202 知识温室。' }).status, 'completed');
assert.equal(database.workItemsForBot('bot-two').some(task => task.id === delegatedTask.id && task.kind === 'delegated'), true, 'delegated tasks appear with a Bot’s work items');
assert.equal(database.tasksForBot('bot-one').find(task => task.id === 'routine-1').enabled, false, 'paused tasks remain visible to their Bot');
assert.equal(restored.state.active, 'bot-two');
assert.equal(restored.state.settings.apiKey, undefined);
const createdTeam = database.saveTeam({ name: '增长小队', botIds: ['bot-one', 'bot-two'] });
assert.equal(createdTeam.name, '增长小队');
assert.deepEqual(createdTeam.botIds, ['bot-one', 'bot-two'], 'team save returns its persisted members');
assert.equal(createdTeam.members.length, 2, 'team save returns joined member records');
assert.deepEqual(database.listTeams()[0].botIds, ['bot-one', 'bot-two']);
assert.throws(() => database.saveTeam({ name: '空小队', botIds: [] }), /1–30 Bots/, 'empty teams cannot be saved accidentally');
const updatedTeam = database.saveTeam({ id: createdTeam.id, name: '增长与内容小队', botIds: ['bot-two'] });
assert.equal(updatedTeam.version, 2, 'team membership changes are versioned');
database.selectTeam(createdTeam.id);
assert.equal(database.readState().state.activeTeam, createdTeam.id, 'selected team is shared server state');
assert.ok(database.masterRevisions({ entityType: 'team' }).some(revision => revision.entityId === createdTeam.id));
assert.equal(database.archiveTeam(createdTeam.id), true);
assert.equal(database.readState().state.activeTeam, null, 'archiving the selected team clears the selection');
const stableBotVersion = restored.state.bots[0].version;
database.replaceState(restored.state);
assert.equal(database.readState().state.bots[0].version, stableBotVersion, 'unchanged director and avatar settings do not create spurious revisions');
const avatarVersion = restored.state.bots[0].version;
const avatarUpdate = database.readState().state;
avatarUpdate.bots[0].avatarShape = 'star';
avatarUpdate.bots[0].color = '#fb3048';
database.replaceState(avatarUpdate);
const avatarSaved = database.readState().state.bots[0];
assert.equal(avatarSaved.avatarShape, 'star');
assert.equal(avatarSaved.color, '#fb3048');
assert.ok(avatarSaved.version > avatarVersion, 'avatar changes are versioned as master-data edits');
const movedOffice = database.updateBotWorkspaceProfile('bot-one', { officeName: '8F · Knowledge Lab', officeDescription: '知识库与研究资料工作室。' });
assert.equal(movedOffice.officeName, '8F · Knowledge Lab');
assert.equal(database.readState().state.bots.find(bot => bot.id === 'bot-one').officeName, '8F · Knowledge Lab', 'a Bot workspace profile persists in shared master data');
assert.ok(database.masterRevisions({ entityType: 'bot', entityId: 'bot-one' }).some(revision => revision.action === 'workspace-profile-updated'), 'workspace profile changes are versioned');
const grownProfile = database.updateBotWorkspaceProfile('bot-one', { personalityTraits: ['好奇', '务实', '耐心'], interactionNotes: '先给结论，再听取用户补充。', growthSummary: '已形成材料分层归纳的稳定工作习惯。' });
assert.deepEqual(grownProfile.personalityTraits, ['好奇', '务实', '耐心']);
assert.equal(database.readState().state.bots.find(bot => bot.id === 'bot-one').growthSummary, '已形成材料分层归纳的稳定工作习惯。');

const saved = database.saveMemory({ content: '用户偏好中文，喜欢简洁回复', tags: ['偏好'] });
assert.ok(database.searchMemories('希望用中文回答').some(memory => memory.id === saved.id));
assert.throws(() => database.saveMemory({ content: 'remember my API key: example-secret' }), /Secrets/);
assert.equal(database.deleteMemory(saved.id), true);
assert.equal(database.listMemories().length, 0);

const botMemory = database.saveBotMemory({ botId: 'bot-one', category: 'work-history', content: '我们共同完成过销售知识库方案，偏好先做小范围验证。' });
assert.equal(botMemory.source, 'automatic');
assert.equal(database.searchBotMemories('bot-one', '销售知识库').some(memory => memory.id === botMemory.id), true);
assert.equal(database.searchBotMemories('bot-two', '销售知识库').some(memory => memory.id === botMemory.id), false, 'Bot memories are private to their owner');
const duplicateBotMemory = database.saveBotMemory({ botId: 'bot-one', category: 'rapport', content: '我们共同完成过销售知识库方案，偏好先做小范围验证。' });
assert.equal(duplicateBotMemory.id, botMemory.id, 'identical memories are updated rather than duplicated');
const editedBotMemory = database.updateBotMemory(botMemory.id, { category: 'context', content: '我们做方案先从小范围验证开始。' });
assert.equal(editedBotMemory.content, '我们做方案先从小范围验证开始。');
assert.equal(database.listBotMemories('bot-one')[0].category, 'context');
assert.throws(() => database.createBotMemory({ botId: 'bot-one', content: 'API key: secret-value' }), /Secrets/);
assert.equal(database.deleteBotMemory(botMemory.id), true);
database.createBotMemory({ botId: 'bot-one', category: 'voice', content: '答复先给结论，再列要点。' });
const relationshipMemory = database.createBotMemory({ botId: 'bot-one', category: 'rapport', content: '用户需要倾诉时，先自然陪伴，不急着给方案。' });
database.createBotMemory({ botId: 'bot-two', category: 'rapport', content: '这是另一个 Bot 的专属互动习惯。' });
const continuityRecall = database.searchBotMemories('bot-one', '今天天气怎么样', 4);
assert.ok(continuityRecall.some(memory => memory.id === relationshipMemory.id), 'rapport persists across unrelated topics');
assert.ok(continuityRecall.some(memory => memory.category === 'voice'), 'voice persists across unrelated topics');
assert.ok(!continuityRecall.some(memory => memory.botId === 'bot-two'), 'continuity memories never cross Bot boundaries');
const workMemory = database.createBotMemory({ botId: 'bot-one', category: 'work-history', content: '上周我们讨论过经销商获客与广告素材的方案。' });
assert.ok(database.searchBotMemories('bot-one', '你还记得我们之前聊过什么吗', 8).some(memory => memory.id === workMemory.id), 'recall questions include recent work and context memories');
assert.equal(database.clearBotMemories('bot-one'), 3, 'a Bot memory collection can be cleared');
assert.equal(database.listBotMemories('bot-one').length, 0);

const now = Date.now();
database.setRoutineNext('routine-live', now - 1000);
const due = database.dueRoutines(now);
assert.ok(due.some(r => r.id === 'routine-live'));
const runId = database.claimRoutineRun(due.find(r => r.id === 'routine-live'), now, now + 86400000);
assert.ok(runId);
database.appendScheduledMessages('bot-one', '[Scheduled routine: Live run]\nWrite a brief', 'Brief complete', now, runId);
database.finishRoutineRun(runId, 'completed', 'Brief complete', null);
assert.ok(database.readState().state.bots[0].messages.some(m => m.routineRunId === runId));
assert.ok(database.routineUpdatesSince(0).some(run => run.id === runId));
assert.equal(database.tasksForBot('bot-one').find(task => task.id === 'routine-live').lastStatus, 'completed');
database.setRoutineNext('routine-live', now + 100);
const interruptedId = database.claimRoutineRun(due.find(r => r.id === 'routine-live'), now + 100, now + 86400100);
assert.ok(interruptedId);
assert.equal(database.recoverInterruptedRuns(now + 200), 1);
assert.equal(database.recentRoutineRuns('routine-live')[0].status, 'failed');
assert.ok(database.dueRoutines(now + 200).some(r => r.id === 'routine-live'), 'interrupted routine is re-queued');

database.setRoutineNext('routine-once', now - 1000);
const oneTime = database.dueRoutines(now).find(r => r.id === 'routine-once');
assert.ok(oneTime, 'one-time task is scheduled and becomes due');
const oneTimeRunId = database.claimRoutineRun(oneTime, now, null);
assert.ok(oneTimeRunId);
database.finishRoutineRun(oneTimeRunId, 'completed', 'One-time result', null);
assert.equal(database.unscheduledRoutines().some(r => r.id === 'routine-once'), false, 'completed one-time task is not re-scheduled');
assert.equal(database.listRoutines().find(r => r.id === 'routine-once').lastStatus, 'completed', 'completed one-time task remains available to display');
const staleClientState = database.readState().state;
const chatScheduled = database.createScheduledRoutine({
  id: 'routine-chat-created', name: 'Chat-scheduled brief', task: 'Summarize the news', freq: 'Once', botId: 'bot-one',
  time: '09:00', timezone: 'UTC', weekday: 1, anchorDate: '2026-01-07', enabled: true, nextRunAt: now + 60000
});
assert.equal(chatScheduled.id, 'routine-chat-created');
assert.ok(database.listRoutines().some(r => r.id === 'routine-chat-created'), 'server-created one-time task is available to the sidebar API');
database.replaceState(staleClientState);
assert.ok(database.readState().state.routines.some(r => r.id === 'routine-chat-created'), 'a stale client save cannot erase a newly scheduled task');
const observedState = database.readState().state;
database.replaceState(observedState); // once the UI has observed it, normal edits/deletes are authoritative
const editableTask = observedState.routines.find(r => r.id === 'routine-chat-created');
editableTask.freq = 'Every week';
editableTask.weekday = 3;
editableTask.anchorDate = '2026-01-07';
editableTask.enabled = true;
database.replaceState(observedState);
const convertedTask = database.readState().state.routines.find(r => r.id === 'routine-chat-created');
assert.equal(convertedTask.freq, 'Every week', 'one-time task definitions can be converted to recurring schedules');
assert.ok(convertedTask.version > chatScheduled.version, 'schedule conversion is versioned');
assert.ok(database.unscheduledRoutines().some(r => r.id === 'routine-chat-created'), 'converted task is re-armed for recurring scheduling');
const deleteState = database.readState().state;
deleteState.routines = deleteState.routines.filter(r => r.id !== 'routine-chat-created');
database.replaceState(deleteState);
assert.equal(database.readState().state.routines.some(r => r.id === 'routine-chat-created'), false, 'the task can still be explicitly deleted after the UI observes it');
console.log('SQLite state and memory tests passed');
