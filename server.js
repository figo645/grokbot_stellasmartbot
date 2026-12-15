/**
 * GrokBot — open-source Grok (grok.com) clone
 *
 * A tiny Express server that:
 *   1. serves the static frontend in /public
 *   2. proxies chat/image requests to xAI (or any OpenAI-compatible endpoint)
 *      so the API key never has to be embedded in the page (optional BYOK mode)
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const { collaborate, validateTeam } = require('./collaboration');
const database = require('./database');
const { nextRunAt } = require('./scheduler');
const { parseScheduledRequest } = require('./public/task-intent');
const { processDocuments } = require('./document-processing');
const { normalizeRoot, resolveInWorkspace, assertExistingInWorkspace } = require('./desktop/workspace-policy');
const { normalizeCommandSpec, commandRisk, executeWorkspaceCommand } = require('./desktop/command-policy');

// ---------------------------------------------------------------------------
// Minimal .env loader (no extra dependency needed)
// ---------------------------------------------------------------------------
(function loadEnv() {
  const envPath = process.env.CONFIG_ENV_PATH || path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || m[1].startsWith('#')) continue;
    if (process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
})();

const app = express();
const PORT = process.env.PORT || 3060;
const HOST = process.env.HOST || '127.0.0.1';
// Settings accept an API *root*. Be forgiving of the common mistake of
// pasting the final `/responses` endpoint: this server appends the resource
// segment itself, so retaining it would produce `/responses/responses`.
function normalizeApiBase(value) {
  return String(value || '').trim().replace(/\/+$/, '').replace(/\/(?:responses|chat\/completions)$/i, '');
}
const DEFAULT_BASE = normalizeApiBase(process.env.XAI_BASE_URL || 'https://api.x.ai/v1');
const API_MODE = process.env.XAI_API_MODE || 'chat-completions';
const VISION_BASE = normalizeApiBase(process.env.VISION_BASE_URL || DEFAULT_BASE);
const VISION_MODEL = process.env.VISION_MODEL || '';
const VISION_API_MODE = process.env.VISION_API_MODE || 'responses';
const CODE_BASE = normalizeApiBase(process.env.CODE_BASE_URL || DEFAULT_BASE);
const CODE_MODEL = process.env.CODE_MODEL || '';
const CODE_API_MODE = process.env.CODE_API_MODE || 'chat-completions';
const CODE_API_KEY = process.env.CODE_API_KEY || '';
const KNOWLEDGE_BASE = (process.env.KNOWLEDGE_BASE_URL || 'http://127.0.0.1:5070').replace(/\/+$/, '');
const KNOWLEDGE_AGENT_KEY = process.env.KNOWLEDGE_AGENT_API_KEY || '';
const KNOWLEDGE_AGENT_ID = (process.env.KNOWLEDGE_AGENT_ID || 'grokbot').slice(0, 120);
let WORKSPACE_ROOT = '';
try { if (process.env.WORKSPACE_ROOT) WORKSPACE_ROOT = normalizeRoot(process.env.WORKSPACE_ROOT); } catch (error) { console.error('  ✗ Workspace disabled: ' + error.message); }
const VERSION = require('./package.json').version;
function configuredTimeout(name, fallback, min, max) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
}
const COLLABORATION_TIMEOUT_MS = configuredTimeout('COLLABORATION_TIMEOUT_MS', 600000, 60000, 1800000);
const COLLABORATION_CALL_TIMEOUT_MS = configuredTimeout('COLLABORATION_CALL_TIMEOUT_MS', 120000, 10000, 300000);
const DOCUMENT_CALL_TIMEOUT_MS = configuredTimeout('DOCUMENT_CALL_TIMEOUT_MS', 600000, 60000, 1800000);
const commandApprovals = new Map();

function isCodingRequest(messages) {
  const message = Array.isArray(messages) ? [...messages].reverse().find(item => item && item.role === 'user') : null;
  const content = typeof message?.content === 'string' ? message.content : Array.isArray(message?.content)
    ? message.content.filter(item => item?.type === 'text').map(item => item.text || '').join('\n') : '';
  return /(?:代码|编码|程序|项目|命令|终端|文件夹|目录|脚本|构建|编译|测试|调试|依赖|git\b|npm\b|node\b|python\b|package\.json|readme|执行|修改.*文件|创建.*文件|code|coding|terminal|command|script|build|compile|test|debug|dependency|repository|repo\b)/i.test(content);
}

function waitForCommandApproval(spec, emit, signal) {
  const id = crypto.randomUUID();
  emit({ workspaceCommand: { status: 'approval_required', id, command: spec.command, args: spec.args, display: [spec.command].concat(spec.args).join(' '), risk: commandRisk(spec) } });
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      commandApprovals.delete(id);
    };
    const abort = () => { cleanup(); reject(new Error('命令授权已取消。')); };
    const timer = setTimeout(() => { cleanup(); reject(new Error('等待命令授权超时（5 分钟）。')); }, 300000);
    signal?.addEventListener('abort', abort, { once: true });
    commandApprovals.set(id, {
      resolve: approved => { cleanup(); approved ? resolve(true) : reject(new Error('你拒绝了这条命令。')); }
    });
  });
}

app.use(express.json({ limit: '100mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/vendor/pdf.min.mjs', (req, res) => res.sendFile(require.resolve('pdfjs-dist/legacy/build/pdf.min.mjs')));
app.get('/vendor/pdf.worker.min.mjs', (req, res) => res.sendFile(require.resolve('pdfjs-dist/legacy/build/pdf.worker.min.mjs')));
app.get('/vendor/mammoth.browser.min.js', (req, res) => res.sendFile(require.resolve('mammoth/mammoth.browser.min.js')));
app.get('/vendor/xlsx.full.min.js', (req, res) => res.sendFile(require.resolve('xlsx/dist/xlsx.full.min.js')));
app.get('/vendor/jszip.min.js', (req, res) => res.sendFile(require.resolve('jszip/dist/jszip.min.js')));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function apiKeyFrom(req) {
  const h = req.headers['x-api-key'];
  return (typeof h === 'string' && h.trim()) || process.env.XAI_API_KEY || '';
}

function baseUrlFrom(req) {
  const b = (req.body && req.body.base_url) || DEFAULT_BASE;
  return normalizeApiBase(b);
}

function hasImageContent(messages) {
  return Array.isArray(messages) && messages.some(message => Array.isArray(message?.content)
    && message.content.some(part => part && part.type === 'image_url'));
}

function visionConfig(req, payload) {
  if (!hasImageContent(payload.messages) || !VISION_MODEL) return null;
  // A dedicated server-side vision key is intentionally preferred. Browser
  // BYOK remains a fallback when a separate visual endpoint is not configured.
  return {
    key: process.env.VISION_API_KEY || apiKeyFrom(req),
    base: VISION_BASE,
    model: VISION_MODEL,
    mode: VISION_API_MODE
  };
}

/** Forward an upstream text response as-is, preserving status code. */
function relay(res, status, text, type) {
  res.status(status).type(type || 'application/json').send(text || '');
}

function imageCapabilityMessage(text) {
  const value = String(text || '');
  if (!/(image|vision|multimodal|input_image|image_url|图片|视觉)/i.test(value)) return '';
  if (!/(support|unsupported|not supported|invalid|cannot|does not|不支持|不兼容|无效)/i.test(value)) return '';
  return '当前模型或接口不支持图片输入，无法做视觉分析。请在“设置”中选择并配置支持多模态/视觉输入的模型与接口后重试；纯文本模型只能处理 OCR 后文字，不能可靠分析形状、颜色和关系。';
}

async function knowledgeApi(pathname, { method = 'GET', body, idempotencyKey } = {}) {
  if (!KNOWLEDGE_AGENT_KEY) throw new Error('知识库服务尚未配置 KNOWLEDGE_AGENT_API_KEY；请仅在 GrokBot 服务端 .env 中设置该密钥。');
  const headers = { Authorization: 'Bearer ' + KNOWLEDGE_AGENT_KEY, 'X-Agent-Id': KNOWLEDGE_AGENT_ID };
  if (body) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let response;
  try {
    response = await fetch(KNOWLEDGE_BASE + pathname, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120000) });
  } catch (error) {
    throw new Error('无法连接知识库服务 ' + KNOWLEDGE_BASE + '：' + (error.cause?.message || error.message));
  }
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || ('知识库服务请求失败（HTTP ' + response.status + '）'));
  return data;
}

function workspaceTools() {
  if (!WORKSPACE_ROOT) return null;
  return {
    rootName: path.basename(WORKSPACE_ROOT),
    list(relativePath = '') {
      const target = assertExistingInWorkspace(WORKSPACE_ROOT, relativePath);
      if (!fs.statSync(target).isDirectory()) throw new Error('目标不是目录。');
      return fs.readdirSync(target, { withFileTypes: true }).slice(0, 200).map(entry => ({ name: entry.name, type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other' }));
    },
    read(relativePath) {
      const target = assertExistingInWorkspace(WORKSPACE_ROOT, relativePath);
      const stat = fs.statSync(target);
      if (!stat.isFile()) throw new Error('目标不是文件。');
      if (stat.size > 2 * 1024 * 1024) throw new Error('为保护上下文，单次只能读取不超过 2 MB 的文本文件。');
      return { path: relativePath, content: fs.readFileSync(target, 'utf8') };
    },
    write(relativePath, content) {
      if (typeof content !== 'string' || content.length > 1000000) throw new Error('单次写入文本必须为 1–1,000,000 个字符。');
      const target = resolveInWorkspace(WORKSPACE_ROOT, relativePath);
      const parent = path.dirname(target);
      let cursor = WORKSPACE_ROOT;
      for (const segment of path.relative(WORKSPACE_ROOT, parent).split(path.sep).filter(Boolean)) {
        cursor = path.join(cursor, segment);
        if (fs.existsSync(cursor)) {
          const info = fs.lstatSync(cursor);
          if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('输出目录不能包含符号链接或普通文件。');
        } else fs.mkdirSync(cursor, { mode: 0o700 });
      }
      fs.writeFileSync(target, content, { encoding: 'utf8', mode: 0o600 });
      return { path: path.relative(WORKSPACE_ROOT, target), bytes: Buffer.byteLength(content, 'utf8') };
    },
    async command(input, { emit, signal }) {
      if (process.env.WORKSPACE_COMMANDS_ENABLED !== '1') throw new Error('本地命令执行仅在 GrokBot Mac 桌面端可用。');
      const spec = normalizeCommandSpec(input);
      await waitForCommandApproval(spec, emit, signal);
      const result = await executeWorkspaceCommand(WORKSPACE_ROOT, spec, { signal });
      emit({ workspaceCommand: { status: 'completed', command: result.command, exitCode: result.exitCode } });
      return result;
    }
  };
}

// ---------------------------------------------------------------------------
// GET /api/health
// ---------------------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: VERSION, hasKey: !!process.env.XAI_API_KEY });
});

// Knowledge Base integration: GrokBot is an API client only. It never reads
// the knowledge service's SQLite files directly.
app.get('/api/knowledge/manifest', async (req, res) => {
  try { res.json(await knowledgeApi('/api/agents/v1/manifest')); }
  catch (error) { res.status(503).json({ error: { message: error.message } }); }
});
app.post('/api/knowledge/query', async (req, res) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  const limit = Number(req.body?.limit);
  if (!query || query.length > 2000) return res.status(400).json({ error: { message: '知识查询必须为 1–2,000 个字符。' } });
  try {
    const data = await knowledgeApi('/api/agents/v1/query', {
      method: 'POST', body: { query, limit: Number.isInteger(limit) ? Math.min(15, Math.max(1, limit)) : 8, model_consent: req.body?.model_consent === true }
    });
    res.json(data);
  } catch (error) { res.status(503).json({ error: { message: error.message } }); }
});
app.post('/api/knowledge/ingestions', async (req, res) => {
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const sourceName = typeof req.body?.source_name === 'string' ? req.body.source_name.trim().slice(0, 500) : 'grokbot_input.md';
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  if (!content || content.length > 500000) return res.status(400).json({ error: { message: '入库正文必须为 1–500,000 个字符。' } });
  if (instruction.length > 2000) return res.status(400).json({ error: { message: '入库说明最多 2,000 个字符。' } });
  if (req.body?.model_consent !== true) return res.status(400).json({ error: { message: '入库必须明确确认允许知识库模型处理该材料。' } });
  const commitPolicy = req.body?.commit_policy === 'auto' ? 'auto' : 'review';
  try {
    const data = await knowledgeApi('/api/agents/v1/ingestions', {
      method: 'POST', idempotencyKey: typeof req.body?.idempotency_key === 'string' ? req.body.idempotency_key.slice(0, 200) : crypto.randomUUID(),
      body: { source_name: sourceName || 'grokbot_input.md', content, instruction, model_consent: true, use_web: req.body?.use_web === true, commit_policy: commitPolicy }
    });
    res.status(202).json(data);
  } catch (error) { res.status(503).json({ error: { message: error.message } }); }
});
app.get('/api/knowledge/ingestions/:runId', async (req, res) => {
  try { res.json(await knowledgeApi('/api/agents/v1/ingestions/' + encodeURIComponent(req.params.runId))); }
  catch (error) { res.status(503).json({ error: { message: error.message } }); }
});

app.get('/api/state', (req, res) => res.json(database.readState()));
app.post('/api/state', (req, res) => {
  try {
    database.replaceState(req.body);
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: { message: error.message } });
  }
});
app.get('/api/teams', (req, res) => res.json({ teams: database.listTeams(), activeTeam: database.readState().state?.activeTeam || null }));
app.post('/api/teams', (req, res) => {
  try { res.status(201).json({ team: database.saveTeam(req.body, { changedBy: 'team-manager' }) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.put('/api/teams/:id', (req, res) => {
  try { res.json({ team: database.saveTeam({ ...req.body, id: req.params.id }, { changedBy: 'team-manager' }) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.delete('/api/teams/:id', (req, res) => res.json({ ok: database.archiveTeam(req.params.id, { changedBy: 'team-manager' }) }));
app.post('/api/teams/select', (req, res) => {
  try { res.json({ activeTeam: database.selectTeam(req.body?.teamId || null) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.post('/api/workspace/command-approvals/:id', (req, res) => {
  const pending = commandApprovals.get(req.params.id);
  if (!pending) return res.status(404).json({ error: { message: '命令授权已失效或不存在。' } });
  const approved = req.body?.approved === true;
  pending.resolve(approved);
  res.json({ ok: true, approved });
});
app.get('/api/memories', (req, res) => res.json({ memories: database.listMemories() }));
app.put('/api/bots/:id/presence', (req, res) => {
  try { res.json({ presence: database.updateBotPresence(req.params.id, req.body || {}) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.put('/api/bots/:id/workspace-profile', (req, res) => {
  try { res.json({ profile: database.updateBotWorkspaceProfile(req.params.id, req.body || {}) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.get('/api/routines', (req, res) => res.json({ routines: database.listRoutines() }));
app.get('/api/bot-tasks', (req, res) => res.json({ tasks: database.listBotTasks(String(req.query.bot_id || '')) }));
app.get('/api/routine-updates', (req, res) => res.json({ updates: database.routineUpdatesSince(Number(req.query.since) || 0) }));
app.post('/api/memories', (req, res) => {
  try { res.json({ memory: database.saveMemory(req.body) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.delete('/api/memories/:id', (req, res) => res.json({ ok: database.deleteMemory(req.params.id) }));
app.get('/api/bot-memories', (req, res) => {
  const botId = typeof req.query.bot_id === 'string' ? req.query.bot_id : null;
  if (botId && !database.readState().state?.bots.some(bot => bot.id === botId)) return res.status(404).json({ error: { message: 'Bot not found' } });
  res.json({ memories: database.listBotMemories(botId) });
});
app.post('/api/bot-memories', (req, res) => {
  try { res.json({ memory: database.createBotMemory(req.body) }); }
  catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.put('/api/bot-memories/:id', (req, res) => {
  try {
    const memory = database.updateBotMemory(req.params.id, req.body);
    if (!memory) return res.status(404).json({ error: { message: 'Bot memory not found' } });
    res.json({ memory });
  } catch (error) { res.status(400).json({ error: { message: error.message } }); }
});
app.delete('/api/bot-memories', (req, res) => {
  const botId = typeof req.query.bot_id === 'string' ? req.query.bot_id : '';
  if (!botId || !database.readState().state?.bots.some(bot => bot.id === botId)) return res.status(400).json({ error: { message: 'Choose a valid Bot' } });
  res.json({ deleted: database.clearBotMemories(botId) });
});
app.delete('/api/bot-memories/:id', (req, res) => res.json({ ok: database.deleteBotMemory(req.params.id) }));
app.get('/api/routines/:id/runs', (req, res) => res.json({ runs: database.recentRoutineRuns(req.params.id) }));

// ---------------------------------------------------------------------------
// POST /api/chat — proxy chat-completions or adapt to the Responses API.
// body: any OpenAI-compatible chat payload + optional `base_url` override
// auth: `x-api-key` header wins, else XAI_API_KEY from env
// ---------------------------------------------------------------------------
app.post('/api/chat', async (req, res) => {
  const { base_url, team, active_bot_id, ...payload } = req.body || {};
  const documents = Array.isArray(payload.documents) ? payload.documents : [];
  delete payload.documents;
  const lastMessage = Array.isArray(payload.messages) ? payload.messages[payload.messages.length - 1] : null;
  if (lastMessage && lastMessage.role === 'user' && typeof lastMessage.content === 'string') {
    const scheduled = parseScheduledRequest(lastMessage.content);
    if (scheduled && scheduled.matched) {
      let acknowledgement = scheduled.error;
      let createdRoutine = null;
      if (!acknowledgement) {
        try {
          const run = new Date(scheduled.runAt);
          createdRoutine = database.createScheduledRoutine({
            id: 'routine_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
            name: scheduled.name, task: scheduled.task, freq: 'Once', botId: active_bot_id,
            time: scheduled.time, timezone: scheduled.timezone, weekday: run.getDay(),
            anchorDate: scheduled.date, enabled: true, nextRunAt: scheduled.runAt
          }, { changedBy: 'chat-scheduler' });
          acknowledgement = '已接受任务「' + scheduled.name + '」，已加入左侧单次定时任务。计划在 ' + scheduled.date + ' ' + scheduled.time + '（' + scheduled.timezone + '）开始执行；我不会现在执行。请保持本地服务运行，到点后我会执行并在这里播报。';
        } catch (error) {
          acknowledgement = '我没有执行这个任务，也未能建立定时任务：' + error.message;
        }
      }
      res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      if (createdRoutine) res.write('data: ' + JSON.stringify({ scheduledRoutine: createdRoutine }) + '\n\n');
      res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: acknowledgement } }] }) + '\n\n');
      res.end('data: [DONE]\n\n');
      return;
    }
  }
  const vision = visionConfig(req, payload);
  const useCodeModel = !vision && !!CODE_MODEL && !!CODE_API_KEY && !!WORKSPACE_ROOT && isCodingRequest(payload.messages);
  const key = vision ? vision.key : useCodeModel ? CODE_API_KEY : apiKeyFrom(req);
  if (!key) {
    return res.status(401).json({
      error: { message: 'No API key configured. Set XAI_API_KEY in .env, or paste a key in Settings.' }
    });
  }
  const base = vision ? vision.base : useCodeModel ? CODE_BASE : baseUrlFrom(req);
  if (documents.length) {
    const lastUser = [...(payload.messages || [])].reverse().find(message => message.role === 'user');
    if (!lastUser) return res.status(400).json({ error: { message: '文档处理需要一条用户问题或指令。' } });
    const question = typeof lastUser.content === 'string' ? lastUser.content
      : Array.isArray(lastUser.content) ? lastUser.content.filter(part => part.type === 'text').map(part => part.text).join('\n') : '';
    try {
      const result = await processDocuments(documents, question, async chunk => {
        const instruction = chunk.mode === 'compress'
          ? '请将下列已提取的文档要点合并压缩为忠实、可检索的综合提要。保留对用户问题有用的事实、数字、日期、结论及来源文件/分段线索，不要补充材料中没有的内容。用户问题：' + chunk.question + '\n\n已有提要：\n' + chunk.summaries
          : '你正在分批读取用户提供的文件。请针对用户问题提取本段中有用的信息，保留关键事实、数字、日期、原文术语和必要上下文；若本段无关请明确说明。不得猜测或声称已读到本段以外的内容。用户问题：' + chunk.question + '\n文件：' + chunk.name + '（第 ' + chunk.index + '/' + chunk.total + ' 段）\n\n本段内容：\n' + chunk.text;
        const request = API_MODE === 'responses'
          ? { model: payload.model, stream: false, input: [{ role: 'user', content: [{ type: 'input_text', text: instruction }] }] }
          : { model: payload.model, stream: false, messages: [{ role: 'user', content: instruction }] };
        let lastError;
        // Transient upstream timeouts must not make an uploaded file unreadable.
        // Retry the same idempotent extraction before reporting a genuine failure.
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const response = await fetch(base + (API_MODE === 'responses' ? '/responses' : '/chat/completions'), {
              method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
              body: JSON.stringify(request), signal: AbortSignal.timeout(DOCUMENT_CALL_TIMEOUT_MS)
            });
            const data = await response.json();
            if (!response.ok || data.error || data.status === 'failed' || data.status === 'incomplete') {
              throw new Error(data.error?.message || '文档分段处理失败（HTTP ' + response.status + '）。');
            }
            const answer = API_MODE === 'responses'
              ? (data.output || []).filter(item => item.type === 'message').flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('\n')
              : data.choices?.[0]?.message?.content;
            if (!answer) throw new Error('模型没有返回文档分段提要。');
            return answer;
          } catch (error) {
            lastError = error;
            if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 1000));
          }
        }
        const timedOut = lastError && (lastError.name === 'TimeoutError' || /aborted due to timeout/i.test(lastError.message));
        throw new Error(timedOut
          ? '文件第 ' + chunk.index + '/' + chunk.total + ' 段连续 3 次处理超时。请稍后重试；文件未被删除。'
          : (lastError && lastError.message || '文档分段处理失败。'));
      });
      const enrichedText = (question ? question + '\n\n' : '') + '【文件分批阅读结果，共 ' + result.chunkCount + ' 段】\n' + result.text + '\n\n请基于以上文件内容回答用户问题；若材料未提供答案，请明确说明。';
      lastUser.content = Array.isArray(lastUser.content)
        ? [{ type: 'text', text: enrichedText }, ...lastUser.content.filter(part => part.type === 'image_url')]
        : enrichedText;
    } catch (error) {
      return res.status(502).json({ error: { message: '分批读取文件时失败：' + error.message } });
    }
  }
  if (team) {
    try { validateTeam(team, active_bot_id); } catch (err) { return res.status(400).json({ error: { message: err.message } }); }
    const ac = new AbortController();
    let deadlineReached = false;
    const timeout = setTimeout(() => { deadlineReached = true; ac.abort(); }, COLLABORATION_TIMEOUT_MS);
    let clientDisconnected = false;
    res.on('close', () => { if (!res.writableEnded) { clientDisconnected = true; ac.abort(); } });
    res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const emit = event => { if (!res.destroyed) res.write('data: ' + JSON.stringify(event) + '\n\n'); };
    const heartbeat = setInterval(() => { if (!res.destroyed) res.write(': keepalive\n\n'); }, 15000);
    try {
      await collaborate({ team, activeId: active_bot_id, messages: payload.messages || [], model: vision ? vision.model : useCodeModel ? CODE_MODEL : payload.model, base, key, mode: vision ? vision.mode : useCodeModel ? CODE_API_MODE : API_MODE, signal: ac.signal, emit, memories: database.searchMemories, botMemories: database.searchBotMemories, tasksForBot: database.workItemsForBot, createBotTask: database.createBotTask, updateBotTask: database.updateBotTask, saveMemory: database.saveMemory, saveBotMemory: database.saveBotMemory, updateBotPresence: database.updateBotPresence, updateBotWorkspaceProfile: database.updateBotWorkspaceProfile, forgetMemory: database.deleteMemory, callTimeoutMs: COLLABORATION_CALL_TIMEOUT_MS, webSearch: !vision && !useCodeModel, workspace: workspaceTools() });
    } catch (err) {
      if (!clientDisconnected) emit({ error: { message: deadlineReached ? '团队协作超过最长运行时间（' + Math.round(COLLABORATION_TIMEOUT_MS / 60000) + ' 分钟），已停止。可以让 Bot 继续上一轮，或缩小讨论范围。' : err.message } });
    }
    finally { clearTimeout(timeout); clearInterval(heartbeat); if (!res.destroyed) res.end('data: [DONE]\n\n'); }
    return;
  }
  const useResponses = (vision ? vision.mode : useCodeModel ? CODE_API_MODE : API_MODE) === 'responses';
  const requestBody = useResponses ? {
    model: vision ? vision.model : useCodeModel ? CODE_MODEL : payload.model,
    input: (payload.messages || []).map(m => ({ role: m.role, content: Array.isArray(m.content) ? m.content.map(part => part.type === 'image_url' ? { type: 'input_image', image_url: part.image_url.url } : { type: 'input_text', text: part.text }) : m.content })),
    stream: !!payload.stream,
    tools: vision ? undefined : [{ type: 'web_search', max_keyword: 3 }]
  } : payload;
  if (payload.temperature !== undefined && !useResponses) requestBody.temperature = payload.temperature;

  // Abort the upstream request only when the client truly disconnects.
  // (req's 'close' fires as soon as the body is consumed — not a disconnect signal.)
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); });

  let upstream;
  try {
    upstream = await fetch(base + (useResponses ? '/responses' : '/chat/completions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(requestBody),
      signal: ac.signal
    });
  } catch (err) {
    if (ac.signal.aborted) return;
    return relay(res, 502, JSON.stringify({
      error: { message: 'Cannot reach ' + base + ' — ' + (err.cause && err.cause.message || err.message) }
    }));
  }

  if (!upstream.ok) {
    const upstreamText = await upstream.text();
    const imageError = imageCapabilityMessage(upstreamText);
    return relay(res, upstream.status, imageError ? JSON.stringify({ error: { message: imageError } }) : upstreamText);
  }

  if (payload.stream) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    const reader = upstream.body.getReader();
    if (useResponses) {
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline).replace(/\r$/, '');
            buffer = buffer.slice(newline + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            let event;
            try { event = JSON.parse(data); } catch { continue; }
            if (event.type === 'response.output_text.delta' && event.delta) {
              res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: event.delta } }] }) + '\n\n');
            } else if (event.type === 'error' || event.type === 'response.failed') {
              const message = event.message || (event.error && event.error.message) || 'Responses API request failed';
              res.write('data: ' + JSON.stringify({ error: { message } }) + '\n\n');
            }
          }
        }
      } catch (err) {
        // client disconnected or upstream aborted mid-stream
      }
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } catch (err) {
      // client disconnected or upstream aborted mid-stream — nothing else to do
    }
    return res.end();
  }

  return relay(res, upstream.status, await upstream.text());
});

// ---------------------------------------------------------------------------
// POST /api/image — proxy POST {base}/images/generations
// ---------------------------------------------------------------------------
app.post('/api/image', async (req, res) => {
  const key = apiKeyFrom(req);
  if (!key) {
    return res.status(401).json({ error: { message: 'No API key configured.' } });
  }
  const base = baseUrlFrom(req);
  const { base_url, ...payload } = req.body || {};
  try {
    const upstream = await fetch(base + '/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload)
    });
    return relay(res, upstream.status, await upstream.text());
  } catch (err) {
    return relay(res, 502, JSON.stringify({
      error: { message: 'Cannot reach ' + base + ' — ' + (err.cause && err.cause.message || err.message) }
    }));
  }
});

// ---------------------------------------------------------------------------
// POST /api/test — verify a key/base pair against GET {base}/models
// ---------------------------------------------------------------------------
app.post('/api/test', async (req, res) => {
  const key = apiKeyFrom(req);
  if (!key) return res.status(401).json({ ok: false, message: 'Missing API key.' });
  const base = baseUrlFrom(req);
  try {
    const r = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + key } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      return res.status(r.status).json({
        ok: false,
        message: (j.error && j.error.message) || 'HTTP ' + r.status
      });
    }
    const ids = Array.isArray(j.data) ? j.data.map(m => m.id) : [];
    res.json({ ok: true, count: ids.length, sample: ids.slice(0, 10) });
  } catch (err) {
    res.status(502).json({
      ok: false,
      message: 'Cannot reach ' + base + ' — ' + (err.cause && err.cause.message || err.message)
    });
  }
});

let routineSchedulerBusy = false;
const recoveredRunCount = database.recoverInterruptedRuns(Date.now());
if (recoveredRunCount) console.warn('  ↻ Re-queued ' + recoveredRunCount + ' interrupted routine run(s)');
async function executeRoutine(routine) {
  const now = Date.now();
  const next = routine.freq === 'Once' ? null : nextRunAt(routine, now);
  const runId = database.claimRoutineRun(routine, now, next);
  if (!runId) return;
  try {
    const key = process.env.XAI_API_KEY || '';
    if (!key) throw new Error('Background routines require XAI_API_KEY in the server .env file.');
    const state = database.readState().state || {};
    const settings = state.settings || {};
    const model = settings.model || process.env.XAI_MODEL || 'deepseek-v4-pro-ga-260813';
    const base = normalizeApiBase(settings.baseUrl || DEFAULT_BASE);
    const bot = state.bots.find(item => item.id === routine.bot_id);
    if (!bot) throw new Error('Assigned Bot no longer exists.');
    const task = '[Scheduled routine: ' + routine.name + ']\n' + routine.task;
    const genderStyle = bot.genderPresentation === 'neutral' ? 'gender-neutral' : bot.genderPresentation === 'male' ? 'a man' : 'a woman';
    const voice = bot.conversationStyle === 'professional' ? 'professional and concise' : bot.conversationStyle === 'warm' ? 'warm and companionable' : 'warm, playful and lightly flirtatious';
    const system = 'You are ' + bot.name + ', an AI teammate. Role: ' + bot.role + '. Present as ' + genderStyle + ' and use a ' + voice + ' voice. Keep flirtation mild and non-explicit. This is an automatic scheduled task requested by the user. Complete the task as far as your tools and available information allow. Be honest about limitations and never claim you accessed files, email, or external systems unless you actually did. Reply in the language of the task.';
    const responses = API_MODE === 'responses';
    const request = responses
      ? { model, stream: false, input: [{ role: 'system', content: system }, { role: 'user', content: routine.task }], tools: [{ type: 'web_search', max_keyword: 3 }] }
      : { model, stream: false, messages: [{ role: 'system', content: system }, { role: 'user', content: routine.task }] };
    const upstream = await fetch(base + (responses ? '/responses' : '/chat/completions'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(request), signal: AbortSignal.timeout(120000)
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok || data.error) throw new Error(data.error?.message || 'Model returned HTTP ' + upstream.status);
    const result = responses
      ? (data.output || []).filter(item => item.type === 'message').flatMap(item => item.content || []).filter(part => part.type === 'output_text').map(part => part.text).join('\n')
      : data.choices?.[0]?.message?.content;
    if (!result) throw new Error('Model returned no text result.');
    database.appendScheduledMessages(routine.bot_id, task, result, Date.now(), runId);
    database.finishRoutineRun(runId, 'completed', result, null);
    console.log('  ✓ Routine completed: ' + routine.name + ' (' + bot.name + ')');
  } catch (error) {
    database.finishRoutineRun(runId, 'failed', null, error.message);
    console.error('  ✗ Routine failed: ' + routine.name + ' — ' + error.message);
  }
}
async function runRoutineScheduler() {
  if (routineSchedulerBusy) return;
  routineSchedulerBusy = true;
  try {
    const now = Date.now();
    for (const routine of database.unscheduledRoutines()) {
      try { database.setRoutineNext(routine, nextRunAt(routine, now)); }
      catch (error) { console.error('  ✗ Invalid routine schedule: ' + routine.name + ' — ' + error.message); }
    }
    for (const routine of database.dueRoutines(Date.now())) await executeRoutine(routine);
  } catch (error) {
    console.error('  ✗ Routine scheduler error: ' + error.message);
  } finally { routineSchedulerBusy = false; }
}
setTimeout(runRoutineScheduler, 1000);
setInterval(runRoutineScheduler, 15000);

app.listen(PORT, HOST, () => {
  console.log('');
  console.log('  GrokBot v' + VERSION);
  console.log('  ➜  http://localhost:' + PORT);
  console.log('  ➜  Master SQLite: ' + database.paths.master);
  console.log('  ➜  Runtime SQLite: ' + database.paths.runtime);
  console.log('  ➜  API key : ' + (process.env.XAI_API_KEY ? 'loaded from .env' : 'not set (enter one in the web UI)'));
  console.log('  ➜  Endpoint: ' + DEFAULT_BASE);
  console.log('');
});
