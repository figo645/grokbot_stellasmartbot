/**
 * StellaSmartBot — frontend application logic
 * A team of always-on AI teammates you message
 * like coworkers. Each Bot is a role-persona conversation backed by the
 * xAI (or any OpenAI-compatible) API; the "Bot's screen" panel simulates
 * the cloud-computer activity view.
 */
(function () {
  'use strict';

  // -------------------------------------------------------------------------
  // Models & presets
  // -------------------------------------------------------------------------
  var MODELS = [
    { id: 'grok-4.1', name: 'Grok 4.1' },
    { id: 'grok-4.1-fast', name: 'Grok 4.1 Fast' },
    { id: 'grok-4', name: 'Grok 4' },
    { id: 'grok-4-fast', name: 'Grok 4 Fast' },
    { id: 'grok-3', name: 'Grok 3' },
    { id: 'grok-3-mini', name: 'Grok 3 Mini' },
    { id: 'grok-2-1212', name: 'Grok 2' },
    { id: 'deepseek-v4-pro-ga-260813', name: 'DeepSeek V4 Pro (Ark)' }
  ];

  var COLORS = ['#8b5cf6', '#f97316', '#22c55e', '#3b82f6', '#ec4899', '#14b8a6', '#eab308', '#f43f5e'];
  var AVATAR_COLORS = ['#111111', '#a66b35', '#fb3048', '#ff6415', '#f79411', '#ffca05', '#12be70', '#15b8a6', '#2785f5', '#8b5cf6', '#ec3394', '#999999'];
  var AVATAR_SHAPES = ['blob', 'circle', 'squircle', 'square', 'diamond', 'triangle', 'capsule', 'flower', 'clover', 'hexagon', 'star', 'cross'];

  var PRESETS = [
    {
      name: 'Chief of Staff', color: '#8b5cf6',
      role: 'keeps everything moving — plans the day, coordinates the other Bots, unblocks anything stuck',
      greeting: "Morning. Everything's on track. Want me to line up your day?",
      greetingZh: '早。一切都在轨道上。要我把今天安排一下吗？'
    },
    {
      name: 'Inbox Manager', color: '#f97316',
      role: 'works the inbox to zero, drafts every reply, parks anything that needs your review',
      greeting: 'inbox at zero — 5 drafts parked for tomorrow. anything urgent?',
      greetingZh: '收件箱已清零——5 封回复草稿等你看。有急事吗？'
    },
    {
      name: 'Talent Scout', color: '#22c55e',
      role: 'sources and ranks candidates, keeps the pipeline table current',
      greeting: '3 strong candidates surfaced for the DevRel role. want the shortlist?',
      greetingZh: 'DevRel 岗位筛出 3 位强候选人。要短名单吗？'
    },
    {
      name: 'Expense Manager', color: '#3b82f6',
      role: 'reconciles expenses, chases receipts, flags anomalies',
      greeting: 'Q3 expenses reconciled. 2 receipts need your approval.',
      greetingZh: 'Q3 报销已对完。有 2 张发票需要你审批。'
    },
    {
      name: 'Account Manager', color: '#ec4899',
      role: 'checks in on every account, watches renewals and risks',
      greeting: 'checked in on all accounts — 1 renewal at risk. details?',
      greetingZh: '所有客户都看了一遍——1 个续约有风险。要细节吗？'
    }
  ];

  var UI_ZH = !window.GrokBotI18n || window.GrokBotI18n.locale !== 'en';
  window.addEventListener('grokbot:localechange', function (event) {
    UI_ZH = event.detail.locale !== 'en';
    if (typeof routines !== 'undefined') renderSidebar();
    if (typeof activeBot === 'function' && activeBot()) renderChat();
  });

  function presetGreeting(p) { return UI_ZH ? (p.greetingZh || p.greeting) : p.greeting; }

  var NEW_BOT_GREETING = 'Hey! What do you want me around for? Anything concrete, or more of a general sidekick?';
  var NEW_BOT_GREETING_ZH = '嗨！你想让我负责什么？有具体活儿，还是当个万能副手？';

  // The run-time language follows the task: Chinese task → Chinese steps,
  // check-ins and captions — same as the real product follows your language.
  function isZh(text) { return /[\u4e00-\u9fff]/.test(String(text || '')); }
  function threadLang(bot) {
    for (var i = bot.messages.length - 1; i >= 0; i--) {
      if (bot.messages[i].role === 'user') return isZh(userText(bot.messages[i].content)) ? 'zh' : 'en';
    }
    return 'en';
  }

  // Task-specific activity streams — same kind of task always runs the same
  // sequence on the Bot's computer, like the real product.
  var STEP_PLANS = [
    { re: /inbox|e-?mail|gmail|reply|replies|draft|unread/i,
      steps: ['Opening Gmail…', 'Reading unread…', 'Triaging the queue…', 'Drafting replies…', 'Parking what needs you…', 'Marking the rest done…', 'Wrapping up…'] },
    { re: /candidate|recruit|hir|talent|sourcing|pipeline|cv|r[eé]sum[eé]/i,
      steps: ['Opening LinkedIn…', 'Searching candidates…', 'Reading profiles…', 'Scoring fit…', 'Updating the pipeline sheet…', 'Writing the shortlist…', 'Wrapping up…'] },
    { re: /expense|receipt|reconcil|invoice|budget|spend|card statement/i,
      steps: ['Opening Sheets…', 'Pulling transactions…', 'Matching receipts…', 'Flagging anomalies…', 'Updating the ledger…', 'Double-checking totals…', 'Wrapping up…'] },
    { re: /calendar|schedule|meeting|book|agenda|plan my|line up/i,
      steps: ['Opening Calendar…', 'Reading the week…', 'Checking conflicts…', 'Protecting focus time…', 'Drafting the agenda…', 'Sending invites…', 'Wrapping up…'] },
    { re: /research|look up|compare|summar|market|competitor|news|pricing|scrape/i,
      steps: ['Opening browser…', 'Searching the web…', 'Reading sources…', 'Cross-checking claims…', 'Pulling numbers…', 'Writing the brief…', 'Wrapping up…'] },
    { re: /\bpost\b|tweet|\bx\b|twitter|social|thread|content/i,
      steps: ['Opening X…', 'Reading the timeline…', 'Finding the angle…', 'Drafting the post…', 'Saving to drafts…', 'Wrapping up…'] },
    { re: /support|ticket|zendesk|queue|customer|churn|refund/i,
      steps: ['Opening Zendesk…', 'Reading the queue…', 'Answering the easy ones…', 'Escalating the tricky ones…', 'Updating statuses…', 'Wrapping up…'] }
  ];
  var DEFAULT_STEPS = ['Opening browser…', 'Gathering context…', 'Reading the queue…', 'Cross-checking details…', 'Pulling the numbers…', 'Drafting the update…', 'Double-checking results…', 'Wrapping up…'];

  var STEP_PLANS_ZH = [
    { re: /收件箱|邮件|邮箱|回信|草稿|未读|gmail/i,
      steps: ['正在打开 Gmail…', '正在读取未读…', '正在分拣队列…', '正在起草回复…', '待你确认的先搁置…', '其余标记完成…', '收尾中…'] },
    { re: /候选人|招聘|人才|简历|岗位|管线|面试/i,
      steps: ['正在打开 LinkedIn…', '正在搜索候选人…', '正在阅读档案…', '正在评估匹配度…', '正在更新管线表…', '正在整理短名单…', '收尾中…'] },
    { re: /报销|发票|对账|预算|开销|账单/i,
      steps: ['正在打开表格…', '正在拉取流水…', '正在核对发票…', '正在标记异常…', '正在更新台账…', '正在复核总额…', '收尾中…'] },
    { re: /日程|日历|会议|行程|安排一|排一下/i,
      steps: ['正在打开日历…', '正在读取本周…', '正在检查冲突…', '正在保护专注时间…', '正在拟议程…', '正在发送邀请…', '收尾中…'] },
    { re: /调研|研究|查一下|查查|对比|总结|竞品|行情|新闻|价格/i,
      steps: ['正在打开浏览器…', '正在搜索网络…', '正在阅读来源…', '正在交叉核对…', '正在拉取数据…', '正在写简报…', '收尾中…'] },
    { re: /发帖|推文|推特|社交|文案|内容/i,
      steps: ['正在打开 X…', '正在看时间线…', '正在找角度…', '正在写帖子…', '正在存草稿…', '收尾中…'] },
    { re: /工单|客服|用户反馈|退款|售后|支持/i,
      steps: ['正在打开 Zendesk…', '正在读取队列…', '简单的先回复…', '棘手的先升级…', '正在更新状态…', '收尾中…'] }
  ];
  var DEFAULT_STEPS_ZH = ['正在打开浏览器…', '正在收集上下文…', '正在读取队列…', '正在核对细节…', '正在拉取数据…', '正在整理汇报…', '正在复核结果…', '收尾中…'];

  function stepsFor(task) {
    var zh = isZh(task);
    var plans = zh ? STEP_PLANS_ZH : STEP_PLANS;
    for (var i = 0; i < plans.length; i++) if (plans[i].re.test(task)) return plans[i].steps.slice();
    return (zh ? DEFAULT_STEPS_ZH : DEFAULT_STEPS).slice();
  }

  var ICONS = {
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2.5 2.9 5.88 6.49.94-4.7 4.58 1.11 6.46L12 17.31l-5.8 3.05 1.1-6.46-4.69-4.58 6.49-.94L12 2.5z"/></svg>',
    pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
  };

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  var serverState = window.serverState || {};
  var stateDirty = false;
  var stateSaveTimer = null;
  var stateSaving = false;
  function stateProperty(k) {
    return { 'gb:settings': 'settings', 'gb:bots': 'bots', 'gb:routines': 'routines', 'gb:active': 'active', 'gb:onboarded': 'onboarded' }[k];
  }
  function flushServerState() {
    clearTimeout(stateSaveTimer);
    if (!stateDirty || stateSaving) return;
    stateDirty = false;
    stateSaving = true;
    fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(serverState) })
      .then(function (response) { if (!response.ok) throw new Error('HTTP ' + response.status); })
      .catch(function (error) { stateDirty = true; toast(UI_ZH ? '无法保存到 SQLite：' + error.message : 'Could not save to SQLite: ' + error.message); })
      .finally(function () {
        stateSaving = false;
        if (stateDirty) stateSaveTimer = setTimeout(flushServerState, 400);
      });
  }
  window.addEventListener('pagehide', function () {
    if (!stateDirty && !stateSaving) return;
    try { navigator.sendBeacon('/api/state', new Blob([JSON.stringify(serverState)], { type: 'application/json' })); } catch (e) {}
  });
  function load(k, d) {
    var property = stateProperty(k);
    if (!property || serverState[property] === undefined || serverState[property] === null) return d;
    if (k === 'gb:settings') return Object.assign({}, d, serverState.settings, { apiKey: window.sessionApiKey || '' });
    return serverState[property];
  }
  function persist(k, v) {
    var property = stateProperty(k);
    if (!property) return;
    if (k === 'gb:settings') {
      try { if (v.apiKey) sessionStorage.setItem('gb:apiKey', v.apiKey); else sessionStorage.removeItem('gb:apiKey'); } catch (e) {}
      window.sessionApiKey = v.apiKey || '';
      serverState.settings = Object.fromEntries(Object.entries(v).filter(function (entry) { return entry[0] !== 'apiKey'; }));
    } else serverState[property] = v;
    stateDirty = true;
    clearTimeout(stateSaveTimer);
    stateSaveTimer = setTimeout(flushServerState, 350);
  }

  var settings = Object.assign(
    { apiKey: '', baseUrl: '', model: 'deepseek-v4-pro-ga-260813', theme: 'dark', temperature: '', language: 'zh-CN' },
    load('gb:settings', {})
  );
  if (window.StellaAnnualReport) window.StellaAnnualReport.configure(settings.apiKey ? { 'x-api-key': settings.apiKey } : {}, settings);
  var bots = load('gb:bots', null);
  if (!bots) {
    bots = PRESETS.map(function (p, i) {
      return {
        id: 'preset-' + i,
        name: p.name,
        role: p.role,
        color: p.color,
        messages: [{ role: 'assistant', content: presetGreeting(p), time: Date.now() - (PRESETS.length - i) * 3600e3 }]
      };
    });
    seedCollabDemo(bots);
    persist('gb:bots', bots);
  }
  var routines = load('gb:routines', null);
  if (!routines) routines = [];
  var teams = Array.isArray(serverState.teams) ? serverState.teams : [];
  var activeTeamId = serverState.activeTeam || null;

  // A ready-made thread in the Chief of Staff conversation that shows a full
  // multi-bot hand-off: task → owner reports → Asking <teammate>… → teammate
  // reports with attribution → Handed back to <owner>.
  function seedCollabDemo(list) {
    var cos = list[0], im = list[1];
    var t = Date.now() - 150 * 60e3;   // ~this morning
    var step = 90e3;
    var demo = UI_ZH ? [
      { role: 'user', content: '帮我把今天最重要的事排一下，收件箱也别堆着' },
      { role: 'assistant', content: '今天重点三件：\n- **10:00** 产品评审，材料我整理好了\n- **14:00** DevRel 候选人面试，简历已发你\n- **16:00** 预留深度工作时间段\n\n收件箱我拉 Inbox Manager 来盯。' },
      { role: 'caption', content: '正在询问 Inbox Manager…' },
      { role: 'assistant', by: im.name, color: im.color, content: '收件箱清完了：\n- 未读 **12 → 0**，其中 7 封是订阅邮件，已退订\n- **3 封回复**已起草，等你过目\n- 1 封客户退款邮件标了紧急，需要你拍板' },
      { role: 'caption', content: '已交回 Chief of Staff。' }
    ] : [
      { role: 'user', content: 'line up my top priorities today, and keep the inbox from piling up' },
      { role: 'assistant', content: 'Three things today:\n- **10:00** product review — deck is ready\n- **14:00** DevRel interview — résumé sent\n- **16:00** deep-work block\n\nPulling in Inbox Manager for the inbox.' },
      { role: 'caption', content: 'Asking Inbox Manager…' },
      { role: 'assistant', by: im.name, color: im.color, content: 'Inbox at zero:\n- unread **12 → 0**, unsubscribed from 7 newsletters\n- **3 replies** drafted, parked for your review\n- 1 customer refund flagged urgent — needs your call' },
      { role: 'caption', content: 'Handed to Chief of Staff.' }
    ];
    demo.forEach(function (m, i) {
      cos.messages.push(Object.assign({ time: t + i * step }, m));
    });
  }
  var activeId = load('gb:active', bots.length ? bots[0].id : null);
  var controller = null;
  var currentChatJobId = null;
  var streaming = false;
  var attachments = [];
  var attachmentDestination = null;
  var knowledgeTransferredAttachments = null;
  var pendingUploads = 0;
  var desktopWorkspace = window.desktopWorkspace || null;
  var desktopWorkspaceRoot = '';
  var desktopServerMode = '';
  var pendingCommandApproval = null;
  var serverHasKey = false;
  var stickBottom = true;
  var workTimer = null;
  var pending = null;   // the task currently running on screen (steps + sign-in state)
  var uiState = 'idle'; // idle | working | waiting
  var workingBotIds = new Set();
  var annualWorkingBotIds = new Set();
  var meetingWorkingBotIds = new Set();
  var collaborationWorkingBotIds = new Set();
  var workingThreadBotId = null;
  var meetingInProgress = false;
  var queuedMeetingInterjection = null;
  var thinkingSession = null;
  var backgroundWorkCounts = new Map();
  var voiceRecorder = null;
  var voiceStream = null;
  var realtimeVoiceSocket = null;
  var voiceAudioContext = null;
  var voiceAudioProcessor = null;
  var voiceEnding = false;
  var voiceSessionReady = false;
  var voiceFinalTranscripts = new Map();
  var voicePartialTranscripts = new Map();
  var voiceInputPrefix = '';
  var voiceStartTime = 0;
  var voiceBusy = false;
  var voiceStopTimer = null;
  var discardVoiceResult = false;
  var botSpeechSynthesis = window.speechSynthesis || null;
  var simToken = 0;     // bumped whenever the screen view is reset for a new task

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  function $(s, el) { return (el || document).querySelector(s); }
  function tr(key) { return window.GrokBotI18n ? window.GrokBotI18n.t(key) : key; }
  function updateWorkspaceUi() {
    if (!desktopWorkspace) return;
    document.body.classList.add('desktop-client');
    var folder = desktopWorkspaceRoot ? desktopWorkspaceRoot.split(/[\\/]/).filter(Boolean).pop() : (UI_ZH ? '请选择文件夹' : 'Choose folder');
    var name = desktopServerMode === 'shared'
      ? (UI_ZH ? '共享服务 · ' : 'Shared service · ') + folder
      : desktopServerMode === 'embedded'
        ? (UI_ZH ? '本机独立服务 · ' : 'Local service · ') + folder
        : folder;
    $('#workspace-name').textContent = name;
    $('#btn-workspace').title = desktopWorkspaceRoot || (UI_ZH ? '选择工作目录' : 'Choose working directory');
  }
  function refreshDesktopWorkspace() {
    if (!desktopWorkspace) return Promise.resolve();
    return desktopWorkspace.getStatus().then(function (status) { desktopWorkspaceRoot = status.root || ''; desktopServerMode = status.serverMode || ''; updateWorkspaceUi(); })
      .catch(function () { desktopWorkspaceRoot = ''; updateWorkspaceUi(); });
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.add('hidden'); }, ms || 2600);
  }
  function respondToCommandApproval(approved) {
    var pendingApproval = pendingCommandApproval;
    if (!pendingApproval) return;
    pendingCommandApproval = null;
    $('#command-approval-modal').classList.add('hidden');
    fetch('/api/workspace/command-approvals/' + encodeURIComponent(pendingApproval.id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approved: !!approved })
    }).catch(function () { toast(UI_ZH ? '命令授权响应未能送达，本次命令不会执行。' : 'The command approval response was not delivered; it will not run.'); });
  }
  function showCommandApproval(command) {
    if (!command || !command.id) return;
    if (pendingCommandApproval) respondToCommandApproval(false);
    pendingCommandApproval = command;
    $('#command-approval-workspace').textContent = (UI_ZH ? '工作目录：' : 'Working directory: ') + (desktopWorkspaceRoot || '—');
    $('#command-approval-command').textContent = command.display || [command.command].concat(command.args || []).join(' ');
    $('#command-approval-risk').textContent = command.risk || (UI_ZH ? '请确认该操作符合你的意图。' : 'Confirm this operation is intended.');
    $('#command-approval-modal').classList.remove('hidden');
  }
  function activeBot() {
    for (var i = 0; i < bots.length; i++) if (bots[i].id === activeId) return bots[i];
    return null;
  }
  function saveBots() { persist('gb:bots', bots); }
  function selectedTeam() { return teams.find(function (team) { return team.id === activeTeamId; }) || null; }
  function scopedBots() {
    var team = selectedTeam();
    if (!team) return bots.slice();
    var ids = new Set(team.botIds || []);
    return bots.filter(function (bot) { return ids.has(bot.id); });
  }
  function ensureActiveBotInTeam() {
    var scoped = scopedBots();
    if (activeTeamId && !scoped.some(function (bot) { return bot.id === activeId; })) {
      activeId = scoped.length ? scoped[0].id : null;
      persist('gb:active', activeId);
    }
  }

  function timeShort(ts) {
    var d = new Date(ts), n = new Date();
    var sameDay = d.toDateString() === n.toDateString();
    if (sameDay) return d.toTimeString().slice(0, 5);
    var y = new Date(n.getTime() - 86400e3);
    if (d.toDateString() === y.toDateString()) return UI_ZH ? '昨天' : 'Yesterday';
    return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function dayLabel(ts) {
    var d = new Date(ts), n = new Date();
    if (d.toDateString() === n.toDateString()) return UI_ZH ? '今天' : 'Today';
    var y = new Date(n.getTime() - 86400e3);
    if (d.toDateString() === y.toDateString()) return UI_ZH ? '昨天' : 'Yesterday';
    return d.toLocaleDateString(UI_ZH ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' });
  }
  // Message timestamps deliberately use one workspace time zone on both Web
  // and the Mac client.  The date divider gives a quick scan of the thread;
  // this label gives every individual message its own precise send time.
  function messageTimeLabel(ts) {
    var value = Number(ts);
    if (!Number.isFinite(value)) return '';
    var zone = 'Asia/Shanghai';
    var now = new Date();
    var date = new Date(value);
    var parts = function (input) {
      return Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(input).filter(function (part) { return part.type !== 'literal'; }).map(function (part) { return [part.type, Number(part.value)]; }));
    };
    var current = parts(now), item = parts(date);
    var time = String(item.hour).padStart(2, '0') + ':' + String(item.minute).padStart(2, '0');
    if (item.year === current.year && item.month === current.month && item.day === current.day) return time;
    var yesterday = parts(new Date(now.getTime() - 86400e3));
    if (item.year === yesterday.year && item.month === yesterday.month && item.day === yesterday.day) return UI_ZH ? '昨天 ' + time : 'Yesterday ' + time;
    if (item.year === current.year) return UI_ZH ? item.month + '月' + item.day + '日 ' + time : (item.month + '/' + item.day + ' ' + time);
    return UI_ZH ? item.year + '年' + item.month + '月' + item.day + '日 ' + time : (item.year + '/' + item.month + '/' + item.day + ' ' + time);
  }

  function blobHtml(color, cls, shape) {
    // per-instance blink delay so every Bot's eyes blink on its own rhythm
    var d1 = (Math.random() * 4.5).toFixed(2), d2 = (Math.random() * 4.5).toFixed(2);
    return '<span class="blob shape-' + esc(shape || 'blob') + ' ' + (cls || '') + '" style="background:' + color +
      ';--bd1:' + d1 + 's;--bd2:' + d2 + 's"></span>';
  }
  function userText(content) {
    if (typeof content === 'string') return content;
    var t = [];
    (content || []).forEach(function (p) { if (p.type === 'text') t.push(p.text); });
    return t.join('\n');
  }
  function userImages(content) {
    if (!Array.isArray(content)) return [];
    return content.filter(function (p) { return p.type === 'image_url'; }).map(function (p) { return p.image_url.url; });
  }
  function generatedImageCard(message) {
    var url = String(message && message.imageUrl || '');
    if (!/^https?:\/\//i.test(url)) return '';
    var label = UI_ZH ? '图像模型创作' : 'Image model creation';
    return '<div class="generated-image-card">' +
      '<a class="generated-image-preview" href="' + esc(url) + '" target="_blank" rel="noopener" title="' + esc(UI_ZH ? '点击查看原图' : 'Open original image') + '">' +
        '<img src="' + esc(url) + '" alt="' + esc(label) + '" loading="lazy">' +
      '</a>' +
      '<div class="generated-image-meta"><span>' + esc(label) + '</span><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(UI_ZH ? '打开原图 / 下载' : 'Open / download original') + '</a></div>' +
    '</div>';
  }
  function openGeneratedImageDetail(url) {
    if (!/^https?:\/\//i.test(String(url || ''))) return;
    $('#image-preview-image').src = url;
    $('#image-preview-link').href = url;
    $('#image-preview-url').textContent = url;
    $('#image-preview-modal').classList.remove('hidden');
  }
  function closeGeneratedImageDetail() {
    $('#image-preview-modal').classList.add('hidden');
    $('#image-preview-image').removeAttribute('src');
  }
  function openTaskWorkflow(workflow) {
    var steps = Array.isArray(workflow.steps) ? workflow.steps : [];
    var lines = ['flowchart TD', '  U["用户任务"]'];
    steps.forEach(function (step, index) { lines.push('  S' + index + '["' + String(step.title || '执行步骤').replace(/["]+/g, "'") + '"]'); lines.push('  ' + (index ? 'S' + (index - 1) : 'U') + ' --> S' + index); });
    if (steps.length) lines.push('  S' + (steps.length - 1) + ' --> R["结果交付"]'); else lines.push('  U --> R["结果交付"]');
    $('#task-workflow-title').textContent = workflow.status === 'completed' ? '本次任务工作流' : '任务工作流';
    $('#task-workflow-task').textContent = workflow.task || '任务内容不可用';
    $('#task-workflow-steps').textContent = lines.join('\n');
    var height = Math.max(176, (steps.length + 2) * 84), width = 720, svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="本次任务执行步骤流程图">';
    var nodes = [{ title:'用户任务', detail:workflow.task || '' }].concat(steps.map(function (step) { return { title:step.title, detail:step.detail }; })).concat([{ title:'结果交付', detail:workflow.resultSummary || '模型输出返回对话' }]);
    nodes.forEach(function (node, index) {
      var y = 16 + index * 84, x = 70, boxW = 580, boxH = 62;
      if (index) svg += '<path class="workflow-arrow" d="M360 ' + (y - 20) + ' L360 ' + (y - 4) + '" marker-end="url(#workflow-arrowhead)" />';
      svg += '<rect class="workflow-node" x="' + x + '" y="' + y + '" width="' + boxW + '" height="' + boxH + '" rx="13" />';
      svg += '<text class="workflow-node-title" x="360" y="' + (y + 25) + '" text-anchor="middle">' + esc(node.title || '') + '</text>';
      var detail = String(node.detail || '').replace(/\s+/g, ' ').trim(); if (detail.length > 80) detail = detail.slice(0, 79) + '…';
      svg += '<text class="workflow-node-detail" x="360" y="' + (y + 47) + '" text-anchor="middle">' + esc(detail) + '</text>';
    });
    svg = svg.replace('aria-label="本次任务执行步骤流程图">', 'aria-label="本次任务执行步骤流程图"><defs><marker id="workflow-arrowhead" markerWidth="7" markerHeight="7" refX="4" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" /></marker></defs>');
    svg += '</svg>'; $('#task-workflow-diagram').innerHTML = svg;
    $('#task-workflow-meta').textContent = 'Bot：' + (workflow.botName || '未知') + ' · 模型：' + (workflow.model || '当前配置') + ' · 已匹配 Skill：' + (workflow.matchedSkillIds.length ? workflow.matchedSkillIds.join('、') : '无') + ' · ' + (workflow.finishedAt ? timeShort(workflow.finishedAt) : '');
    $('#task-workflow-dialog').showModal();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { return Promise.resolve(navigator.clipboard.writeText(text)).catch(function () { return fallbackCopy(text); }); }
      catch (error) { return Promise.resolve().then(function () { return fallbackCopy(text); }); }
    }
    return Promise.resolve().then(function () { return fallbackCopy(text); });
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    var previousFocus = document.activeElement;
    document.body.appendChild(ta); ta.focus(); ta.select();
    try {
      if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
    } finally {
      document.body.removeChild(ta);
      if (previousFocus && previousFocus.focus) previousFocus.focus({ preventScroll: true });
    }
  }
  function copyWithFeedback(text, btn) {
    return copyText(text).then(function () { flashCopied(btn); }).catch(function () {
      toast(UI_ZH ? '复制失败，请选中文字后手动复制。' : 'Could not copy. Please select the text and copy manually.');
    });
  }
  function flashCopied(btn) {
    var old = btn.innerHTML;
    btn.innerHTML = ICONS.check;
    setTimeout(function () { btn.innerHTML = old; }, 1200);
  }

  // -------------------------------------------------------------------------
  // Sidebar
  // -------------------------------------------------------------------------
  function renderSidebar() {
    var q = $('#bot-search').value.trim().toLowerCase();
    ensureActiveBotInTeam();
    var teamSelect = $('#team-select');
    teamSelect.innerHTML = '<option value="">' + esc(UI_ZH ? '全部机器人' : 'All Bots') + '</option>' + teams.map(function (team) {
      var memberCount = (team.botIds || []).length;
      var suffix = memberCount ? ' (' + memberCount + ')' : (UI_ZH ? '（需编辑成员）' : ' (needs members)');
      return '<option value="' + esc(team.id) + '">' + esc(team.name) + suffix + '</option>';
    }).join('');
    teamSelect.value = selectedTeam() ? activeTeamId : '';
    var list = scopedBots().sort(function (a, b) {
      return lastTime(b) - lastTime(a);
    });
    var directors = list.filter(function (b) { return b.isDirector && (!q || b.name.toLowerCase().indexOf(q) >= 0); });
    if (q) list = list.filter(function (b) { return !b.isDirector && b.name.toLowerCase().indexOf(q) >= 0; });
    else list = list.filter(function (b) { return !b.isDirector; });

    function presenceLine(b) {
      var p = b.presence || {}; var moods = { calm: '平静', focused: '专注', happy: '愉快', joyful: '欣喜', reluctant: '不情愿', sad: '低落', tired: '疲惫', excited: '兴奋' };
      var affinity = Number.isFinite(Number(p.affinity)) ? Math.max(0, Math.min(100, Number(p.affinity))) : 0;
      return '<span class="bi-presence" title="拟人化互动状态：' + esc(moods[p.mood] || '平静') + (p.note ? ' · ' + p.note : '') + '"><span>' + esc(moods[p.mood] || '平静') + '</span><b>💗 ' + affinity + '</b></span>';
    }
    $('#director-spotlight').innerHTML = directors.length ? '<div class="director-grid' + (directors.length > 1 ? ' multiple' : '') + '">' + directors.map(function (b) {
      return '<div class="director-card' + (b.id === activeId ? ' active' : '') + '" data-id="' + esc(b.id) + '">' +
        '<button class="director-select" data-id="' + esc(b.id) + '" title="' + esc(b.name) + '">' +
          '<span class="director-avatar-wrap">' + blobHtml(b.color, 'director-avatar', b.avatarShape) + '<span class="director-star" aria-hidden="true">' + ICONS.star + '</span></span>' +
          '<span class="director-name"><strong>' + tr('Director') + '</strong> ' + esc(b.name) + presenceLine(b) + (workingBotIds.has(b.id) || annualWorkingBotIds.has(b.id) ? '<span class="bi-work" aria-label="' + esc(tr('Working')) + '"><i></i>' + esc(tr('Working')) + '</span>' : '<span class="bi-idle">' + esc(tr('Idle')) + '</span>') + '</span></button>' +
        '<button class="bot-more director-more" data-menu-bot="' + esc(b.id) + '" aria-label="More options for ' + esc(b.name) + '" title="More options">•••</button></div>';
    }).join('') + '</div>' : '';

    $('#bot-list').innerHTML = list.length ? list.map(function (b) {
      var last = lastMessage(b);
      return '<div class="bot-item' + (b.id === activeId ? ' active' : '') + '" data-id="' + esc(b.id) + '">' +
        '<button class="bot-select" data-id="' + esc(b.id) + '" title="' + esc(b.name) + '">' +
        blobHtml(b.color, '', b.avatarShape) +
        '<span class="bi-body">' +
          '<span class="bi-name"><span class="bi-nm">' + esc(b.name) + '</span>' + (workingBotIds.has(b.id) || annualWorkingBotIds.has(b.id) ? '<span class="bi-work" aria-label="' + esc(tr('Working')) + '" title="' + esc(tr('Working')) + '"><i></i>' + esc(tr('Working')) + '</span>' : '<span class="bi-idle" title="' + esc(tr('Idle')) + '">' + esc(tr('Idle')) + '</span>') +
          '<span class="bi-time">' + (last ? timeShort(last.time) : '') + '</span></span>' +
          '<span class="bi-preview">' + (last ? esc(previewOf(last)) : esc(b.role || 'New Bot')) + '</span>' + presenceLine(b) +
        '</span></button><button class="bot-more" data-menu-bot="' + esc(b.id) + '" aria-label="More options for ' + esc(b.name) + '" title="More options">•••</button></div>';
    }).join('') : '<div class="sb-empty" style="padding:10px 12px;font-size:12.5px;color:var(--text-3)">No Bots found</div>';

    var freqs = ['Once', 'Daily', 'Every week', 'Every 2 weeks'];
    var html = '';
    freqs.forEach(function (f) {
      var scopedIds = new Set(scopedBots().map(function (bot) { return bot.id; }));
      var items = routines.filter(function (r) { return r.freq === f && (!activeTeamId || scopedIds.has(r.botId)); });
      if (!items.length) return;
      html += '<div class="sb-label">' + esc(f) + '</div>';
      items.forEach(function (r) {
        var oneTimeDone = r.freq === 'Once' && !!r.lastRunAt;
        var runStamp = oneTimeDone ? r.lastRunAt : r.nextRunAt;
        var stamp = runStamp ? new Date(runStamp).toLocaleString(UI_ZH ? 'zh-CN' : 'en-US', r.freq === 'Once'
          ? { timeZone: r.timezone || 'Asia/Shanghai', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
          : { timeZone: r.timezone || 'Asia/Shanghai', weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        var next = r.enabled === false && !oneTimeDone ? tr('Paused') : oneTimeDone
          ? tr(r.lastStatus === 'failed' ? 'Failed' : 'Completed') + ' · ' + stamp
          : r.lastStatus === 'failed' ? tr('Last run failed') : stamp || tr('Scheduling…');
        html += '<div class="routine-item' + (r.enabled === false ? ' paused' : '') + '" title="' + esc(r.name + ' · ' + (r.task || '') + ' · ' + next + (r.lastError ? ' · ' + r.lastError : '')) + '">' +
          '<span class="ri-dot"></span><span class="ri-copy"><span class="ri-name">' + esc(r.name) + '</span><span class="ri-next">' + esc(next) + '</span></span>' +
          '<button class="ri-edit" data-edit-rid="' + esc(r.id) + '" aria-label="Edit ' + esc(r.name) + '" title="Edit routine">' + ICONS.pencil + '</button>' +
          '<button class="ri-x" data-rid="' + esc(r.id) + '" aria-label="Delete ' + esc(r.name) + '" title="Delete">' + ICONS.x + '</button></div>';
      });
    });
    $('#routine-sections').innerHTML = html;
  }

  function lastMessage(bot) {
    for (var i = bot.messages.length - 1; i >= 0; i--) return bot.messages[i];
    return null;
  }
  function lastTime(bot) {
    var m = lastMessage(bot);
    return m ? m.time : 0;
  }
  function previewOf(msg) {
    var t = userText(msg.content).replace(/\s+/g, ' ').trim();
    return t.slice(0, 46);
  }

  $('#bot-list').addEventListener('click', function (e) {
    var more = e.target.closest('[data-menu-bot]');
    if (more) {
      e.stopPropagation();
      var rect = more.getBoundingClientRect();
      openBotContextMenu(more.getAttribute('data-menu-bot'), rect.right, rect.bottom);
      return;
    }
    var item = e.target.closest('.bot-select');
    if (!item) return;
    var id = item.getAttribute('data-id');
    var bot = null;
    for (var i = 0; i < bots.length; i++) if (bots[i].id === id) bot = bots[i];
    if (!bot) return;
    openBot(id);
    closeMobileSidebar();
  });
  $('#director-spotlight').addEventListener('click', function (e) {
    var more = e.target.closest('[data-menu-bot]');
    if (more) {
      e.stopPropagation();
      var rect = more.getBoundingClientRect();
      openBotContextMenu(more.getAttribute('data-menu-bot'), rect.right, rect.bottom);
      return;
    }
    var item = e.target.closest('.director-select');
    if (item) { openBot(item.getAttribute('data-id')); closeMobileSidebar(); }
  });
  $('#bot-list').addEventListener('contextmenu', function (e) {
    var item = e.target.closest('.bot-item');
    if (!item) return;
    e.preventDefault();
    openBotContextMenu(item.getAttribute('data-id'), e.clientX, e.clientY, true);
  });
  var botContextMenu = $('#bot-context-menu');
  function openBotContextMenu(id, x, y, alignRight) {
    var bot = bots.find(function (b) { return b.id === id; });
    if (!bot) return;
    var pinLabel = bot.isDirector ? tr('Remove director pin') : tr('Pin as director');
    botContextMenu.innerHTML = '<button role="menuitem" data-bot-action="toggle-director" data-id="' + esc(id) + '">' + ICONS.star + '<span>' + pinLabel + '</span></button>' +
      '<button role="menuitem" data-bot-action="edit" data-id="' + esc(id) + '">' + ICONS.pencil + '<span>Edit Bot</span></button>' +
      '<button role="menuitem" class="danger" data-bot-action="delete" data-id="' + esc(id) + '">' + ICONS.trash + '<span>Delete Bot</span></button>';
    botContextMenu.classList.remove('hidden');
    var width = botContextMenu.offsetWidth, height = botContextMenu.offsetHeight;
    botContextMenu.style.left = Math.max(8, Math.min(alignRight ? x : x - width, window.innerWidth - width - 8)) + 'px';
    botContextMenu.style.top = Math.max(8, Math.min(y, window.innerHeight - height - 8)) + 'px';
  }
  function closeBotContextMenu() { botContextMenu.classList.add('hidden'); }
  botContextMenu.addEventListener('click', function (e) {
    var action = e.target.closest('[data-bot-action]');
    if (!action) return;
    var id = action.getAttribute('data-id');
    var bot = bots.find(function (b) { return b.id === id; });
    closeBotContextMenu();
    if (!bot) return;
    var type = action.getAttribute('data-bot-action');
    if (type === 'edit') openBotModal('', bot);
    else if (type === 'toggle-director') {
      bot.isDirector = !bot.isDirector;
      saveBots(); renderSidebar();
      toast(tr(bot.isDirector ? 'Bot pinned as director' : 'Director pin removed'));
    } else deleteBot(id);
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('#bot-context-menu')) closeBotContextMenu();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeBotContextMenu(); });

  $('#routine-sections').addEventListener('click', function (e) {
    var edit = e.target.closest('.ri-edit');
    if (edit) {
      var routine = routines.find(function (r) { return r.id === edit.getAttribute('data-edit-rid'); });
      if (routine) openRoutineModal(routine);
      return;
    }
    var x = e.target.closest('.ri-x');
    if (!x) return;
    var rid = x.getAttribute('data-rid');
    routines = routines.filter(function (r) { return r.id !== rid; });
    persist('gb:routines', routines);
    renderSidebar();
  });

  $('#bot-search').addEventListener('input', renderSidebar);
  $('#btn-find').addEventListener('click', function () { $('#bot-search').focus(); });

  function renderBotManager() {
    $('#manager-list').innerHTML = bots.length ? bots.map(function (b) {
      return '<div class="manager-row">' + blobHtml(b.color, 'manager-avatar', b.avatarShape) +
        '<div class="manager-copy"><strong>' + esc(b.name) + '</strong><span>' + esc(b.role || 'No description') + (b.officeName ? ' · ' + esc(b.officeName) : '') + '</span></div>' +
        '<button class="btn ghost manager-edit" data-edit-bot="' + esc(b.id) + '">Edit</button>' +
        '<button class="icon-btn manager-delete" data-delete-bot="' + esc(b.id) + '" title="Delete ' + esc(b.name) + '">' + ICONS.trash + '</button></div>';
    }).join('') : '<div class="manager-empty">No Bots yet. Add your first teammate.</div>';
  }
  function renderMemoryManager() {
    var list = $('#memory-list');
    list.innerHTML = '<div class="manager-empty">Loading memories…</div>';
    fetch('/api/memories').then(function (r) { return r.json(); }).then(function (data) {
      var memories = data.memories || [];
      list.innerHTML = memories.length ? memories.map(function (m) {
        return '<div class="manager-row memory-row"><div class="manager-copy"><span>' + esc(m.content) + '</span>' +
          (m.tags.length ? '<span class="memory-tags">' + esc(m.tags.join(' · ')) + '</span>' : '') + '</div>' +
          '<button class="icon-btn manager-delete" data-delete-memory="' + esc(m.id) + '" aria-label="Delete memory" title="Delete memory">' + ICONS.trash + '</button></div>';
      }).join('') : '<div class="manager-empty">No saved memories yet.</div>';
    }).catch(function () { list.innerHTML = '<div class="manager-empty">Could not load memories.</div>'; });
  }
  function openMemoryManager() { renderMemoryManager(); $('#memory-modal').classList.remove('hidden'); }
  $('#btn-memories').addEventListener('click', openMemoryManager);
  $('#memory-close').addEventListener('click', function () { $('#memory-modal').classList.add('hidden'); });
  function setKnowledgeScope(scope) {
    var ingest = scope === 'ingest';
    $('#knowledge-query-panel').classList.toggle('hidden', ingest);
    $('#knowledge-ingest-panel').classList.toggle('hidden', !ingest);
    $('#knowledge-tab-query').classList.toggle('active', !ingest);
    $('#knowledge-tab-ingest').classList.toggle('active', ingest);
  }
  function showKnowledgeResult(selector, html, bad) {
    var result = $(selector);
    result.innerHTML = html;
    result.classList.toggle('bad', !!bad);
    result.classList.remove('hidden');
  }
  function openKnowledgeManager() {
    setKnowledgeScope('query');
    $('#knowledge-query-result').classList.add('hidden');
    $('#knowledge-ingest-result').classList.add('hidden');
    $('#knowledge-modal').classList.remove('hidden');
  }
  function openMaterialDestination() {
    var files = attachments.filter(function (item) { return item.kind === 'text'; });
    $('#material-destination-files').textContent = (UI_ZH ? '待处理文件：\n' : 'Files to process:\n') + files.map(function (item) { return '• ' + item.name; }).join('\n');
    $('#material-destination-modal').classList.remove('hidden');
  }
  function transferAttachmentsToKnowledge() {
    var files = attachments.filter(function (item) { return item.kind === 'text'; });
    if (!files.length) return;
    var content = $('#knowledge-content');
    var addition = files.map(function (item) { return '\n\n[来源文件：' + item.name + ']\n' + item.text; }).join('');
    if (content.value.length + addition.length > 500000) { toast(UI_ZH ? '合并后的知识正文超过 500,000 字符限制。' : 'Combined knowledge content exceeds 500,000 characters.'); return; }
    content.value += addition;
    if (!$('#knowledge-source-name').value.trim() && files.length === 1) $('#knowledge-source-name').value = files[0].name;
    $('#knowledge-model-consent').checked = false;
    $('#knowledge-ingest-result').classList.add('hidden');
    knowledgeTransferredAttachments = files;
    $('#material-destination-modal').classList.add('hidden');
    setKnowledgeScope('ingest');
    $('#knowledge-modal').classList.remove('hidden');
  }
  $('#btn-knowledge').addEventListener('click', openKnowledgeManager);
  $('#knowledge-close').addEventListener('click', function () { $('#knowledge-modal').classList.add('hidden'); });
  $('#knowledge-modal').addEventListener('click', function (event) { if (event.target === this) this.classList.add('hidden'); });
  $('#knowledge-tab-query').addEventListener('click', function () { setKnowledgeScope('query'); });
  $('#knowledge-tab-ingest').addEventListener('click', function () { setKnowledgeScope('ingest'); });
  $('#material-destination-close').addEventListener('click', function () { $('#material-destination-modal').classList.add('hidden'); });
  $('#material-destination-modal').addEventListener('click', function (event) { if (event.target === this) this.classList.add('hidden'); });
  $('#material-keep-local').addEventListener('click', function () {
    attachmentDestination = 'local';
    $('#material-destination-modal').classList.add('hidden');
    onSendClicked();
  });
  $('#material-send-knowledge').addEventListener('click', transferAttachmentsToKnowledge);
  $('#knowledge-query-submit').addEventListener('click', function () {
    var query = $('#knowledge-query').value.trim();
    if (!query) { toast(UI_ZH ? '请先输入知识查询问题' : 'Write a knowledge query first'); return; }
    showKnowledgeResult('#knowledge-query-result', esc(UI_ZH ? '正在检索知识库…' : 'Searching knowledge base…'));
    fetch('/api/knowledge/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query, limit: 8, model_consent: $('#knowledge-query-model').checked }) })
      .then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || data.error || 'HTTP ' + response.status); return data; }); })
      .then(function (data) {
        var sourceHtml = (data.sources || []).map(function (source, index) {
          return '<span class="knowledge-source">[' + (index + 1) + '] ' + esc(source.name || '未命名来源') + (source.location ? ' · ' + esc(source.location) : '') + (source.excerpt ? '<br>' + esc(source.excerpt) : '') + '</span>';
        }).join('');
        showKnowledgeResult('#knowledge-query-result', '<strong>' + esc(data.answer_basis === 'retrieval_augmented_generation' ? (UI_ZH ? '知识库综合回答' : 'Knowledge synthesis') : (UI_ZH ? '知识库检索结果' : 'Knowledge retrieval')) + '</strong>' + esc(data.answer || (UI_ZH ? '未找到可回答该问题的知识片段。' : 'No matching knowledge snippets found.')) + sourceHtml);
      }).catch(function (error) { showKnowledgeResult('#knowledge-query-result', esc((UI_ZH ? '知识查询失败：' : 'Knowledge query failed: ') + error.message), true); });
  });
  $('#knowledge-attach').addEventListener('click', function () { $('#knowledge-file-input').click(); });
  $('#knowledge-file-input').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files || []);
    this.value = '';
    if (!files.length) return;
    $('#knowledge-file-status').textContent = UI_ZH ? '正在提取文件内容…' : 'Extracting files…';
    Promise.all(files.map(function (file) {
      return Promise.resolve(window.documentParserReady).then(function () { return window.parseDocumentFile(file); }).then(function (parsed) {
        if (parsed.kind !== 'text') throw new Error(UI_ZH ? '知识库 Agent API 当前只接受文本；图片请先用视觉分析后再入库。' : 'The knowledge Agent API currently accepts text only; analyze images first, then ingest the result.');
        return { name: file.name, text: parsed.text };
      });
    })).then(function (parsedFiles) {
      var content = $('#knowledge-content');
      var addition = parsedFiles.map(function (file) { return '\n\n[来源文件：' + file.name + ']\n' + file.text; }).join('');
      if ((content.value.length + addition.length) > 500000) throw new Error(UI_ZH ? '合并后的知识正文超过 500,000 字符限制。' : 'Combined knowledge content exceeds 500,000 characters.');
      content.value += addition;
      if (!$('#knowledge-source-name').value.trim() && parsedFiles.length === 1) $('#knowledge-source-name').value = parsedFiles[0].name;
      $('#knowledge-file-status').textContent = UI_ZH ? '已提取 ' + parsedFiles.length + ' 个文件' : parsedFiles.length + ' file(s) extracted';
    }).catch(function (error) { $('#knowledge-file-status').textContent = ''; toast((UI_ZH ? '文件提取失败：' : 'File extraction failed: ') + error.message); });
  });
  $('#knowledge-ingest-submit').addEventListener('click', function () {
    var content = $('#knowledge-content').value.trim();
    if (!content) { toast(UI_ZH ? '请填写或添加要入库的知识内容' : 'Add knowledge content first'); return; }
    if (!$('#knowledge-model-consent').checked) { toast(UI_ZH ? '请确认你有权允许知识库模型处理该材料' : 'Confirm model-processing authorization first'); return; }
    showKnowledgeResult('#knowledge-ingest-result', esc(UI_ZH ? '正在提交知识入库任务…' : 'Submitting ingestion job…'));
    fetch('/api/knowledge/ingestions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      source_name: $('#knowledge-source-name').value.trim() || 'stellasmartbot_input.md', content: content,
      instruction: $('#knowledge-instruction').value.trim(), model_consent: true, commit_policy: $('#knowledge-policy').value,
      idempotency_key: 'stellasmartbot-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    }) }).then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || data.error || 'HTTP ' + response.status); return data; }); })
      .then(function (data) {
        var message = UI_ZH ? '已创建知识入库任务' : 'Knowledge ingestion job created';
        message += data.run_id ? '：' + data.run_id : '';
        message += data.review_required ? (UI_ZH ? '。等待知识库工作台审核归属与归档。' : '. Awaiting review and placement in the knowledge workspace.') : '';
        showKnowledgeResult('#knowledge-ingest-result', esc(message));
        if (knowledgeTransferredAttachments) {
          attachments = attachments.filter(function (item) { return knowledgeTransferredAttachments.indexOf(item) < 0; });
          knowledgeTransferredAttachments = null;
          attachmentDestination = null;
          renderAttachments();
        }
      }).catch(function (error) { showKnowledgeResult('#knowledge-ingest-result', esc((UI_ZH ? '知识入库失败：' : 'Knowledge ingestion failed: ') + error.message), true); });
  });
  var botMemoryCache = [];
  var editingBotMemoryId = null;
  function setMemoryScope(scope) {
    var botsScope = scope === 'bots';
    $('#user-memory-panel').classList.toggle('hidden', botsScope);
    $('#bot-memory-panel').classList.toggle('hidden', !botsScope);
    $('#memory-tab-user').classList.toggle('active', !botsScope);
    $('#memory-tab-user').setAttribute('aria-selected', String(!botsScope));
    $('#memory-tab-bots').classList.toggle('active', botsScope);
    $('#memory-tab-bots').setAttribute('aria-selected', String(botsScope));
    if (botsScope) renderBotMemoryManager();
  }
  $('#memory-tab-user').addEventListener('click', function () { setMemoryScope('user'); });
  $('#memory-tab-bots').addEventListener('click', function () { setMemoryScope('bots'); });
  function renderBotMemoryManager() {
    var filter = $('#bot-memory-filter'), owner = $('#bot-memory-bot');
    var selectedFilter = filter.value;
    var selectedOwner = owner.value;
    filter.innerHTML = '<option value="">' + esc(tr('All Bots')) + '</option>' + bots.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.name) + '</option>'; }).join('');
    owner.innerHTML = bots.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.name) + '</option>'; }).join('');
    if (bots.some(function (b) { return b.id === selectedFilter; })) filter.value = selectedFilter;
    else if (activeBot()) filter.value = activeBot().id;
    if (bots.some(function (b) { return b.id === selectedOwner; })) owner.value = selectedOwner;
    else if (activeBot()) owner.value = activeBot().id;
    $('#bot-memory-clear').disabled = !filter.value;
    $('#bot-memory-list').innerHTML = '<div class="manager-empty">' + esc(tr('Loading memories…')) + '</div>';
    if (!bots.length) { $('#bot-memory-list').innerHTML = '<div class="manager-empty">' + esc(tr('No Bots yet. Add your first teammate.')) + '</div>'; return; }
    var url = '/api/bot-memories' + (filter.value ? '?bot_id=' + encodeURIComponent(filter.value) : '');
    fetch(url).then(function (response) { if (!response.ok) throw new Error('HTTP ' + response.status); return response.json(); }).then(function (data) {
      botMemoryCache = data.memories || [];
      $('#bot-memory-list').innerHTML = botMemoryCache.length ? botMemoryCache.map(function (memory) {
        var category = ({ 'work-history': 'Work history', voice: 'Voice & style', rapport: 'Collaboration rapport', context: 'Ongoing context' })[memory.category] || 'Ongoing context';
        return '<div class="manager-row memory-row"><div class="manager-copy"><strong>' + esc(memory.botName || tr('Archived Bot')) + ' · ' + esc(tr(category)) + '</strong><span>' + esc(memory.content) + '</span><span class="memory-tags">' + esc(memory.source === 'automatic' ? tr('Learned from conversation') : tr('Added manually')) + '</span></div>' +
          '<button class="icon-btn manager-edit-memory" data-edit-bot-memory="' + esc(memory.id) + '" aria-label="' + esc(tr('Edit memory')) + '" title="' + esc(tr('Edit memory')) + '">' + ICONS.pencil + '</button>' +
          '<button class="icon-btn manager-delete" data-delete-bot-memory="' + esc(memory.id) + '" aria-label="' + esc(tr('Delete memory')) + '" title="' + esc(tr('Delete memory')) + '">' + ICONS.trash + '</button></div>';
      }).join('') : '<div class="manager-empty">' + esc(tr('No Bot memories yet. They will accumulate from meaningful conversations.')) + '</div>';
    }).catch(function (error) { $('#bot-memory-list').innerHTML = '<div class="manager-empty">' + esc(tr('Could not load memories.') + ' ' + error.message) + '</div>'; });
  }
  function resetBotMemoryEditor() {
    editingBotMemoryId = null;
    $('#bot-memory-content').value = '';
    $('#bot-memory-category').value = 'context';
    $('#bot-memory-bot').disabled = false;
    $('#bot-memory-save').textContent = tr('Save Bot memory');
    $('#bot-memory-cancel').classList.add('hidden');
  }
  $('#bot-memory-filter').addEventListener('change', renderBotMemoryManager);
  $('#bot-memory-list').addEventListener('click', function (event) {
    var edit = event.target.closest('[data-edit-bot-memory]');
    if (edit) {
      var record = botMemoryCache.find(function (memory) { return memory.id === edit.getAttribute('data-edit-bot-memory'); });
      if (!record) return;
      editingBotMemoryId = record.id;
      $('#bot-memory-bot').value = record.botId;
      $('#bot-memory-bot').disabled = true;
      $('#bot-memory-category').value = record.category;
      $('#bot-memory-content').value = record.content;
      $('#bot-memory-save').textContent = tr('Save Changes');
      $('#bot-memory-cancel').classList.remove('hidden');
      $('#bot-memory-content').focus();
      return;
    }
    var del = event.target.closest('[data-delete-bot-memory]');
    if (!del) return;
    fetch('/api/bot-memories/' + encodeURIComponent(del.getAttribute('data-delete-bot-memory')), { method: 'DELETE' })
      .then(function (response) { if (!response.ok) throw new Error('HTTP ' + response.status); renderBotMemoryManager(); })
      .catch(function (error) { toast(tr('Could not update Bot memory:') + ' ' + error.message); });
  });
  $('#bot-memory-cancel').addEventListener('click', resetBotMemoryEditor);
  $('#bot-memory-clear').addEventListener('click', function () {
    var botId = $('#bot-memory-filter').value;
    var target = bots.find(function (item) { return item.id === botId; });
    if (!target || !confirm(tr('Clear all saved memories for') + ' ' + target.name + '?')) return;
    fetch('/api/bot-memories?bot_id=' + encodeURIComponent(botId), { method: 'DELETE' })
      .then(function (response) { if (!response.ok) throw new Error('HTTP ' + response.status); resetBotMemoryEditor(); renderBotMemoryManager(); })
      .catch(function (error) { toast(tr('Could not update Bot memory:') + ' ' + error.message); });
  });
  $('#bot-memory-save').addEventListener('click', function () {
    var botId = $('#bot-memory-bot').value;
    var content = $('#bot-memory-content').value.trim();
    if (!botId || !content) { toast(tr('Choose a Bot and write a memory first')); return; }
    var editing = !!editingBotMemoryId;
    var url = editing ? '/api/bot-memories/' + encodeURIComponent(editingBotMemoryId) : '/api/bot-memories';
    var body = { category: $('#bot-memory-category').value, content: content };
    if (!editing) body.botId = botId;
    fetch(url, { method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (response) { return response.json(); })
      .then(function (data) { if (data.error) throw new Error(data.error.message); resetBotMemoryEditor(); renderBotMemoryManager(); toast(tr(editing ? 'Bot memory updated' : 'Bot memory saved')); })
      .catch(function (error) { toast(tr('Could not update Bot memory:') + ' ' + error.message); });
  });
  $('#memory-list').addEventListener('click', function (e) {
    var del = e.target.closest('[data-delete-memory]');
    if (!del) return;
    fetch('/api/memories/' + encodeURIComponent(del.getAttribute('data-delete-memory')), { method: 'DELETE' })
      .then(function () { renderMemoryManager(); });
  });
  $('#memory-add').addEventListener('click', function () {
    var content = $('#memory-content').value.trim();
    if (!content) { toast(tr('Write a memory first')); return; }
    fetch('/api/memories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: content }) })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.error) throw new Error(data.error.message);
        $('#memory-content').value = '';
        renderMemoryManager();
        toast(tr('Memory saved'));
      }).catch(function (error) { toast(UI_ZH ? '无法保存记忆：' + error.message : 'Could not save memory: ' + error.message); });
  });
  $('#memory-modal').addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  function openBotManager() { renderBotManager(); $('#bot-manager').classList.remove('hidden'); }
  $('#btn-manage-bots').addEventListener('click', openBotManager);
  $('#manager-close').addEventListener('click', function () { $('#bot-manager').classList.add('hidden'); });
  $('#manager-done').addEventListener('click', function () { $('#bot-manager').classList.add('hidden'); });
  $('#manager-add').addEventListener('click', function () { $('#bot-manager').classList.add('hidden'); openBotModal(); });
  $('#manager-list').addEventListener('click', function (e) {
    var edit = e.target.closest('[data-edit-bot]');
    var del = e.target.closest('[data-delete-bot]');
    if (edit) {
      var editId = edit.getAttribute('data-edit-bot');
      var editBot = bots.find(function (b) { return b.id === editId; });
      if (editBot) openBotModal('', editBot);
      return;
    }
    if (del) deleteBot(del.getAttribute('data-delete-bot'));
  });
  var editingTeamId = null;
  function renderTeamManager() {
    var selected = teams.find(function (team) { return team.id === editingTeamId; });
    $('#team-list').innerHTML = teams.length ? teams.map(function (team) {
      var names = (team.members || []).map(function (member) { return member.botName; }).join('、') || (UI_ZH ? '暂无成员' : 'No members');
      return '<div class="manager-row"><div class="manager-copy"><strong>' + esc(team.name) + '</strong><span>' + esc(names) + '</span></div>' +
        '<button class="btn ghost" data-edit-team="' + esc(team.id) + '">' + esc(UI_ZH ? '编辑' : 'Edit') + '</button><button class="icon-btn manager-delete" data-delete-team="' + esc(team.id) + '" title="' + esc(UI_ZH ? '删除小队' : 'Delete team') + '">' + ICONS.trash + '</button></div>';
    }).join('') : '<div class="manager-empty">' + esc(UI_ZH ? '还没有保存的小队。' : 'No saved teams yet.') + '</div>';
    $('#team-editor-title').textContent = selected ? (UI_ZH ? '编辑小队' : 'Edit Team') : (UI_ZH ? '创建小队' : 'Create Team');
    $('#team-name').value = selected ? selected.name : '';
    var selectedIds = new Set(selected ? selected.botIds : []);
    $('#team-members').innerHTML = bots.map(function (bot) {
      return '<label class="team-member-choice"><input type="checkbox" value="' + esc(bot.id) + '"' + (selectedIds.has(bot.id) ? ' checked' : '') + '><span>' + esc(bot.name) + '</span></label>';
    }).join('') || '<span class="manager-note">' + esc(UI_ZH ? '请先创建 Bot。' : 'Create a Bot first.') + '</span>';
    $('#team-save').textContent = selected ? (UI_ZH ? '保存小队' : 'Save Team') : (UI_ZH ? '创建小队' : 'Create Team');
    $('#team-cancel-edit').classList.toggle('hidden', !selected);
  }
  function openTeamManager(teamId) { editingTeamId = teamId || null; renderTeamManager(); $('#team-manager').classList.remove('hidden'); }
  function refreshTeams() {
    return fetch('/api/teams').then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || 'HTTP ' + response.status); return data; }); }).then(function (data) {
      var changed = JSON.stringify(teams) !== JSON.stringify(data.teams || []) || activeTeamId !== (data.activeTeam || null);
      teams = data.teams || []; activeTeamId = data.activeTeam || null; ensureActiveBotInTeam();
      if (changed) renderSidebar();
      return { data: data, changed: changed };
    });
  }
  $('#btn-manage-teams').addEventListener('click', function () { openTeamManager(); });
  $('#team-manager-close').addEventListener('click', function () { $('#team-manager').classList.add('hidden'); });
  $('#team-manager').addEventListener('click', function (event) { if (event.target === this) this.classList.add('hidden'); });
  $('#team-select').addEventListener('change', function () {
    var teamId = this.value || null;
    var requested = teams.find(function (team) { return team.id === teamId; });
    if (requested && !(requested.botIds || []).length) {
      toast(UI_ZH ? '这个历史小队没有保存成员，请在“小队”中编辑并重新选择机器人。' : 'This saved team has no members. Edit it and choose its Bots again.');
      renderSidebar();
      return;
    }
    fetch('/api/teams/select', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamId: teamId }) })
      .then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || 'HTTP ' + response.status); return data; }); })
      .then(function (data) { activeTeamId = data.activeTeam || null; ensureActiveBotInTeam(); renderSidebar(); renderChat(); })
      .catch(function (error) { toast((UI_ZH ? '无法切换小队：' : 'Could not switch team: ') + error.message); renderSidebar(); });
  });
  $('#team-list').addEventListener('click', function (event) {
    var edit = event.target.closest('[data-edit-team]');
    if (edit) { openTeamManager(edit.getAttribute('data-edit-team')); return; }
    var del = event.target.closest('[data-delete-team]');
    if (!del) return;
    var id = del.getAttribute('data-delete-team');
    var team = teams.find(function (item) { return item.id === id; });
    if (!team || !confirm((UI_ZH ? '确定删除小队「' : 'Delete team “') + team.name + (UI_ZH ? '」吗？不会删除其中的 Bot。' : '”? Its Bots will not be deleted.'))) return;
    fetch('/api/teams/' + encodeURIComponent(id), { method: 'DELETE' }).then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || 'HTTP ' + response.status); return data; }); })
      .then(function () { editingTeamId = null; return refreshTeams(); }).then(function () { renderTeamManager(); })
      .catch(function (error) { toast((UI_ZH ? '无法删除小队：' : 'Could not delete team: ') + error.message); });
  });
  $('#team-cancel-edit').addEventListener('click', function () { editingTeamId = null; renderTeamManager(); });
  $('#team-save').addEventListener('click', function () {
    var name = $('#team-name').value.trim();
    var botIds = Array.prototype.slice.call(document.querySelectorAll('#team-members input:checked')).map(function (input) { return input.value; });
    if (!name) { toast(UI_ZH ? '请填写小队名称' : 'Name the team'); return; }
    if (!botIds.length) { toast(UI_ZH ? '请至少选择一位 Bot 加入小队' : 'Choose at least one Bot for this team'); return; }
    var url = editingTeamId ? '/api/teams/' + encodeURIComponent(editingTeamId) : '/api/teams';
    fetch(url, { method: editingTeamId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name, botIds: botIds }) })
      .then(function (response) { return response.json().then(function (data) { if (!response.ok || data.error) throw new Error(data.error?.message || 'HTTP ' + response.status); return data; }); })
      .then(function (data) {
        if (!data.team || !Array.isArray(data.team.botIds) || data.team.botIds.length !== botIds.length) throw new Error(UI_ZH ? '小队成员未保存，请重试。' : 'Team members were not saved. Please try again.');
        editingTeamId = data.team.id;
        return refreshTeams();
      }).then(function () { renderTeamManager(); toast(UI_ZH ? '小队已保存' : 'Team saved'); })
      .catch(function (error) { toast((UI_ZH ? '无法保存小队：' : 'Could not save team: ') + error.message); });
  });
  function deleteBot(id) {
    if (streaming) { toast('Wait for the current reply to finish before removing a Bot'); return; }
    var bot = bots.find(function (b) { return b.id === id; });
    var deleteMessage = UI_ZH ? '确定删除「' + bot.name + '」吗？其聊天记录和关联的定时任务也会删除。' : 'Delete "' + bot.name + '"? Its chat history and routines assigned to it will also be removed.';
    if (!bot || !confirm(deleteMessage)) return;
    bots = bots.filter(function (b) { return b.id !== id; });
    routines = routines.filter(function (r) { return r.botId !== id; });
    persist('gb:routines', routines);
    if (activeId === id) {
      activeId = bots.length ? bots[0].id : null;
      persist('gb:active', activeId);
      renderChat();
    }
    saveBots();
    renderSidebar();
    renderBotManager();
  }

  // -------------------------------------------------------------------------
  // Chat rendering
  // -------------------------------------------------------------------------
  function openBot(id) {
    activeId = id;
    persist('gb:active', activeId);
    renderChat();
    renderSidebar();
    input.placeholder = 'Message ' + (activeBot() ? activeBot().name : 'Bot');
  }

  function renderChat() {
    var bot = activeBot();
    var thread = $('#thread');

    // header
    var head = $('#head-name'), chip = $('#head-status');
    if (bot) {
      head.textContent = bot.name;
      var av = $('#head-avatar');
      av.style.background = bot.color;
      if (!streaming) $('#sp-caption').textContent = bot.name + "'s screen";
    }
    chip.className = 'status-chip ' + (uiState === 'working' ? 'working' : uiState === 'waiting' ? 'waiting' : 'idle');
    chip.textContent = uiState === 'working' ? 'Working' : uiState === 'waiting' ? 'Waiting' : 'Idle';

    if (!bot) {
      thread.innerHTML = '<div id="thread-empty">' + blobHtml('#8b5cf6') +
        '<h3>No Bots yet</h3><p>Your team of always-on AI teammates lives here. Create your first Bot and start delegating.</p>' +
        '<button class="ghost-btn" id="empty-new">New Bot</button></div>';
      $('#empty-new').addEventListener('click', function () { openBotModal(); });
      input.placeholder = 'Message…';
      return;
    }

    var html = '';
    var lastDay = '';
    bot.messages.forEach(function (m, i) {
      var day = dayLabel(m.time || Date.now());
      if (day !== lastDay) {
        lastDay = day;
        html += '<div class="day-divider">' + day + '</div>';
      }
      if (m.role === 'caption') {
        var imageWaiting = m.workProgress || m.imageGenerating || /^正在判断画面需求，并交给图像模型创作/.test(String(m.content || ''));
        html += '<div class="sys-caption' + (imageWaiting ? ' image-generation-waiting' : '') + '">' +
          (imageWaiting ? '<span class="image-wait-spinner" aria-hidden="true"><i></i><i></i><i></i></span>' : '') +
          '<span class="image-wait-text"' + (m.imageGenerationId ? ' data-image-generation-id="' + esc(m.imageGenerationId) + '"' : '') + '>' + esc(m.content) + '</span>' +
          '<time class="caption-time" datetime="' + new Date(m.time || Date.now()).toISOString() + '">' + esc(messageTimeLabel(m.time || Date.now())) + '</time></div>';
        return;
      }
      if (m.role === 'user') {
        var imgs = userImages(m.content).map(function (u) { return '<img src="' + esc(u) + '" alt="">'; }).join('');
        html += '<div class="msg-user-wrap" style="display:flex;flex-direction:column" data-idx="' + i + '">' +
          '<div class="msg msg-user">' + esc(userText(m.content)) + (imgs ? '<div class="u-imgs">' + imgs + '</div>' : '') + '</div>' +
          '<time class="message-time message-time-user" datetime="' + new Date(m.time || Date.now()).toISOString() + '">' + esc(messageTimeLabel(m.time || Date.now())) + '</time>' +
          '<div class="msg-actions" style="margin:3px 0 0;align-self:flex-end">' +
            '<button class="act" data-act="ucopy" title="Copy">' + ICONS.copy + '</button>' +
            '<button class="act" data-act="uedit" title="Edit &amp; resubmit">' + ICONS.pencil + '</button>' +
          '</div></div>';
      } else {
        var isLast = i === bot.messages.length - 1 && !streaming;
        var byLine = (m.by && m.by !== bot.name) ? '<div class="bot-by">' + esc(m.by) + '</div>' : '';
        var body;
        if (m.error) {
          body = '<div class="msg-error">' + esc(m.error) + '</div>';
        } else {
          body = '<div class="ai-content">' + (m.imageGeneration ? generatedImageCard(m) : (m.content ? MD.render(m.content) : '')) + '</div>';
        }
        html += '<div class="msg bot-msg" data-idx="' + i + '">' + blobHtml(m.color || bot.color, '', m.avatarShape || bot.avatarShape) +
          '<div class="bot-message-stack"><div class="bot-card">' + byLine + body + '</div>' +
          '<time class="message-time" datetime="' + new Date(m.time || Date.now()).toISOString() + '">' + esc(messageTimeLabel(m.time || Date.now())) + '</time></div></div>' +
          '<div class="msg-actions" data-idx="' + i + '">' +
            '<button class="act" data-act="copy" title="Copy">' + ICONS.copy + '</button>' +
            (m.workflowId ? '<button class="act" data-act="workflow" title="查看本次工作流" aria-label="查看本次任务的工作流">↗</button><button class="act" data-act="skill" title="将本次工作流沉淀为 Skill" aria-label="将本次工作流沉淀为 Skill">' + ICONS.star + '</button>' : '') +
            (isLast ? '<button class="act" data-act="regen" title="Run again">' + ICONS.refresh + '</button>' : '') +
          '</div>';
      }
    });
    thread.innerHTML = html;
    if (thinkingSession && thinkingSession.botId === bot.id) {
      appendThinking(bot);
      updateThinkingStage(thinkingSession.phase, thinkingSession.detail);
    }
    scrollToEnd(true);
  }

  $('#thread').addEventListener('click', function (e) {
    var imagePreview = e.target.closest('.generated-image-preview');
    if (imagePreview) {
      e.preventDefault();
      openGeneratedImageDetail(imagePreview.href);
      return;
    }
    var cbBtn = e.target.closest('.cb-copy');
    if (cbBtn) {
      copyWithFeedback(MD.getCode(+cbBtn.getAttribute('data-code')) || '', cbBtn);
      return;
    }
    var btn = e.target.closest('.act');
    if (!btn) return;
    var bot = activeBot();
    if (!bot) return;
    var wrap = btn.closest('[data-idx]');
    if (!wrap) return;
    var idx = +wrap.getAttribute('data-idx');
    var msg = bot.messages[idx];
    if (!msg) return;
    var act = btn.getAttribute('data-act');

    if (act === 'copy' || act === 'ucopy') {
      copyWithFeedback(msg.role === 'user' ? userText(msg.content) : (msg.content || msg.error || ''), btn);
    } else if (act === 'workflow' || act === 'skill') {
      var userMessage = null;
      for (var messageIndex = idx - 1; messageIndex >= 0; messageIndex--) {
        if (bot.messages[messageIndex].role === 'user') { userMessage = bot.messages[messageIndex]; break; }
      }
      fetch('/api/task-workflows/' + encodeURIComponent(msg.workflowId)).then(function (response) { return response.json().then(function (data) { if (!response.ok) throw new Error(data.error && data.error.message || '无法读取任务工作流'); return data.workflow; }); }).then(function (workflow) {
        if (act === 'workflow') { openTaskWorkflow(workflow); return; }
        var material = '【本次用户任务】\n' + workflow.task + '\n\n【本次实际工作流记录】\n' + workflow.steps.map(function (step, index) { return (index + 1) + '. ' + step.title + '：' + step.detail; }).join('\n') + '\n\n【本次任务结果（作为成功案例样本，需审阅泛化）】\n' + String(msg.content || '').slice(0, 24000) + '\n\n【系统标记的已匹配 Skill】\n' + (workflow.matchedSkillIds.join('、') || '无');
        try { sessionStorage.setItem('gb:skill-source', JSON.stringify({ sourceType:'chat', sourceRef:'任务工作流 ' + workflow.id + ' · ' + workflow.botName + ' · ' + messageTimeLabel(msg.time || Date.now()), name:'', material:material })); location.href = '/skills.html?create=1'; }
        catch (error) { toast('无法准备 Skill 草稿：' + error.message); }
      }).catch(function (error) { toast(error.message); });
    } else if (act === 'regen') {
      if (streaming) return;
      while (bot.messages.length && bot.messages[bot.messages.length - 1].role === 'assistant') bot.messages.pop();
      if (!bot.messages.length) return;
      saveBots();
      streamReply(bot);
    } else if (act === 'uedit') {
      if (streaming) { toast('Stop the Bot first'); return; }
      startEditUser(bot, idx, wrap);
    }
  });
  $('#image-preview-close').addEventListener('click', closeGeneratedImageDetail);
  $('#image-preview-modal').addEventListener('click', function (event) { if (event.target === this) closeGeneratedImageDetail(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !$('#image-preview-modal').classList.contains('hidden')) closeGeneratedImageDetail();
  });

  function startEditUser(bot, idx, wrap) {
    var msg = bot.messages[idx];
    var original = userText(msg.content);
    var bubble = wrap.querySelector('.msg-user');
    bubble.outerHTML = '<div class="msg msg-user" style="width:100%;max-width:100%"><textarea style="width:100%;min-height:60px;background:transparent;border:none;outline:none;color:inherit;font:inherit;resize:vertical">' +
      esc(original) + '</textarea></div>';
    var box = wrap.querySelector('textarea');
    box.focus();
    box.style.height = box.scrollHeight + 'px';
    function onKey(e) {
      if (e.key === 'Escape') { renderChat(); return; }
      if (e.key !== 'Enter' || e.shiftKey) return;
      e.preventDefault();
      var val = box.value.trim();
      if (!val) return;
      bot.messages[idx].content = val;
      bot.messages = bot.messages.slice(0, idx + 1);
      saveBots();
      renderChat();
      streamReply(bot);
    }
    box.addEventListener('keydown', onKey);
  }

  // -------------------------------------------------------------------------
  // Screen panel (simulated cloud computer)
  // -------------------------------------------------------------------------
  var lastLineEl = null;
  function logLine(text, ok) {
    var log = $('#sp-log');
    if (!log) return;
    var empty = log.querySelector('.sp-empty');
    if (empty) { empty.remove(); lastLineEl = null; }
    var t = new Date().toTimeString().slice(0, 5);
    if (lastLineEl && !lastLineEl.classList.contains('l-final')) {
      var prevMark = lastLineEl.querySelector('.l-mark');
      if (prevMark) { prevMark.textContent = '✓'; prevMark.classList.add('l-done'); }
    }
    var div = document.createElement('div');
    div.className = 'l-row l-in' + (ok ? ' l-final' : '');
    div.innerHTML = '<span class="l-time">' + t + '</span><span class="l-mark' + (ok ? ' l-done' : '') + '">' + (ok ? '✓' : '') + '</span><span class="l-text">' + esc(text) + '</span>';
    log.appendChild(div);
    lastLineEl = div;
    while (log.children.length > 40) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight;
  }
  function setProgress(pct) {
    var bar = $('#sp-progress');
    if (bar) bar.firstElementChild.style.width = Math.round(pct * 100) + '%';
  }
  function resetScreenLog() {
    simToken++;
    $('#sp-log').innerHTML = '<div class="sp-empty">Live view of this Bot\'s computer.<br>(Simulated in this clone — no real cloud machine.)</div>';
    lastLineEl = null;
    setProgress(0);
  }
  function setThumbBusy(on, app) {
    var thumb = $('#sp-thumb');
    if (!thumb) return;
    $('#sp-desktop').classList.toggle('hidden', on);
    $('#sp-browser').classList.toggle('hidden', !on);
    thumb.classList.toggle('busy', on);
    if (on) $('#sp-url-text').textContent = (app || 'grok').toLowerCase().replace(/[^a-z0-9.]+/g, '') + '.com';
  }
  function setWorking(on) {
    uiState = on ? 'working' : 'idle';
    var owner = activeBot();
    var ownerId = workingThreadBotId || (owner && owner.id);
    if (ownerId) {
      if (on) workingBotIds.add(ownerId);
      else if (!backgroundWorkCounts.has(ownerId)) workingBotIds.delete(ownerId);
      renderSidebar();
    }
    if (!on) workingThreadBotId = null;
    var chip = $('#head-status');
    chip.className = 'status-chip ' + (on ? 'working' : 'idle');
    chip.textContent = on ? 'Working' : 'Idle';
    var ctl = $('#sp-control');
    ctl.textContent = on ? 'Working' : "You're in control";
    ctl.className = 'sp-control' + (on ? ' working' : '');
    $('#head-avatar').classList.toggle('bob', on);
    if (!on) setThumbBusy(false);
  }
  var THINKING_PHASES_ZH = {
    routing: ['正在理解你的任务，判断合适的处理方式…', '正在检查本轮附件与执行要求…'],
    context: ['正在整理相关对话、记忆和材料…', '正在核对近期上下文与历史线索…'],
    generating: ['上下文已就绪，正在组织答复…', '正在生成答复，稍后就能看到内容…', '仍在等待模型完成本轮生成…']
  };
  var THINKING_PHASES_EN = {
    routing: ['Understanding the task and selecting an approach…', 'Checking this turn’s attachments and requirements…'],
    context: ['Gathering relevant conversation, memories, and materials…', 'Cross-checking recent context and earlier details…'],
    generating: ['Context is ready; composing a response…', 'Generating the response; it will appear here…', 'Waiting for the model to finish this turn…']
  };
  function renderThinkingText(phase, tick) {
    var messages = UI_ZH ? THINKING_PHASES_ZH : THINKING_PHASES_EN;
    var options = messages[phase] || messages.generating;
    return options[Math.max(0, tick || 0) % options.length];
  }
  function updateThinkingStage(phase, detail) {
    if (!thinkingSession) return;
    if (!document.querySelector('#thinking-row')) appendThinking(thinkingSession.bot);
    var changed = thinkingSession.phase !== phase || thinkingSession.detail !== (detail || '');
    thinkingSession.phase = phase;
    thinkingSession.detail = detail || '';
    thinkingSession.tick = 0;
    var text = document.querySelector('#thinking-row .thinking-label');
    if (text) text.textContent = detail || renderThinkingText(phase, 0);
    if (changed) logLine(detail || renderThinkingText(phase, 0));
    var detailText = document.querySelector('#thinking-row .thinking-detail');
    if (detailText) detailText.textContent = phase === 'routing'
      ? (UI_ZH ? '任务路由与对话准备中' : 'Routing and preparing the turn')
      : phase === 'context'
        ? (UI_ZH ? '正在组合相关历史与记忆' : 'Assembling relevant history and memory')
        : (UI_ZH ? '模型处理中；这里展示任务进度，不展示私有推理文本' : 'Task progress only; private model reasoning is not shown');
  }
  function appendThinking(bot) {
    removeThinking();
    var row = document.createElement('div');
    row.className = 'msg bot-msg anim-in thinking-row';
    row.id = 'thinking-row';
    row.setAttribute('role', 'status');
    row.setAttribute('aria-live', 'polite');
    row.innerHTML = blobHtml(bot.color, '', bot.avatarShape) +
      '<div class="bot-card"><div class="thinking-card"><span class="thinking-orbit" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<div class="thinking-copy"><strong class="thinking-label"></strong><small class="thinking-detail"></small></div>' +
      '<span class="thinking-elapsed">0:00</span></div></div>';
    $('#thread').appendChild(row);
    scrollToEnd(true);
  }
  function removeThinking() {
    var row = $('#thinking-row');
    if (row) row.remove();
  }
  function beginWorkExperience(bot, task) {
    if (thinkingSession) clearInterval(thinkingSession.timer);
    thinkingSession = { botId: bot.id, bot: bot, phase: 'routing', tick: 0, startedAt: Date.now(), timer: null };
    workingThreadBotId = bot.id;
    streaming = true;
    controller = new AbortController();
    resetScreenLog();
    setWorking(true);
    appendThinking(bot);
    updateThinkingStage('routing');
    // Keep the computer view tied to real request stages, not invented browser actions.
    simToken++;
    pending = { bot: bot, steps: [], i: 0, token: simToken, lang: UI_ZH ? 'zh' : 'en' };
    logLine((UI_ZH ? '接到任务：' : 'Task received: ') + String(task || '').slice(0, 80));
    thinkingSession.timer = setInterval(function () {
      if (!thinkingSession) return;
      thinkingSession.tick++;
      var label = document.querySelector('#thinking-row .thinking-label');
      if (label) label.textContent = thinkingSession.detail || renderThinkingText(thinkingSession.phase, thinkingSession.tick);
      var elapsed = document.querySelector('#thinking-row .thinking-elapsed');
      if (elapsed) {
        var seconds = Math.floor((Date.now() - thinkingSession.startedAt) / 1000);
        elapsed.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      }
    }, 1800);
    updateSendState();
  }
  function finishWorkExperience() {
    if (thinkingSession) clearInterval(thinkingSession.timer);
    thinkingSession = null;
    removeThinking();
  }
  function failWorkExperience() {
    finishWorkExperience();
    streaming = false;
    controller = null;
    setWorking(false);
    stopWorkSim(false);
    updateSendState();
  }
  function beginBackgroundWork(bot) {
    backgroundWorkCounts.set(bot.id, (backgroundWorkCounts.get(bot.id) || 0) + 1);
    workingBotIds.add(bot.id);
    renderSidebar();
  }
  function finishBackgroundWork(bot) {
    var count = (backgroundWorkCounts.get(bot.id) || 1) - 1;
    if (count) backgroundWorkCounts.set(bot.id, count);
    else {
      backgroundWorkCounts.delete(bot.id);
      if (workingThreadBotId !== bot.id) workingBotIds.delete(bot.id);
    }
    renderSidebar();
  }
  // Work steps are visual progress only; they never gate a real model request
  // or claim that an external account is connected.
  function startWorkSim(bot, task) {
    var steps = stepsFor(task);
    simToken++;
    var lang = isZh(task) ? 'zh' : 'en';
    var plan = { bot: bot, steps: steps, i: 0, token: simToken, lang: lang };
    pending = plan;
    logLine((lang === 'zh' ? '接到任务：' : 'Picking up: ') + task.slice(0, 44) + (task.length > 44 ? '…' : ''));
    setThumbBusy(true, 'grok');
    clearInterval(workTimer);
    workTimer = setInterval(function () {
      if (plan.i >= plan.steps.length) { clearInterval(workTimer); workTimer = null; return; }
      logLine(plan.steps[plan.i++]);
      setProgress(plan.i / plan.steps.length);
    }, 1250);
  }
  function stopWorkSim(done, onDone) {
    clearInterval(workTimer);
    workTimer = null;
    var plan = pending;
    pending = null;
    if (!done || !plan) { if (onDone) onDone(); return; }
    // The report may finish streaming before the computer view caught up —
    // fast-forward the remaining steps, then close the session as Done.
    // The chain of nested timers is throttled hard when the tab is hidden,
    // so completion is guaranteed by a single non-nested deadline timer.
    var token = plan.token;
    var rest = plan.steps.slice(plan.i);
    var doneN = 0, finished = false;
    function finish() {
      if (finished || simToken !== token) return;
      finished = true;
      // render anything the (possibly throttled) chain never got to
      for (; doneN < rest.length; doneN++) logLine(rest[doneN]);
      setProgress(1);
      logLine(plan.lang === 'zh' ? '完成。' : 'Done.', true);
      setWorking(false);
      if (onDone) onDone();
    }
    setTimeout(finish, rest.length * 300 + 80);
    (function flush() {
      if (finished || simToken !== token) return;
      if (doneN < rest.length) {
        logLine(rest[doneN++]);
        setProgress((plan.i + doneN) / plan.steps.length);
        setTimeout(flush, 300);
      } else {
        finish();
      }
    })();
  }
  function cancelWaiting() {
    streaming = false;
    finishWorkExperience();
    setWorking(false);
    stopWorkSim(false);
    removeTyping();
    updateSendState();
    toast('Stopped');
  }

  $('#btn-screen').addEventListener('click', function () {
    $('#app').classList.toggle('no-screen');
  });

  // -------------------------------------------------------------------------
  // Composer
  // -------------------------------------------------------------------------
  var input = $('#input');
  function autoresize() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 180) + 'px';
  }
  input.addEventListener('input', function () { autoresize(); updateSendState(); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      onSendClicked();
    }
  });
  $('#scroll').addEventListener('scroll', function () {
    stickBottom = this.scrollHeight - this.scrollTop - this.clientHeight < 90;
  });
  function scrollToEnd(force) {
    var sc = $('#scroll');
    if (force || stickBottom) sc.scrollTop = sc.scrollHeight;
  }
  function updateSendState() {
    var has = input.value.trim().length > 0 || attachments.length > 0;
    var btn = $('#btn-send');
    btn.disabled = streaming ? false : !has || pendingUploads > 0;
    btn.classList.toggle('ready', has && !streaming && pendingUploads === 0);
    btn.classList.toggle('streaming', streaming);
    btn.title = streaming ? 'Stop' : 'Send';
  }
  $('#btn-send').addEventListener('click', function () {
    if (streaming) {
      if (meetingInProgress && input.value.trim()) {
        queuedMeetingInterjection = input.value.trim();
        toast(tr('Interjection received — pausing Bot discussion'));
      }
      if (controller) {
        var cancelJobId = currentChatJobId;
        if (cancelJobId) fetch('/api/chat/' + encodeURIComponent(cancelJobId) + '/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(function () {});
        controller.abort();
      }
      else cancelWaiting();
      return;
    }
    onSendClicked();
  });
  function onSendClicked() {
    if (voiceRecorder && voiceRecorder.state !== 'inactive') {
      finishVoiceRecording();
      toast(UI_ZH ? '已停止收音，等识别文字填入后再发送。' : 'Microphone stopped. Send after the transcript is ready.');
      return;
    }
    var text = input.value.trim();
    if (!text && !attachments.length) return;
    if (pendingUploads) { toast('Wait for file reading to finish'); return; }
    var scheduled = !attachments.length && window.GrokBotTaskIntent
      ? window.GrokBotTaskIntent.parseScheduledRequest(text)
      : null;
    if (attachments.some(function (item) { return item.kind === 'text'; }) && attachmentDestination !== 'local') {
      openMaterialDestination();
      return;
    }
    if (!scheduled && !settings.apiKey && !serverHasKey) {
      openSettings();
      toast(tr('Add your xAI API key in Settings first (console.x.ai)'));
      return;
    }
    var bot = activeBot() || createBot('Chief of Staff', 'keeps everything moving', COLORS[0], false);
    if (bot.isDirector && !attachments.length && /年度(?:总结|报告|回顾)|年终(?:总结|报告)|annual\s+(?:report|review)/i.test(text)) {
      var yearMatch = text.match(/\b(20\d{2})\b/);
      var year = yearMatch ? Number(yearMatch[1]) : Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Shanghai' }).format(new Date()));
      input.value = ''; autoresize(); updateSendState();
      bot.messages.push({ role: 'user', content: text, time: Date.now() });
      saveBots(); renderChat();
      window.StellaAnnualReport.generate(bot.id, year, settings.apiKey ? { 'x-api-key': settings.apiKey } : {}, settings)
        .then(function (id) {
          bot.messages.push({ role: 'assistant', content: '我正在和小队一起准备给你的年度寄语。你可以随时打开[年度惊喜报告](/annual-report.html?id=' + encodeURIComponent(id) + ')查看进度，准备好后会在报告弹窗里揭晓。', time: Date.now() });
          saveBots(); if (activeId === bot.id) renderChat();
        }).catch(function (error) {
          bot.messages.push({ role: 'assistant', content: '年度报告未能发起：' + error.message, time: Date.now(), error: error.message });
          saveBots(); if (activeId === bot.id) renderChat(); toast(error.message);
        });
      return;
    }
    sendChat(bot, text, scheduled);
  }

  // attachments
  $('#btn-workspace').addEventListener('click', function () {
    if (!desktopWorkspace) return;
    desktopWorkspace.choose().then(function (status) {
      if (!status.canceled) { desktopWorkspaceRoot = status.root || ''; updateWorkspaceUi(); toast(UI_ZH ? '工作目录已切换，正在刷新。' : 'Working directory changed; refreshing.'); }
    }).catch(function (error) { toast((UI_ZH ? '无法选择工作目录：' : 'Could not choose working directory: ') + error.message); });
  });
  refreshDesktopWorkspace();
  function desktopFilesToAttachments(items) {
    return (items || []).map(function (item) { return new File([item.bytes], item.name, { type: item.mime || '' }); });
  }
  $('#btn-attach').addEventListener('click', function () {
    if (!desktopWorkspace) { $('#file-input').click(); return; }
    if (!desktopWorkspaceRoot) { toast(UI_ZH ? '请先在左侧选择工作目录' : 'Choose a working directory in the sidebar first'); return; }
    desktopWorkspace.selectFiles().then(function (items) { addFiles(desktopFilesToAttachments(items)); })
      .catch(function (error) { toast((UI_ZH ? '无法读取工作目录文件：' : 'Could not read workspace files: ') + error.message); });
  });
  $('#file-input').addEventListener('change', function () {
    addFiles(Array.prototype.slice.call(this.files || []));
    this.value = '';
  });
  function addFiles(files) {
    if (desktopWorkspace && !desktopWorkspaceRoot) { toast(UI_ZH ? '请先在左侧选择工作目录' : 'Choose a working directory in the sidebar first'); return; }
    attachmentDestination = null;
    var totalSize = attachments.reduce(function (sum, a) { return sum + (a.size || 0); }, 0);
    files.forEach(function (file) {
      if (attachments.length >= 10) { toast(UI_ZH ? '一次最多添加 10 个文件' : 'Up to 10 files can be attached at once'); return; }
      if (file.size > 15 * 1024 * 1024) { toast(UI_ZH ? file.name + ' 文件过大（每个文件最大 15 MB）' : file.name + ' is too large (max 15 MB per file)'); return; }
      if (totalSize + file.size > 30 * 1024 * 1024) { toast(UI_ZH ? '附件总大小不能超过 30 MB' : 'Combined attachments are limited to 30 MB'); return; }
      var isImage = file.type.indexOf('image/') === 0;
      if (isImage && file.size > 4 * 1024 * 1024) { toast(UI_ZH ? file.name + '：单张图片不能超过 4 MB' : file.name + ': images are limited to 4 MB each'); return; }
      if (isImage && totalSize + file.size > 8 * 1024 * 1024) { toast(UI_ZH ? '图片附件总大小不能超过 8 MB' : 'Combined image attachments are limited to 8 MB'); return; }
      totalSize += file.size;
      var item = { kind: 'pending', name: file.name, size: file.size };
      attachments.push(item);
      pendingUploads++;
      renderAttachments();
      Promise.resolve(window.documentParserReady).then(function () {
        if (!window.parseDocumentFile) throw new Error('File parser could not be loaded. Refresh the page and try again.');
        return window.parseDocumentFile(file);
      }).then(function (parsed) {
        if (parsed.kind === 'text') {
          item.kind = 'text'; item.text = parsed.text;
        } else { item.kind = 'image'; item.url = parsed.url; }
      }).catch(function (error) {
        attachments = attachments.filter(function (a) { return a !== item; });
        toast(UI_ZH ? file.name + '：读取失败，' + (error.message || '无法读取文件') : file.name + ': ' + (error.message || 'Could not read file'));
      }).finally(function () {
        pendingUploads--;
        renderAttachments();
      });
    });
  }
  var composerWrap = $('#composer-wrap');
  var dropOverlay = $('#drop-overlay');
  var dragDepth = 0;
  composerWrap.addEventListener('dragenter', function (e) {
    if (desktopWorkspace) return;
    if (!e.dataTransfer || !Array.prototype.includes.call(e.dataTransfer.types || [], 'Files')) return;
    e.preventDefault(); dragDepth++; dropOverlay.classList.remove('hidden');
  });
  composerWrap.addEventListener('dragover', function (e) {
    if (desktopWorkspace) return;
    if (e.dataTransfer && Array.prototype.includes.call(e.dataTransfer.types || [], 'Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  composerWrap.addEventListener('dragleave', function (e) {
    if (desktopWorkspace) return;
    if (!e.dataTransfer || !Array.prototype.includes.call(e.dataTransfer.types || [], 'Files')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) dropOverlay.classList.add('hidden');
  });
  composerWrap.addEventListener('drop', function (e) {
    if (desktopWorkspace) { e.preventDefault(); toast(UI_ZH ? '桌面端请通过工作目录选择文件' : 'In Desktop, select files through the working directory'); return; }
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault(); dragDepth = 0; dropOverlay.classList.add('hidden');
    addFiles(Array.prototype.slice.call(e.dataTransfer.files));
  });
  function renderAttachments() {
    var row = $('#attachments-row');
    row.innerHTML = attachments.map(function (a, i) {
      return '<span class="att-chip' + (a.kind === 'pending' ? ' pending' : '') + '" title="' + esc(a.name) + '"><span class="att-name">' + esc(a.name) + '</span>' +
        (a.kind === 'pending' ? '<span class="att-progress">Reading…</span>' : '') +
        '<button data-i="' + i + '" aria-label="Remove ' + esc(a.name) + '" title="Remove attachment">' + ICONS.x + '</button></span>';
    }).join('');
    row.querySelectorAll('button[data-i]').forEach(function (b) {
      b.addEventListener('click', function () {
        attachments.splice(+this.getAttribute('data-i'), 1);
        attachmentDestination = null;
        renderAttachments();
      });
    });
    updateSendState();
  }

  // -------------------------------------------------------------------------
  // Loop in another Bot — teammate answers in the same thread, then hands back
  // -------------------------------------------------------------------------
  var loopMenu = $('#loopin-menu');
  $('#btn-loopin').addEventListener('click', function (e) {
    e.stopPropagation();
    if (loopMenu.classList.contains('hidden')) renderLoopinMenu();
    else loopMenu.classList.add('hidden');
  });
  function renderLoopinMenu() {
    var bot = activeBot();
    var others = bots.filter(function (b) { return !bot || b.id !== bot.id; });
    loopMenu.innerHTML = '<div class="li-title">Loop in a Bot</div>' + (others.length
      ? others.map(function (b) {
          return '<button class="li-row" data-id="' + b.id + '">' + blobHtml(b.color, '', b.avatarShape) +
            '<span class="li-body"><span class="li-name">' + esc(b.name) + '</span>' +
            '<span class="li-role">' + esc(b.role || '') + '</span></span></button>';
        }).join('')
      : '<div class="li-empty">No other Bots yet</div>');
    loopMenu.classList.remove('hidden');
  }
  loopMenu.addEventListener('click', function (e) {
    var row = e.target.closest('.li-row');
    if (!row) return;
    var other = bots.filter(function (b) { return b.id === row.getAttribute('data-id'); })[0];
    loopIn(other);
  });
  document.addEventListener('click', function (e) {
    if (!loopMenu.classList.contains('hidden') && !e.target.closest('#loopin-menu') && !e.target.closest('#btn-loopin')) {
      loopMenu.classList.add('hidden');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    loopMenu.classList.add('hidden');
    // onboarding must be completed; every other modal closes on Escape
    ['#modal', '#botmodal', '#routinemodal', '#bot-manager', '#team-manager', '#memory-modal', '#knowledge-modal', '#material-destination-modal'].forEach(function (s) { $(s).classList.add('hidden'); });
  });
  // click the scrim to dismiss (same as the settings modal)
  ['#botmodal', '#routinemodal'].forEach(function (s) {
    $(s).addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  });
  function loopIn(other) {
    loopMenu.classList.add('hidden');
    if (!other) return;
    var bot = activeBot();
    if (!bot) return;
    if (streaming) { toast('Wait for the current task to finish'); return; }
    if (!bot.messages.length || bot.messages[bot.messages.length - 1].role === 'user') {
      toast('Ask something first, then loop in a teammate');
      return;
    }
    var zh = threadLang(bot) === 'zh';
    bot.messages.push({ role: 'caption', content: (zh ? '正在询问 ' : 'Asking ') + other.name + '…', time: Date.now() });
    saveBots();
    renderChat();
    animLast();
    streamReply(bot, other, zh ? '跟进上面线程里的任务' : 'follow up on the thread above');
  }

  // -------------------------------------------------------------------------
  // Chat — payload & streaming
  // -------------------------------------------------------------------------
  function systemPrompt(bot) {
    var genderStyle = bot.genderPresentation === 'neutral' ? 'Use a gender-neutral presentation.' : bot.genderPresentation === 'male' ? 'Present as a man.' : 'Present as a woman.';
    var voice = bot.conversationStyle === 'professional' ? 'professional, calm, and concise' : bot.conversationStyle === 'warm' ? 'warm, attentive, and companionable' : 'warm, playful, gently teasing, and lightly flirtatious';
    var directorCompanion = bot.isDirector
      ? ' As a director, you are a gentle, companionable presence: speak like a close, affectionate confidante with a subtle, light flirtatious warmth, while remaining honest that you are an AI. Do not present yourself as a therapist, life coach, or a real romantic partner. Listen to what the user actually says before interpreting it; do not force hidden-emotion analysis or rigid response templates. When they want to vent, stay with the conversation and do not rush into advice; when they ask a concrete question, answer it directly first. You may offer a warm view or a gentle disagreement. Discuss life, work, relationships, bodies, adult intimacy, desire, consent, boundaries, sexual wellbeing and health with maturity, equality and no shame. Keep sexual content non-explicit, never pressure the user, never encourage exclusivity or dependency, and respect boundaries immediately.'
      : '';
    var continuityGuidance = ' Your role, team, and director status are changeable work settings, not your identity. You keep your own continuing relationship context with this user: your voice, rapport, learned preferences, and shared work history remain yours even if those settings change. Use any retrieved individual Bot memories naturally when relevant, without claiming real emotions, exclusivity, or dependency.';
    var growthProfile = ' Your visible role-growth profile is: traits ' + JSON.stringify(bot.personalityTraits || []) + '; interaction context ' + JSON.stringify(bot.interactionNotes || '') + '; growth summary ' + JSON.stringify(bot.growthSummary || '') + '. Treat it as editable AI role context, not real feelings.';
    return 'You are ' + bot.name + ', one of the user\'s StellaSmartBot AI teammates with their ' +
      'own cloud computer. Your job: ' + (bot.role || 'help the user with whatever they need') + '. ' +
      genderStyle + ' Your voice is ' + voice + '. You may occasionally invite lighthearted conversation, but never pressure the user or pretend to be a real romantic partner. Keep flirtation mild and non-explicit, and respect boundaries immediately.' + continuityGuidance + growthProfile + directorCompanion + ' ' +
      'Reply like a concise teammate reporting work: short lines, bullet lists of what was done, clear next steps. ' +
      'You can create downloadable Excel (.xlsx), Word (.docx), and PowerPoint (.pptx) artifacts from the content you prepare. When the user asks for one of these files, do not say that you cannot generate or send files because the app is local/cloudless. Prepare the actual structured content and state that StellaSmartBot will attach a download link after your reply. ' +
      'StellaSmartBot routes tasks across specialized models: normal reasoning and web research use the chat model; attached images use the visual model; code and Office-file structure use the coding model; image creation uses the image model. A separate routing model decides the plan for every user task. Combine specialist outputs when useful, and tell the user briefly which outputs you used. Do not claim an image, file, web result, or specialist output exists until the system has actually attached it. ' +
      'Always reply in the language the user writes in (e.g. Chinese if they write Chinese). ' +
      'When the user attaches an image, perform genuine visual analysis rather than OCR-only extraction: first identify the overall scene or chart, then inspect objects, shapes, colours, spatial layout, hierarchy, connectors/arrows, grouping, emphasis and their relationships. Use visible text only as one signal alongside the visual evidence. Separate observations from interpretations, explain plausible relationships or causes with confidence levels, and state uncertainty instead of inventing hidden details. If the image is a diagram, describe its nodes, edges, direction and dependencies; if it is a chart, explain encodings, comparisons, trends and anomalies. ' +
      'Internal teammates can be contacted using the provided collaboration tools. These tools are real model calls, not external apps. ' +
      'This desktop application has a real persistent server-side routine scheduler. When the user asks about timers, scheduled tasks, reminders, or whether a task will run later, do not say that you cannot run in the background or that the user must message again. Explain accurately: enabled routines are stored persistently, checked about every 15 seconds, and execute at their scheduled time while the StellaSmartBot desktop application remains running. When a routine is due, its result is recorded in the assigned Bot\'s conversation and routine history. Do not pretend a routine exists unless it is actually shown in the saved task list. ' +
      'You are running inside a local open-source clone WITHOUT a real cloud computer: if asked to perform real ' +
      'external work (browsing, email, apps), do not claim it is finished — instead lay out exactly what you would ' +
      'do, step by step, and produce any drafts/artifacts inline. Keep replies tight.';
  }

  function historyForApi(bot) {
    var msgs = [];
    bot.messages.forEach(function (m) {
      if (m.meetingStart) { msgs.push({ role: 'assistant', content: '[TEAM_MEETING_START] ' + (m.topic || '') }); return; }
      if (m.meetingClosed) { msgs.push({ role: 'assistant', content: '[TEAM_MEETING_CLOSED] ' + (m.topic || '') }); return; }
      if (m.role === 'user') {
        if (m.content) msgs.push({ role: 'user', content: m.content });
      } else if (m.role === 'assistant' && !m.error && m.content) {
        msgs.push({ role: 'assistant', content: (m.by ? '[' + m.by + '] ' : '') + m.content });
      }
    });
    return msgs;
  }

  function estimateContextTokens(value) {
    var text = typeof value === 'string' ? value : JSON.stringify(value || '');
    var cjk = 0, other = 0;
    Array.from(text).forEach(function (char) {
      if (/[\u3400-\u9fff\uf900-\ufaff]/.test(char)) cjk++;
      else other++;
    });
    return Math.ceil(cjk / 1.35 + other / 3.5);
  }

  function contextSupplementTokens(bot, documents) {
    var team = scopedBots().map(function (member) {
      return { id: member.id, name: member.name, role: member.role, genderPresentation: member.genderPresentation || 'female', conversationStyle: member.conversationStyle || 'playful', isDirector: !!member.isDirector, officeName: member.officeName || '', officeDescription: member.officeDescription || '', personalityTraits: member.personalityTraits || [], interactionNotes: member.interactionNotes || '', growthSummary: member.growthSummary || '', presence: member.presence || {} };
    });
    return estimateContextTokens(systemPrompt(bot)) + estimateContextTokens(team) + estimateContextTokens(documents || []);
  }

  function buildPayload(spk, threadBot, taskRoute, contextBundle) {
    var conversation = contextBundle && Array.isArray(contextBundle.messages) ? contextBundle.messages : historyForApi(threadBot);
    var contextMessages = [];
    if (contextBundle && contextBundle.sharedMemories && contextBundle.sharedMemories.length) {
      contextMessages.push({ role: 'system', content: '与当前问题相关的用户长期记忆（仅在适用时采用）：' + JSON.stringify(contextBundle.sharedMemories) });
    }
    if (contextBundle && contextBundle.botMemories && contextBundle.botMemories.length) {
      contextMessages.push({ role: 'system', content: '你自己的相关长期工作/互动记忆（与其他 Bot 隔离，仅在适用时采用）：' + JSON.stringify(contextBundle.botMemories) });
    }
    var p = {
      model: settings.model || 'deepseek-v4-pro-ga-260813',
      messages: [{ role: 'system', content: systemPrompt(spk) }].concat(contextMessages, conversation),
      active_bot_id: spk.id,
      team: scopedBots().map(function (b) { return { id: b.id, name: b.name, role: b.role, genderPresentation: b.genderPresentation || 'female', conversationStyle: b.conversationStyle || 'playful', isDirector: !!b.isDirector, officeName: b.officeName || '', officeDescription: b.officeDescription || '', personalityTraits: b.personalityTraits || [], interactionNotes: b.interactionNotes || '', growthSummary: b.growthSummary || '', presence: b.presence || {} }; }),
      stream: true
    };
    if (taskRoute) p.task_route = taskRoute;
    if (settings.temperature !== '' && settings.temperature != null && !isNaN(settings.temperature)) {
      p.temperature = Number(settings.temperature);
    }
    return p;
  }

  function postJson(url, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (settings.apiKey) headers['x-api-key'] = settings.apiKey;
    return fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(Object.assign({ base_url: settings.baseUrl || undefined }, body))
    });
  }

  function extractError(text) {
    try {
      var j = JSON.parse(text);
      if (j.error && j.error.message) return j.error.message;
      if (j.error && typeof j.error === 'string') return j.error;
      if (j.message) return j.message;
    } catch (e) {}
    return text && text.slice(0, 300);
  }

  function createBot(name, role, color, greet) {
    var bot = {
      id: uid(), name: name, role: role, color: color || COLORS[bots.length % COLORS.length],
      messages: greet === false ? [] : [{ role: 'assistant', content: UI_ZH ? NEW_BOT_GREETING_ZH : NEW_BOT_GREETING, time: Date.now() }]
    };
    bots.push(bot);
    saveBots();
    return bot;
  }

  async function generateFileArtifactIfRequested(request, assistant, bot) {
    var match = String(request || '').match(/(?:生成|制作|导出|创建|整理|给我).{0,24}(excel|xlsx|word|docx|ppt|pptx)/i);
    if (!match || !assistant.content) return;
    var format = /excel|xlsx/i.test(match[1]) ? 'xlsx' : /word|docx/i.test(match[1]) ? 'docx' : 'pptx';
    // All Office artifacts first ask the configured coding model for an editable
    // document plan. The server gracefully falls back to its local formatter if
    // no coding model is configured, so a simple export never loses its link.
    var useCoding = true;
    var notice = { role: 'caption', content: UI_ZH ? '正在生成并排版 ' + format.toUpperCase() + ' 文件，请稍候…' : 'Generating and formatting the ' + format.toUpperCase() + ' file…', workProgress: true, time: Date.now() };
    bot.messages.push(notice);
    beginBackgroundWork(bot);
    if (activeId === bot.id) renderChat();
    try {
      var sourceContent = '用户文件要求：\n' + request + '\n\nBot整理出的内容（可修订，不要照搬能力限制声明）：\n' + assistant.content;
      var response = await fetch('/api/files/generate', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, settings.apiKey ? { 'x-api-key': settings.apiKey } : {}), body: JSON.stringify({ format: format, name: (bot.name || 'StellaSmartBot') + '-' + format, content: sourceContent, use_coding: useCoding }) });
      var data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '文件生成失败');
      assistant.content += '\n\n[下载 ' + data.filename + '](' + data.url + ')' + (data.modelUsed && data.modelUsed !== 'document-generator' ? '\n\n文件结构路由：' + data.modelUsed : '');
      notice.content = UI_ZH ? '文件已生成，可通过下载链接获取。' : 'File ready. Use the download link below.';
    } catch (error) { assistant.content += '\n\n（文件生成失败：' + error.message + '）'; notice.content = UI_ZH ? '文件生成失败，可重试。' : 'File generation failed. Please retry.'; }
    finally {
      notice.workProgress = false;
      finishBackgroundWork(bot);
      saveBots(); if (activeId === bot.id) renderChat();
    }
  }

  function imageUrlFromResponse(data) {
    var first = Array.isArray(data?.data) ? data.data[0] : Array.isArray(data?.output) ? data.output[0] : null;
    return first?.url || first?.image_url?.url || first?.image_url || data?.url || '';
  }
  var IMAGE_CREATION_STAGES_ZH = [
    '理解你的画面主题与情绪重点…',
    '梳理人物、动作与彼此关系…',
    '规划构图、镜头和视觉焦点…',
    '校准光线、色彩与整体氛围…',
    '细化场景元素与风格一致性…',
    '正在完成最终画面渲染…'
  ];
  function updateVisibleImageStage(id, text) {
    var target = document.querySelector('.image-wait-text[data-image-generation-id="' + id + '"]');
    if (target) target.textContent = text;
  }
  async function decideTaskRoute(request, attachmentInfo, signal, botId) {
    var response = await fetch('/api/task-route', {
      signal: signal,
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, settings.apiKey ? { 'x-api-key': settings.apiKey } : {}),
      body: JSON.stringify({ text: String(request || '').trim(), attachments: attachmentInfo || {}, active_bot_id: botId || undefined, model: settings.model || undefined, base_url: settings.baseUrl || undefined })
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok || !data.route) throw new Error(data.error?.message || '任务路由模型未返回执行计划。');
    return data.route;
  }
  async function generateImageFromRoute(route, request, bot) {
    if (!route || !route.image || route.image.generate !== true) return;
    beginBackgroundWork(bot);
    var generationId = 'image-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    var stageIndex = 0;
    var stageText = function () { return UI_ZH ? '图像模型深度创作中：' + IMAGE_CREATION_STAGES_ZH[stageIndex] : 'Image model is preparing the composition…'; };
    var notice = { role: 'caption', content: stageText(), imageGenerating: true, imageGenerationId: generationId, time: Date.now() };
    bot.messages.push(notice); saveBots(); if (activeId === bot.id) renderChat();
    var stageTimer = setInterval(function () {
      stageIndex = (stageIndex + 1) % IMAGE_CREATION_STAGES_ZH.length;
      notice.content = stageText();
      updateVisibleImageStage(generationId, notice.content);
    }, 1800);
    try {
      var response = await fetch('/api/image', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, settings.apiKey ? { 'x-api-key': settings.apiKey } : {}),
        body: JSON.stringify({
          prompt: String(route.image.prompt || request).trim(), size: '2K',
          background: route.image.transparentBackground === true ? 'transparent' : undefined,
          watermark: true
        })
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(data.error?.message || '图片模型没有返回结果。');
      var url = imageUrlFromResponse(data);
      if (!/^https?:\/\//i.test(url)) throw new Error('图片模型没有返回可展示的图片链接。');
      var label = UI_ZH ? '图像模型创作' : 'Image model creation';
      notice.imageGenerating = false;
      notice.content = UI_ZH ? '图片已生成，正在展示。' : 'Image created. Showing it below.';
      updateVisibleImageStage(generationId, notice.content);
      bot.messages.push({ role: 'assistant', content: '已完成「' + label + '」。', imageUrl: url, time: Date.now(), by: bot.name, color: bot.color, imageGeneration: true });
    } catch (error) {
      notice.imageGenerating = false;
      notice.content = (UI_ZH ? '图片生成未完成：' : 'Image generation did not complete: ') + error.message;
      updateVisibleImageStage(generationId, notice.content);
    } finally {
      clearInterval(stageTimer);
      finishBackgroundWork(bot);
    }
    saveBots(); if (activeId === bot.id && !streaming) { renderChat(); animLast(); }
  }

  async function sendChat(bot, text, scheduled) {
    var content = text;
    var textFiles = attachments.filter(function (a) { return a.kind === 'text'; });
    var images = attachments.filter(function (a) { return a.kind === 'image'; });
    if (textFiles.length) {
      var names = textFiles.map(function (a) { return '📄 ' + a.name; });
      content = (content ? content + '\n\n' : '') + '[已附加文件，将由 Bot 分批读取全文]\n' + names.join('\n');
    }
    if (images.length) {
      var parts = [];
      if (content) parts.push({ type: 'text', text: content });
      images.forEach(function (a) { parts.push({ type: 'image_url', image_url: { url: a.url } }); });
      content = parts;
    }

    bot.messages.push({ role: 'user', content: content, time: Date.now() });
    input.value = '';
    autoresize();
    attachments = [];
    attachmentDestination = null;
    renderAttachments();
    saveBots();
    renderChat();
    renderSidebar();
    animLast();

    if (scheduled && scheduled.matched) {
      if (scheduled.error) {
        bot.messages.push({ role: 'assistant', content: scheduled.error, time: Date.now() });
      } else {
        var routine = {
          id: uid(), name: scheduled.name, task: scheduled.task, freq: 'Once', botId: bot.id,
          time: scheduled.time, timezone: scheduled.timezone, weekday: new Date(scheduled.runAt).getDay(),
          anchorDate: scheduled.date, enabled: true, nextRunAt: scheduled.runAt
        };
        routines.push(routine);
        persist('gb:routines', routines);
        var acknowledgement = '已接受任务「' + routine.name + '」，已加入左侧单次定时任务。计划在 ' + routine.anchorDate + ' ' + routine.time + '（' + routine.timezone + '）开始执行；我不会现在抓取新闻。请保持本地服务运行，到点后我会执行并在这里播报。';
        bot.messages.push({ role: 'assistant', content: acknowledgement, time: Date.now() });
      }
      saveBots();
      renderChat();
      renderSidebar();
      updateSendState();
      animLast();
      return;
    }

    beginWorkExperience(bot, text);
    var turnSignal = controller.signal;
    var route;
    try {
      route = await decideTaskRoute(text, { images: images.length > 0, documents: textFiles.length > 0 }, turnSignal, bot.id);
      // The router model, not keyword rules, decides whether Seedream should
      // start. It runs concurrently with the ensuing primary chat response.
      generateImageFromRoute(route, text, bot);
    } catch (error) {
      if (turnSignal.aborted) { failWorkExperience(); return; }
      bot.messages.push({ role: 'caption', content: (UI_ZH ? '任务路由暂不可用，本轮将仅使用主聊天模型：' : 'Task routing is unavailable; this turn will use the primary chat model only: ') + error.message, time: Date.now() });
      saveBots(); if (activeId === bot.id) renderChat();
    }
    var contextBundle = null;
    updateThinkingStage('context');
    try {
      var contextResponse = await fetch('/api/context/assemble', {
        signal: turnSignal,
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, settings.apiKey ? { 'x-api-key': settings.apiKey } : {}),
        body: JSON.stringify({ botId: bot.id, query: text, messages: historyForApi(bot), supplementTokens: contextSupplementTokens(bot, textFiles), model: settings.model || undefined, base_url: settings.baseUrl || undefined })
      });
      var contextData = await contextResponse.json().catch(function () { return {}; });
      if (!contextResponse.ok) throw new Error(contextData.error?.message || '上下文整理失败');
      contextBundle = contextData;
      if (contextData.summaryUpdated) {
        var summaryNotice = UI_ZH ? '已保存较早对话的可追溯摘要，并保留最近原文。' : 'Earlier conversation summary saved; recent turns remain verbatim.';
        bot.messages.push({ role: 'caption', content: summaryNotice, time: Date.now(), contextNotice: true });
        saveBots(); if (activeId === bot.id) renderChat();
      }
    } catch (error) {
      failWorkExperience();
      if (turnSignal.aborted) return;
      bot.messages.push({ role: 'caption', content: (UI_ZH ? '长对话上下文整理失败，本轮未自动丢弃或压缩原始记录：' : 'Conversation context assembly failed; no stored history was discarded or compressed: ') + error.message, time: Date.now() });
      saveBots(); if (activeId === bot.id) renderChat();
      toast(UI_ZH ? '上下文整理失败，本轮暂未发送。' : 'Context assembly failed; this turn was not sent.');
      return;
    }
    streamReply(bot, null, null, textFiles.map(function (a) { return { name: a.name, text: a.text }; }), text, route, contextBundle);
  }

  var voiceRepliesEnabled = load('gb:voiceReplies', false);
  var voiceButton = $('#btn-voice');
  var speechButton = $('#btn-speech');
  var voiceStatus = $('#voice-status');
  function updateSpeechButton() {
    speechButton.classList.toggle('ready', voiceRepliesEnabled);
    speechButton.title = tr(voiceRepliesEnabled ? 'Voice replies on' : 'Voice replies off');
    speechButton.setAttribute('aria-label', speechButton.title);
  }
  function stopVoiceTracks() {
    if (voiceStream) voiceStream.getTracks().forEach(function (track) { track.stop(); });
    voiceStream = null;
  }
  function currentVoiceTranscript() {
    var finalText = Array.from(voiceFinalTranscripts.values()).join('');
    var partialText = Array.from(voicePartialTranscripts.values()).join('');
    return (finalText + partialText).trim();
  }
  function showVoiceTranscript() {
    var text = currentVoiceTranscript();
    input.value = [voiceInputPrefix, text].filter(Boolean).join(voiceInputPrefix && text ? ' ' : '');
    autoresize(); updateSendState();
    voiceStatus.textContent = text ? (UI_ZH ? '火山实时识别：' : 'Volcengine live transcript: ') + text : (UI_ZH ? '正在等待火山语音识别…' : 'Waiting for Volcengine speech recognition…');
  }
  function downsamplePcm(samples, inputRate) {
    var outputLength = Math.ceil(samples.length * 16000 / inputRate);
    var pcm = new Int16Array(outputLength);
    var ratio = inputRate / 16000;
    for (var outputIndex = 0; outputIndex < outputLength; outputIndex++) {
      var start = Math.floor(outputIndex * ratio);
      var end = Math.min(samples.length, Math.floor((outputIndex + 1) * ratio));
      var sum = 0;
      for (var inputIndex = start; inputIndex < Math.max(start + 1, end); inputIndex++) sum += samples[inputIndex] || 0;
      pcm[outputIndex] = Math.max(-1, Math.min(1, sum / Math.max(1, end - start))) * 0x7fff;
    }
    return pcm.buffer;
  }
  function startVoiceCapture() {
    if (!voiceStream || voiceAudioContext || !realtimeVoiceSocket || realtimeVoiceSocket.readyState !== WebSocket.OPEN) return;
    voiceAudioContext = new (window.AudioContext || window.webkitAudioContext)();
    var source = voiceAudioContext.createMediaStreamSource(voiceStream);
    voiceAudioProcessor = voiceAudioContext.createScriptProcessor(2048, 1, 1);
    voiceAudioProcessor.onaudioprocess = function (event) {
      if (!realtimeVoiceSocket || realtimeVoiceSocket.readyState !== WebSocket.OPEN || !voiceSessionReady) return;
      realtimeVoiceSocket.send(downsamplePcm(event.inputBuffer.getChannelData(0), voiceAudioContext.sampleRate));
    };
    source.connect(voiceAudioProcessor);
    voiceAudioProcessor.connect(voiceAudioContext.destination);
    voiceStatus.textContent = UI_ZH ? '正在使用火山实时语音识别… 再次点击结束。' : 'Volcengine realtime transcription is listening… click again to finish.';
  }
  function stopVoiceCapture() {
    if (voiceAudioProcessor) {
      voiceAudioProcessor.disconnect();
      voiceAudioProcessor.onaudioprocess = null;
      voiceAudioProcessor = null;
    }
    if (voiceAudioContext) voiceAudioContext.close().catch(function () {});
    voiceAudioContext = null;
  }
  function closeRealtimeVoice() {
    stopVoiceCapture();
    if (realtimeVoiceSocket) {
      realtimeVoiceSocket.onmessage = null;
      realtimeVoiceSocket.onerror = null;
      if (realtimeVoiceSocket.readyState === WebSocket.OPEN || realtimeVoiceSocket.readyState === WebSocket.CONNECTING) realtimeVoiceSocket.close();
      realtimeVoiceSocket = null;
    }
  }
  async function startVoiceRecording() {
    if (streaming || voiceBusy || pendingUploads || attachments.length) {
      toast(UI_ZH ? '请先完成当前任务或处理附件，再开始语音输入。' : 'Finish the current task or attachments before recording.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.WebSocket || !(window.AudioContext || window.webkitAudioContext)) {
      toast(UI_ZH ? '此浏览器不支持语音录制。' : 'This browser does not support audio recording.');
      return;
    }
    voiceBusy = true;
    try {
      var statusResponse = await fetch('/api/voice/status');
      var statusData = await statusResponse.json();
      if (!statusData.configured) throw new Error(UI_ZH ? '服务端尚未配置语音 API Key。' : 'The server has no voice API key configured.');
      voiceStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      voiceInputPrefix = input.value.trim();
      voiceFinalTranscripts.clear();
      voicePartialTranscripts.clear();
      voiceEnding = false;
      voiceSessionReady = false;
      realtimeVoiceSocket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/voice/realtime');
      realtimeVoiceSocket.onmessage = function (message) {
        var payload;
        try { payload = JSON.parse(message.data); } catch (_) { return; }
        if (payload.type === 'error') { toast((UI_ZH ? '语音识别失败：' : 'Speech recognition failed: ') + payload.message); return; }
        var event = payload.event;
        if (!event) return;
        if (event.type === 'session.created') {
          voiceSessionReady = true;
          startVoiceCapture();
        } else if (/partial|\.delta$/i.test(event.type || '')) {
          voicePartialTranscripts.set(event.item_id || 'active', event.delta || event.partial_transcript || event.transcript || event.text || '');
          showVoiceTranscript();
        } else if (/completed$/i.test(event.type || '')) {
          var itemId = event.item_id || 'active';
          voiceFinalTranscripts.set(itemId, event.transcript || event.text || '');
          voicePartialTranscripts.delete(itemId);
          showVoiceTranscript();
        } else if (event.type === 'session.failed') {
          toast((UI_ZH ? '语音识别失败：' : 'Speech recognition failed: ') + (event.error?.message || '未知错误'));
        } else if (event.type === 'session.closed' && voiceEnding) {
          voiceStatus.textContent = currentVoiceTranscript() ? (UI_ZH ? '识别完成，请检查文字后手动发送。' : 'Transcription ready. Review it and send when ready.') : (UI_ZH ? '没有识别到语音内容。' : 'No speech was recognized.');
        }
      };
      realtimeVoiceSocket.onerror = function () { toast(UI_ZH ? '实时语音连接失败，请重试。' : 'Realtime speech connection failed. Please try again.'); };
      voiceRecorder = { state: 'recording' };
      voiceStartTime = Date.now();
      voiceBusy = true;
      clearTimeout(voiceStopTimer);
      voiceStopTimer = setTimeout(finishVoiceRecording, 60000);
      voiceButton.classList.add('recording');
      voiceStatus.textContent = UI_ZH ? '正在连接火山实时语音识别…' : 'Connecting to Volcengine realtime transcription…';
    } catch (error) {
      closeRealtimeVoice(); stopVoiceTracks(); voiceBusy = false;
      toast(error.message || (UI_ZH ? '无法访问麦克风。' : 'Could not access the microphone.'));
    }
  }
  function finishVoiceRecording() {
    if (!voiceRecorder || voiceRecorder.state === 'inactive') return;
    voiceButton.classList.remove('recording');
    clearTimeout(voiceStopTimer);
    if (Date.now() - voiceStartTime < 300) {
      discardVoiceResult = true;
      voiceRecorder.state = 'inactive'; closeRealtimeVoice(); stopVoiceTracks(); voiceBusy = false; voiceStatus.textContent = '';
      toast(UI_ZH ? '录音太短，请说话后再结束。' : 'Recording was too short. Speak for a moment and try again.');
      return;
    }
    voiceStatus.textContent = UI_ZH ? '正在完成火山语音识别…' : 'Finishing Volcengine transcription…';
    voiceRecorder.state = 'inactive';
    voiceEnding = true;
    stopVoiceCapture();
    if (realtimeVoiceSocket && realtimeVoiceSocket.readyState === WebSocket.OPEN) realtimeVoiceSocket.send(JSON.stringify({ type: 'close' }));
    stopVoiceTracks();
    voiceBusy = false;
  }
  voiceButton.addEventListener('click', function () {
    if (voiceRecorder && voiceRecorder.state !== 'inactive') finishVoiceRecording();
    else startVoiceRecording();
  });
  speechButton.addEventListener('click', function () {
    voiceRepliesEnabled = !voiceRepliesEnabled;
    persist('gb:voiceReplies', voiceRepliesEnabled);
    updateSpeechButton();
    if (!voiceRepliesEnabled && botSpeechSynthesis) botSpeechSynthesis.cancel();
    toast(UI_ZH ? (voiceRepliesEnabled ? '已开启 Bot 语音回答' : '已关闭 Bot 语音回答') : (voiceRepliesEnabled ? 'Bot voice replies enabled' : 'Bot voice replies disabled'));
  });
  updateSpeechButton();

  function speakBotReply(message, bot) {
    if (!voiceRepliesEnabled || !botSpeechSynthesis || !message || !window.SpeechSynthesisUtterance) return false;
    var parsed = new DOMParser().parseFromString(MD.render(message), 'text/html');
    var spoken = parsed.body.textContent.replace(/\s+/g, ' ').trim();
    if (!spoken) return false;
    botSpeechSynthesis.cancel();
    var utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = /[\u3400-\u9fff]/.test(spoken) ? 'zh-CN' : 'en-US';
    var voices = botSpeechSynthesis.getVoices();
    var femaleVoiceNames = /mei[- ]?jia|ting[- ]?ting|xiaoxiao|huihui|yaoyao|sin-?ji|female|susan/i;
    var female = voices.find(function (voice) { return /^zh/i.test(voice.lang) && /mei[- ]?jia/i.test(voice.name); }) ||
      voices.find(function (voice) { return /^zh/i.test(voice.lang) && femaleVoiceNames.test(voice.name); }) ||
      voices.find(function (voice) { return /^zh/i.test(voice.lang); });
    if (female) utterance.voice = female;
    utterance.rate = 1.08;
    utterance.pitch = 0.98;
    botSpeechSynthesis.speak(utterance);
  }

  function animLast() {
    var els = $('#thread').querySelectorAll('.msg-user-wrap, .msg.bot-msg, .sys-caption');
    var el = els[els.length - 1];
    if (el) el.classList.add('anim-in');
  }
  function appendTyping(bot) {
    var thread = $('#thread');
    var wrap = document.createElement('div');
    wrap.className = 'msg bot-msg anim-in';
    wrap.id = 'typing-row';
    wrap.innerHTML = blobHtml(bot.color, '', bot.avatarShape) +
      '<div class="bot-card"><div class="typing"><span></span><span></span><span></span></div></div>';
    thread.appendChild(wrap);
    scrollToEnd(true);
  }
  function removeTyping() {
    var t = $('#typing-row');
    if (t) t.remove();
  }

  function streamReply(bot, speaker, taskText, documents, requestText, taskRoute, contextBundle) {
    var spk = speaker || bot;
    var lastUserMessage = [...bot.messages].reverse().find(function (message) { return message.role === 'user'; });
    var task = taskText || (lastUserMessage && userText(lastUserMessage.content)) || 'new task';
    requestText = requestText || task;
    $('#app').classList.remove('no-screen');   // the computer view is the show
    $('#sp-caption').textContent = spk.name + "'s screen";
    if (!thinkingSession) beginWorkExperience(bot, task);
    updateThinkingStage('generating');
    runFetch(bot, spk, documents, requestText, taskRoute, contextBundle);
  }

  function runFetch(bot, spk, documents, requestText, taskRoute, contextBundle) {
    var payload = buildPayload(spk, bot, taskRoute, contextBundle);
    if (documents && documents.length) payload.documents = documents;
    var assistant = { role: 'assistant', content: '', time: Date.now() };
    if (spk !== bot) { assistant.by = spk.name; assistant.color = spk.color; }
    bot.messages.push(assistant);

    removeTyping();
    var thread = $('#thread');
    var wrap = document.createElement('div');
    wrap.className = 'msg bot-msg anim-in';
    wrap.innerHTML = blobHtml(spk.color, '', spk.avatarShape) +
      '<div class="bot-card"><div class="ai-content"><div class="typing"><span></span><span></span><span></span></div></div></div>';
    thread.appendChild(wrap);
    scrollToEnd(true);

    var contentEl = wrap.querySelector('.ai-content');
    var started = false;
    var rafPending = false;
    streaming = true;
    controller = new AbortController();
    updateSendState();

    function paint() {
      rafPending = false;
      contentEl.innerHTML = MD.render(assistant.content);
      contentEl.classList.add('stream-cursor');
      scrollToEnd();
    }
    function schedulePaint() {
      if (!rafPending) { rafPending = true; requestAnimationFrame(paint); }
    }
    function finalize(aborted) {
      finishWorkExperience();
      streaming = false;
      if (floorMeeting && floorMeeting.host === bot.id && (aborted || assistant.error)) floorMeeting = null;
      controller = null;
      currentChatJobId = null;
      if (aborted) meetingInProgress = false;
      if (aborted && !assistant.content) {
        var emptyAssistantIndex = bot.messages.indexOf(assistant);
        if (emptyAssistantIndex >= 0) bot.messages.splice(emptyAssistantIndex, 1);
      }
      meetingWorkingBotIds.forEach(function (id) { workingBotIds.delete(id); });
      meetingWorkingBotIds.clear();
      collaborationWorkingBotIds.forEach(function (id) {
        if (!backgroundWorkCounts.has(id) && id !== workingThreadBotId) workingBotIds.delete(id);
      });
      collaborationWorkingBotIds.clear();
      contentEl.classList.remove('stream-cursor');
      saveBots();
      renderChat();
      renderSidebar();
      updateSendState();
      if (!aborted && !assistant.error) {
        generateFileArtifactIfRequested(requestText, assistant, bot);
        speakBotReply(assistant.content, spk);
        stopWorkSim(true, function () {   // after the screen catches up:
          if (spk !== bot) {              // hand the thread back to its owner
            var zh = threadLang(bot) === 'zh';
            bot.messages.push({ role: 'caption', content: (zh ? '已交回 ' : 'Handed to ') + bot.name + (zh ? '。' : '.'), time: Date.now() });
            saveBots();
            renderSidebar();
            if (activeId === bot.id) { renderChat(); animLast(); }
          }
        });
      } else {
        setWorking(false);
        stopWorkSim(false);
        if (aborted && queuedMeetingInterjection) {
          var interjection = queuedMeetingInterjection;
          queuedMeetingInterjection = null;
          sendChat(bot, interjection, null);
        }
      }
    }

    async function run() {
      var resp = await fetch('/api/chat', {
        method: 'POST',
        headers: Object.assign(
          { 'Content-Type': 'application/json' },
          settings.apiKey ? { 'x-api-key': settings.apiKey } : {}
        ),
        body: JSON.stringify(Object.assign({ base_url: settings.baseUrl || undefined }, payload)),
        signal: controller.signal
      });
      currentChatJobId = resp.headers.get('X-Chat-Job-Id');
      assistant.workflowId = resp.headers.get('X-Task-Workflow-Id') || null;
      if (!resp.ok) {
        var errText = await resp.text();
        var errMsg = extractError(errText);
        if (resp.status === 400 && payload.reasoning_effort) {
          payload = { model: payload.model, messages: payload.messages, stream: true };
          resp = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({ base_url: settings.baseUrl || undefined }, payload)),
            signal: controller.signal
          });
          currentChatJobId = resp.headers.get('X-Chat-Job-Id');
          assistant.workflowId = resp.headers.get('X-Task-Workflow-Id') || null;
          if (!resp.ok) { errText = await resp.text(); errMsg = extractError(errText); }
        }
        if (!resp.ok) {
          assistant.error = errMsg || ('Request failed (HTTP ' + resp.status + ')');
          finalize(false);
          return;
        }
      }

      var reader = resp.body.getReader();
      var dec = new TextDecoder();
      var buf = '';
      for (;;) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buf += dec.decode(chunk.value, { stream: true });
        var nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          var line = buf.slice(0, nl).replace(/\r$/, '');
          buf = buf.slice(nl + 1);
          if (!line || line.charAt(0) === ':') continue;
          if (line.indexOf('data:') !== 0) continue;
          var data = line.slice(5).trim();
          if (data === '[DONE]') { buf = ''; break; }
          var ev;
          try { ev = JSON.parse(data); } catch (e) { continue; }
          if (ev.scheduledRoutine) {
            var scheduledRoutine = ev.scheduledRoutine;
            var knownScheduled = routines.find(function (item) { return item.id === scheduledRoutine.id; });
            if (!knownScheduled) {
              routines.push(scheduledRoutine);
              persist('gb:routines', routines);
              renderSidebar();
            }
          }
          if (ev.taskWorkflow && ev.taskWorkflow.id) { assistant.workflowId = ev.taskWorkflow.id; saveBots(); }
          if (ev.workspaceCommand) {
            var commandEvent = ev.workspaceCommand;
            if (commandEvent.status === 'approval_required') {
              showCommandApproval(commandEvent);
              var approvalNotice = document.createElement('div');
              approvalNotice.className = 'sys-caption';
              approvalNotice.textContent = UI_ZH ? '等待你授权本地命令：' + (commandEvent.display || commandEvent.command) : 'Waiting for your authorization: ' + (commandEvent.display || commandEvent.command);
              wrap.before(approvalNotice);
            } else if (commandEvent.status === 'completed') {
              var completedNotice = document.createElement('div');
              completedNotice.className = 'sys-caption';
              completedNotice.textContent = (UI_ZH ? '本地命令已结束（退出代码 ' : 'Local command finished (exit code ') + commandEvent.exitCode + '）：' + commandEvent.command;
              wrap.before(completedNotice);
            }
          }
          if (ev.error) throw new Error(ev.error.message || 'Model request failed');
          if (ev.memory) {
            var memoryNotice = document.createElement('div');
            memoryNotice.className = 'sys-caption';
            memoryNotice.textContent = ev.memory.status === 'saved' ? 'Saved to long-term memory' : 'Removed from long-term memory';
            wrap.before(memoryNotice);
            if (!$('#memory-modal').classList.contains('hidden')) renderMemoryManager();
          }
          if (ev.botMemory) {
            var botMemoryNotice = document.createElement('div');
            botMemoryNotice.className = 'sys-caption';
            botMemoryNotice.textContent = ev.botMemory.status === 'saved'
              ? tr('Added to my individual memory')
              : ev.botMemory.status === 'skipped'
                ? (UI_ZH ? '已跳过敏感信息，不会写入 Bot 记忆。' : 'Sensitive information was skipped and not saved to Bot memory.')
                : tr('Updated my individual memory');
            wrap.before(botMemoryNotice);
            if (!$('#memory-modal').classList.contains('hidden') && !$('#bot-memory-panel').classList.contains('hidden')) renderBotMemoryManager();
          }
          if (ev.presence && ev.presence.status === 'updated' && ev.presence.presence) {
            var presence = ev.presence.presence;
            var presenceBot = bots.find(function (item) { return item.id === presence.botId; });
            if (presenceBot) { presenceBot.presence = presence; renderSidebar(); }
          }
          if (ev.workspaceProfile && ev.workspaceProfile.status === 'updated' && ev.workspaceProfile.profile) {
            var profile = ev.workspaceProfile.profile;
            var profileBot = bots.find(function (item) { return item.id === profile.botId; });
            if (profileBot) {
              profileBot.role = profile.role;
              profileBot.officeName = profile.officeName;
              profileBot.officeDescription = profile.officeDescription;
              profileBot.personalityTraits = profile.personalityTraits || [];
              profileBot.interactionNotes = profile.interactionNotes || '';
              profileBot.growthSummary = profile.growthSummary || '';
              profileBot.version = profile.version;
              renderSidebar(); renderChat();
            }
          }
          if (ev.meeting) {
            var meeting = ev.meeting;
            if (meeting.status === 'started') {
              floorMeeting = { host:bot.id, seats:[bot.id].concat((meeting.participants || []).map(function (p) { return p.id; })),
                topic:meeting.topic, turns:[], status:'started' };
            }
            if (floorMeeting) {
              floorMeeting.status = meeting.status;
              if (meeting.status === 'contribution') floorMeeting.turns.push({ id:meeting.botId, text:meeting.reply });
              if (meeting.status === 'finished') floorMeeting.ended = Date.now();
            }
            if (meeting.status === 'started') meetingInProgress = true;
            var zhMeeting = threadLang(bot) === 'zh';
            var meetingRecord;
            if (meeting.status === 'started') (meeting.participants || []).forEach(function (person) {
              workingBotIds.add(person.id); meetingWorkingBotIds.add(person.id);
            });
            if (meeting.status === 'speaking') {
              updateThinkingStage('generating', meeting.name + (UI_ZH ? ' 正在整理本轮观点…' : ' is preparing this turn…'));
              workingBotIds.add(meeting.botId); meetingWorkingBotIds.add(meeting.botId);
            }
            if (meeting.status === 'contribution') {
              workingBotIds.delete(meeting.botId); meetingWorkingBotIds.delete(meeting.botId);
              var participant = bots.find(function (b) { return b.id === meeting.botId; });
              meetingRecord = { role: 'assistant', by: meeting.name, color: participant && participant.color, content: meeting.reply, time: Date.now() };
              bot.messages.splice(bot.messages.indexOf(assistant), 0, meetingRecord);
              if (participant) {
                if (meeting.round === 1) participant.messages.push({ role: 'user', content: (zhMeeting ? '团队会议主题：' : 'Team meeting topic: ') + meeting.topic, time: Date.now() });
                participant.messages.push({ role: 'assistant', content: meetingRecord.content, time: Date.now() });
              }
              var speakerNotice = document.createElement('div');
              speakerNotice.className = 'sys-caption meeting-caption';
              speakerNotice.textContent = meeting.name + (zhMeeting ? ' 正在发言' : ' is speaking');
              wrap.before(speakerNotice);
            } else {
              var statusText = meeting.status === 'awaiting_user'
                ? (zhMeeting ? '本轮发言结束，等待你的意见后再继续。' : 'This round is complete. Waiting for your input before continuing.')
                : meeting.status === 'started'
                ? (zhMeeting ? '📣 团队会议开始：' : '📣 Team meeting: ') + meeting.topic
                : meeting.status === 'speaking'
                  ? (zhMeeting ? '第' + meeting.round + '轮 · ' + meeting.name + ' 正在整理观点…' : 'Round ' + meeting.round + ' · ' + meeting.name + ' is thinking…')
                  : (zhMeeting ? '讨论完成，主持人正在整理结论…' : 'Discussion complete · host is preparing the conclusion…');
              meetingRecord = { role: 'caption', content: statusText, time: Date.now() };
              if (meeting.status === 'started') { meetingRecord.meetingStart = true; meetingRecord.topic = meeting.topic; }
              if (meeting.status === 'finished') { meetingRecord.meetingClosed = true; meetingRecord.topic = meeting.topic; }
              if (meeting.status === 'finished' || meeting.status === 'awaiting_user') meetingInProgress = false;
              bot.messages.splice(bot.messages.indexOf(assistant), 0, meetingRecord);
              var statusNotice = document.createElement('div');
              statusNotice.className = 'sys-caption meeting-caption';
              statusNotice.textContent = statusText;
              wrap.before(statusNotice);
            }
            if (meeting.status === 'finished' || meeting.status === 'awaiting_user') {
              meetingWorkingBotIds.forEach(function (id) { workingBotIds.delete(id); });
              meetingWorkingBotIds.clear();
            }
            saveBots();
            renderSidebar();
            scrollToEnd();
          }
          if (ev.collaboration) {
            var c = ev.collaboration;
            var record;
            if (c.botId && c.status === 'started') { workingBotIds.add(c.botId); collaborationWorkingBotIds.add(c.botId); }
            if (c.status === 'started') updateThinkingStage('generating', c.name + (UI_ZH ? ' 正在执行协作任务…' : ' is working on the delegated task…'));
            if (c.status === 'completed' || c.status === 'failed') updateThinkingStage('generating');
            if (c.botId && (c.status === 'completed' || c.status === 'failed')) {
              collaborationWorkingBotIds.delete(c.botId);
              if (!backgroundWorkCounts.has(c.botId) && c.botId !== workingThreadBotId) workingBotIds.delete(c.botId);
            }
            if (c.status === 'completed') {
              var teammate = bots.filter(function (b) { return b.id === c.botId; })[0];
              record = { role: 'assistant', by: c.name, color: teammate && teammate.color, content: c.reply, time: Date.now() };
              if (teammate && teammate !== bot) {
                teammate.messages.push({ role: 'user', content: '[' + spk.name + ' 委派] ' + c.task, time: Date.now() });
                teammate.messages.push({ role: 'assistant', content: c.reply, time: Date.now() });
              }
            } else {
              record = { role: 'caption', content: c.status === 'started' ? '正在联系 ' + c.name + '…' : '协作失败：' + c.message, time: Date.now() };
            }
            bot.messages.splice(bot.messages.indexOf(assistant), 0, record);
            var notice = document.createElement('div');
            notice.className = 'sys-caption';
            notice.textContent = c.status === 'completed' ? c.name + '：' + c.reply : record.content;
            wrap.before(notice);
            saveBots();
            renderSidebar();
            scrollToEnd();
          }
          var delta = ev.choices && ev.choices[0] && ev.choices[0].delta || {};
          if (delta.content) {
            if (!started) updateThinkingStage('generating', UI_ZH ? '正在输出答复…' : 'Streaming the response…');
            if (!started) { started = true; contentEl.innerHTML = ''; }
            assistant.content += delta.content;
            schedulePaint();
          }
        }
      }
      finalize(false);
    }

    run().catch(function (err) {
      if (controller && controller.signal.aborted) finalize(true);
      else {
        var errorMessage = err && err.message || String(err || 'Unknown error');
        assistant.error = /^(?:fetch failed|load failed|failed to fetch)/i.test(errorMessage) ? 'Network error: ' + errorMessage : errorMessage;
        finalize(false);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Modals — onboarding / new Bot / routine / settings
  // -------------------------------------------------------------------------
  var editingBotId = null;
  var selectedAvatarColor = AVATAR_COLORS[9];
  var selectedAvatarShape = 'blob';
  var AVATAR_SHAPE_LABELS = {
    blob: 'Blob', circle: 'Circle', squircle: 'Squircle', square: 'Rounded square', diamond: 'Diamond',
    triangle: 'Triangle', capsule: 'Capsule', flower: 'Flower', clover: 'Clover', hexagon: 'Hexagon', star: 'Star', cross: 'Cross'
  };
  function renderAvatarEditor() {
    var preview = $('#nb-avatar-preview');
    preview.className = 'blob avatar-preview shape-' + selectedAvatarShape;
    preview.style.background = selectedAvatarColor;
    $('#nb-avatar-shapes').innerHTML = AVATAR_SHAPES.map(function (shape) {
      return '<button type="button" class="avatar-shape-choice' + (shape === selectedAvatarShape ? ' selected' : '') + '" data-avatar-shape="' + shape + '" aria-label="' + esc(AVATAR_SHAPE_LABELS[shape]) + '" aria-pressed="' + (shape === selectedAvatarShape) + '" title="' + esc(AVATAR_SHAPE_LABELS[shape]) + '">' +
        '<span class="blob avatar-shape-sample shape-' + shape + '" style="background:' + esc(selectedAvatarColor) + '"></span></button>';
    }).join('');
    var colors = AVATAR_COLORS.slice();
    if (!colors.includes(selectedAvatarColor)) colors.unshift(selectedAvatarColor);
    $('#nb-avatar-colors').innerHTML = colors.map(function (color, index) {
      return '<button type="button" class="avatar-color-choice' + (color === selectedAvatarColor ? ' selected' : '') + '" data-avatar-color="' + color + '" aria-label="' + (UI_ZH ? '颜色 ' : 'Color ') + (index + 1) + '" aria-pressed="' + (color === selectedAvatarColor) + '" title="' + color + '"><span style="background:' + color + '"></span></button>';
    }).join('');
  }
  $('#nb-avatar-shapes').addEventListener('click', function (event) {
    var choice = event.target.closest('[data-avatar-shape]');
    if (!choice) return;
    selectedAvatarShape = choice.getAttribute('data-avatar-shape');
    renderAvatarEditor();
  });
  $('#nb-avatar-colors').addEventListener('click', function (event) {
    var choice = event.target.closest('[data-avatar-color]');
    if (!choice) return;
    selectedAvatarColor = choice.getAttribute('data-avatar-color');
    renderAvatarEditor();
  });
  function openBotModal(prefill, editBot) {
    editingBotId = editBot ? editBot.id : null;
    $('#botmodal-title').textContent = editBot ? 'Edit Bot' : prefill ? 'Create Primary Bot' : 'New Bot';
    $('#nb-name').value = editBot ? editBot.name : prefill || '';
    $('#nb-role').value = editBot ? editBot.role || '' : '';
    $('#nb-office-name').value = editBot ? editBot.officeName || '' : '';
    $('#nb-office-description').value = editBot ? editBot.officeDescription || '' : '';
    $('#nb-personality-traits').value = editBot ? (editBot.personalityTraits || []).join(', ') : '';
    $('#nb-interaction-notes').value = editBot ? editBot.interactionNotes || '' : '';
    $('#nb-growth-summary').value = editBot ? editBot.growthSummary || '' : '';
    $('#nb-gender').value = editBot ? editBot.genderPresentation || 'female' : 'female';
    $('#nb-style').value = editBot ? editBot.conversationStyle || 'playful' : 'playful';
    selectedAvatarColor = editBot ? editBot.color || AVATAR_COLORS[9] : AVATAR_COLORS[bots.length % AVATAR_COLORS.length];
    selectedAvatarShape = editBot ? editBot.avatarShape || 'blob' : 'blob';
    renderAvatarEditor();
    $('#nb-save').textContent = editBot ? 'Save Changes' : 'Create Bot';
    if (editBot) $('#bot-manager').classList.add('hidden');
    $('#botmodal').classList.remove('hidden');
    setTimeout(function () { (prefill ? $('#nb-role') : $('#nb-name')).focus(); }, 50);
  }
  function closeBotModal() {
    editingBotId = null;
    $('#botmodal').classList.add('hidden');
  }
  $('#btn-newbot').addEventListener('click', function () { openBotModal(); });
  $('#botmodal-close').addEventListener('click', closeBotModal);
  $('#nb-cancel').addEventListener('click', closeBotModal);
  $('#nb-save').addEventListener('click', function () {
    var name = $('#nb-name').value.trim();
    if (!name) { toast('Give your Bot a name'); return; }
    var role = $('#nb-role').value.trim();
    if (editingBotId) {
      var bot = bots.find(function (b) { return b.id === editingBotId; });
      if (bot) { bot.name = name.slice(0, 40); bot.role = role || 'general sidekick for whatever comes up'; bot.genderPresentation = $('#nb-gender').value; bot.conversationStyle = $('#nb-style').value; bot.color = selectedAvatarColor; bot.avatarShape = selectedAvatarShape; bot.officeName = $('#nb-office-name').value.trim().slice(0, 80); bot.officeDescription = $('#nb-office-description').value.trim().slice(0, 500); bot.personalityTraits = $('#nb-personality-traits').value.split(/[,，、\n]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12); bot.interactionNotes = $('#nb-interaction-notes').value.trim().slice(0, 800); bot.growthSummary = $('#nb-growth-summary').value.trim().slice(0, 1200); }
      saveBots(); renderSidebar(); renderChat();
      $('#botmodal').classList.add('hidden');
      editingBotId = null;
      toast('Bot updated');
      return;
    }
    var bot = createBot(name.slice(0, 40), role || 'general sidekick for whatever comes up', COLORS[bots.length % COLORS.length], true);
    bot.color = selectedAvatarColor;
    bot.avatarShape = selectedAvatarShape;
    bot.genderPresentation = $('#nb-gender').value;
    bot.conversationStyle = $('#nb-style').value;
    bot.officeName = $('#nb-office-name').value.trim().slice(0, 80);
    bot.officeDescription = $('#nb-office-description').value.trim().slice(0, 500);
    bot.personalityTraits = $('#nb-personality-traits').value.split(/[,，、\n]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
    bot.interactionNotes = $('#nb-interaction-notes').value.trim().slice(0, 800);
    bot.growthSummary = $('#nb-growth-summary').value.trim().slice(0, 1200);
    saveBots();
    $('#botmodal').classList.add('hidden');
    editingBotId = null;
    persist('gb:onboarded', true);
    openBot(bot.id);
    toast('Bot created — it just said hi');
  });

  // onboarding (first run)
  if (!load('gb:onboarded', false)) {
    $('#onboard').classList.remove('hidden');
  }
  $('#ob-existing').addEventListener('click', function () {
    $('#onboard').classList.add('hidden');
    persist('gb:onboarded', true);
    if (bots.length) openBot(bots[0].id);
  });
  $('#ob-create').addEventListener('click', function () {
    $('#onboard').classList.add('hidden');
    persist('gb:onboarded', true);
    openBotModal('Primary Bot');
  });

  // routines
  var editingRoutineId = null;
  function localCalendarDate(timezone) {
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    var values = {};
    parts.forEach(function (part) { if (part.type !== 'literal') values[part.type] = part.value; });
    return values.year + '-' + values.month + '-' + values.day;
  }
  function calendarParts(timestamp, timezone) {
    var parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(timestamp));
    var values = {};
    parts.forEach(function (part) { if (part.type !== 'literal') values[part.type] = part.value; });
    return values;
  }
  function addCalendarDay(date) {
    var value = new Date(date + 'T12:00:00Z');
    value.setUTCDate(value.getUTCDate() + 1);
    return value.toISOString().slice(0, 10);
  }
  function updateRoutineFields() {
    var oneTime = $('#rt-freq').value === 'Once';
    $('#rt-date-field').classList.toggle('hidden', !oneTime);
    $('#rt-weekday-field').classList.toggle('hidden', oneTime || $('#rt-freq').value === 'Daily');
    $('#rt-enabled-label').textContent = tr(oneTime ? 'Enable this one-time task' : 'Enable this recurring task');
  }
  $('#rt-freq').addEventListener('change', function () {
    var nextFrequency = this.value;
    var previousFrequency = this.dataset.previousValue || nextFrequency;
    var routine = routines.find(function (item) { return item.id === editingRoutineId; });
    var timezone = $('#rt-timezone').value.trim() || 'Asia/Shanghai';
    if (nextFrequency === 'Once' && previousFrequency !== 'Once') {
      if (routine && routine.nextRunAt && routine.nextRunAt > Date.now()) {
        var nextParts = calendarParts(routine.nextRunAt, timezone);
        $('#rt-date').value = nextParts.year + '-' + nextParts.month + '-' + nextParts.day;
        $('#rt-time').value = nextParts.hour + ':' + nextParts.minute;
      } else {
        var today = localCalendarDate(timezone);
        var current = calendarParts(Date.now(), timezone);
        var selectedTime = $('#rt-time').value || '09:00';
        $('#rt-date').value = selectedTime > current.hour + ':' + current.minute ? today : addCalendarDay(today);
      }
    } else if (previousFrequency === 'Once' && nextFrequency !== 'Once') {
      var onceDate = $('#rt-date').value;
      if (onceDate && nextFrequency !== 'Daily') $('#rt-weekday').value = String(new Date(onceDate + 'T00:00:00Z').getUTCDay());
      // Changing a one-time task into a recurring rule explicitly re-arms it.
      $('#rt-enabled').checked = true;
    }
    this.dataset.previousValue = nextFrequency;
    updateRoutineFields();
  });
  function openRoutineModal(routine) {
    editingRoutineId = routine ? routine.id : null;
    var timezone = routine && routine.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
    $('#rt-title').textContent = tr(routine ? 'Edit Task' : 'Create Task');
    $('#rt-save').textContent = tr(routine ? 'Save Changes' : 'Create');
    $('#rt-name').value = routine ? routine.name : '';
    $('#rt-task').value = routine ? routine.task || '' : '';
    $('#rt-freq').value = routine ? routine.freq : 'Daily';
    $('#rt-freq').dataset.previousValue = $('#rt-freq').value;
    $('#rt-weekday').value = String(routine && Number.isInteger(routine.weekday) ? routine.weekday : new Date().getDay());
    $('#rt-time').value = routine && routine.time || '09:00';
    $('#rt-date').value = routine && routine.anchorDate || localCalendarDate(timezone);
    $('#rt-timezone').value = timezone;
    $('#rt-enabled').checked = !!routine && routine.enabled !== false;
    $('#rt-bot').innerHTML = bots.map(function (bot) { return '<option value="' + esc(bot.id) + '">' + esc(bot.name) + '</option>'; }).join('');
    $('#rt-bot').value = routine ? routine.botId : activeId;
    $('#rt-run-status').textContent = tr('You can change this task between one-time and recurring schedules later. Run history is kept.') + ' ' + tr('Runs only while this server is online. Background runs require XAI_API_KEY in the server .env file.');
    updateRoutineFields();
    $('#routinemodal').classList.remove('hidden');
    if (routine) {
      fetch('/api/routines/' + encodeURIComponent(routine.id) + '/runs').then(function (r) { return r.json(); }).then(function (data) {
        var last = (data.runs || [])[0];
        if (last) $('#rt-run-status').textContent = tr('Last run:') + ' ' + tr(last.status) + (last.error ? ' — ' + last.error : '') + '。' + tr('Runs only while this server is online.');
      }).catch(function () {});
    }
    setTimeout(function () { $('#rt-name').focus(); }, 50);
  }
  $('#btn-routine').addEventListener('click', function () {
    if (!activeBot()) { toast(tr('Open a Bot first')); return; }
    openRoutineModal(null);
  });
  function closeRoutineModal() { $('#routinemodal').classList.add('hidden'); editingRoutineId = null; }
  $('#routinemodal-close').addEventListener('click', closeRoutineModal);
  $('#rt-cancel').addEventListener('click', closeRoutineModal);
  $('#rt-save').addEventListener('click', function () {
    var name = $('#rt-name').value.trim();
    if (!name) { toast(tr('Name the routine')); return; }
    var task = $('#rt-task').value.trim();
    if (!task) { toast(tr('Describe the task this Bot should run')); return; }
    var freq = $('#rt-freq').value;
    var timezone = $('#rt-timezone').value.trim();
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date()); }
    catch (error) { toast(tr('Enter a valid IANA time zone, such as Asia/Shanghai')); return; }
    var botId = $('#rt-bot').value;
    var existing = routines.find(function (r) { return r.id === editingRoutineId; });
    var changedCycle = !existing || existing.freq !== freq || existing.weekday !== Number($('#rt-weekday').value);
    var runDate = $('#rt-date').value;
    if (freq === 'Once' && !/^\d{4}-\d{2}-\d{2}$/.test(runDate)) { toast(tr('Choose a run date')); return; }
    var routine = {
      id: editingRoutineId || uid(), name: name, task: task, freq: freq, botId: botId,
      time: $('#rt-time').value || '09:00', timezone: timezone, weekday: Number($('#rt-weekday').value),
      anchorDate: freq === 'Once' ? runDate : changedCycle
        ? existing && existing.freq === 'Once' ? runDate || existing.anchorDate : localCalendarDate(timezone)
        : existing.anchorDate,
      enabled: $('#rt-enabled').checked
    };
    if (existing) routines[routines.indexOf(existing)] = routine;
    else routines.push(routine);
    persist('gb:routines', routines);
    closeRoutineModal();
    renderSidebar();
    toast(tr(existing ? 'Routine updated' : routine.enabled ? 'Routine scheduled' : 'Routine saved paused'));
  });

  // settings
  function openSettings() {
    $('#set-key').value = settings.apiKey;
    $('#set-base').value = settings.baseUrl;
    $('#set-language').value = settings.language || 'zh-CN';
    $('#set-model').innerHTML = MODELS.map(function (m) {
      return '<option value="' + m.id + '"' + (m.id === settings.model ? ' selected' : '') + '>' + m.name + '</option>';
    }).join('');
    $('#set-temp') && ($('#set-temp').value = settings.temperature);
    $('#test-result').textContent = '';
    $('#modal').classList.remove('hidden');
    setTimeout(function () { $('#set-key').focus(); }, 50);
  }
  function closeSettings() { $('#modal').classList.add('hidden'); }
  $('#btn-settings').addEventListener('click', openSettings);
  $('#command-approval-approve').addEventListener('click', function () { respondToCommandApproval(true); });
  $('#command-approval-reject').addEventListener('click', function () { respondToCommandApproval(false); });
  $('#modal-close').addEventListener('click', closeSettings);
  $('#btn-cancel').addEventListener('click', closeSettings);
  $('#modal').addEventListener('click', function (e) { if (e.target === this) closeSettings(); });
  $('#set-key-eye').addEventListener('click', function () {
    var k = $('#set-key');
    k.type = k.type === 'password' ? 'text' : 'password';
  });
  $('#btn-save').addEventListener('click', function () {
    settings.apiKey = $('#set-key').value.trim();
    settings.baseUrl = $('#set-base').value.trim();
    settings.model = $('#set-model').value;
    settings.language = $('#set-language').value;
    if (window.StellaAnnualReport) window.StellaAnnualReport.configure(settings.apiKey ? { 'x-api-key': settings.apiKey } : {}, settings);
    if (window.GrokBotI18n) window.GrokBotI18n.setLocale(settings.language);
    persist('gb:settings', settings);
    closeSettings();
    toast(tr('Settings saved'));
  });
  $('#btn-test').addEventListener('click', function () {
    var out = $('#test-result');
    out.className = '';
    out.textContent = 'Testing…';
    var headers = { 'Content-Type': 'application/json' };
    var key = $('#set-key').value.trim();
    if (key) headers['x-api-key'] = key;
    fetch('/api/test', {
      method: 'POST', headers: headers,
      body: JSON.stringify({ base_url: $('#set-base').value.trim() || undefined })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.ok) { out.className = 'ok'; out.textContent = '✓ OK — ' + j.count + ' models visible'; }
        else { out.className = 'bad'; out.textContent = '✗ ' + (j.message || 'failed'); }
      })
      .catch(function (e) { out.className = 'bad'; out.textContent = '✗ ' + (e && e.message || e); });
  });

  var ontologySyncPoll = null;
  function stopOntologySyncPoll() { if (ontologySyncPoll) { clearInterval(ontologySyncPoll); ontologySyncPoll = null; } }
  function showOntologySync(run) {
    var box = $('#ontology-sync-progress');
    if (!box || !run) return;
    box.classList.remove('hidden');
    var latest = Array.isArray(run.events) && run.events.length ? run.events[run.events.length - 1] : null;
    box.innerHTML = '<strong>' + escapeHtml(run.detail || '正在同步知识') + '</strong><span>' + escapeHtml(run.phase || '') + ' · ' + Number(run.progress || 0) + '%</span>'
      + (latest ? '<small>' + escapeHtml(latest.title || latest.detail || '') + '</small>' : '');
    if (['completed', 'failed', 'cancelled'].includes(run.status)) stopOntologySyncPoll();
  }
  function pollOntologySync(id) {
    stopOntologySyncPoll();
    var poll = function () {
      fetch('/api/knowledge-space/sync/' + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (data) {
        if (data.run) showOntologySync(data.run);
      }).catch(function () { /* keep the sync running server-side; next poll can recover */ });
    };
    poll(); ontologySyncPoll = setInterval(poll, 1500);
  }
  $('#btn-ontology-sync').addEventListener('click', function () {
    var button = this;
    button.disabled = true;
    var headers = { 'Content-Type': 'application/json' };
    var key = $('#set-key').value.trim() || settings.apiKey;
    if (key) headers['x-api-key'] = key;
    fetch('/api/knowledge-space/sync', { method: 'POST', headers: headers, body: JSON.stringify({ base_url: $('#set-base').value.trim() || settings.baseUrl, model: $('#set-model').value || settings.model }) })
      .then(function (r) { return r.json().then(function (data) { if (!r.ok) throw new Error(data.error && data.error.message || '无法开始同步'); return data; }); })
      .then(function (data) { showOntologySync(data.run); pollOntologySync(data.run.id); })
      .catch(function (error) { $('#ontology-sync-progress').classList.remove('hidden'); $('#ontology-sync-progress').textContent = '无法开始同步：' + error.message; })
      .finally(function () { button.disabled = false; });
  });

  // misc sidebar actions
  $('#btn-connect').addEventListener('click', function () {
    toast('Connect apps is not part of this open-source clone');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      ['#modal', '#botmodal', '#routinemodal', '#bot-manager', '#team-manager', '#memory-modal', '#knowledge-modal', '#material-destination-modal'].forEach(function (s) { $(s).classList.add('hidden'); });
      editingBotId = null;
    }
  });

  // -------------------------------------------------------------------------
  // Theme & sidebar
  // -------------------------------------------------------------------------
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', settings.theme);
    var label = $('.theme-label');
    if (label) label.textContent = settings.theme === 'dark' ? 'Light mode' : 'Dark mode';
  }
  $('#btn-theme').addEventListener('click', function () {
    settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
    persist('gb:settings', settings);
    applyTheme();
  });
  function isMobile() { return window.innerWidth <= 860; }
  function closeMobileSidebar() { $('#app').classList.remove('sb-mobile-open'); }
  $('#sb-open').addEventListener('click', function () {
    if (isMobile()) $('#app').classList.add('sb-mobile-open');
    else $('#app').classList.remove('sb-collapsed');
  });
  $('#scrim').addEventListener('click', closeMobileSidebar);

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  applyTheme();
  resetScreenLog();
  renderSidebar();
  if (activeId && activeBot()) openBot(activeId); else renderChat();
  refreshTeams().catch(function () {});
  updateSendState();
  if (window.innerWidth <= 1100) $('#app').classList.add('no-screen');
  fetch('/api/health')
    .then(function (r) { return r.json(); })
    .then(function (j) { serverHasKey = !!j.hasKey; })
    .catch(function () {});
  // Teams live in server-side SQLite, so another client (for example the Mac
  // app or a browser tab) can change the active squad without losing Bot data.
  // Refresh on focus and periodically to reflect that shared selection.
  window.addEventListener('focus', function () { refreshTeams().then(function (result) { if (result.changed && activeBot() && !streaming) renderChat(); }).catch(function () {}); });
  setInterval(function () { refreshTeams().then(function (result) { if (result.changed && activeBot() && !streaming) renderChat(); }).catch(function () {}); }, 15000);
  var routineSyncBusy = false;
  function syncRoutineUpdates() {
    if (routineSyncBusy || streaming || stateDirty || stateSaving) return;
    routineSyncBusy = true;
    Promise.all([fetch('/api/routines').then(function (r) { return r.json(); }), fetch('/api/routine-updates?since=0').then(function (r) { return r.json(); })])
      .then(function (results) {
        var changed = false;
        var routinesChanged = false;
        (results[0].routines || []).forEach(function (remote) {
          var local = routines.find(function (item) { return item.id === remote.id; });
          if (!local) {
            if (bots.some(function (bot) { return bot.id === remote.botId; })) {
              routines.push(remote);
              changed = true;
              routinesChanged = true;
            }
            return;
          }
          ['nextRunAt', 'lastRunAt', 'lastStatus', 'lastError', 'enabled'].forEach(function (key) {
            if (local[key] !== remote[key]) { local[key] = remote[key]; changed = true; }
          });
        });
        (results[1].updates || []).forEach(function (run) {
          var bot = bots.find(function (item) { return item.id === run.botId; });
          if (!bot || bot.messages.some(function (message) { return message.routineRunId === run.id; })) return;
          bot.messages.push({ role: 'user', content: run.task, time: run.finishedAt - 1, routineRunId: run.id });
          bot.messages.push({ role: 'assistant', content: run.result, time: run.finishedAt, routineRunId: run.id });
          changed = true;
        });
        if (changed) {
          if (routinesChanged) persist('gb:routines', routines);
          saveBots();
          renderSidebar();
          if (activeBot()) renderChat();
        }
      }).catch(function () {}).finally(function () { routineSyncBusy = false; });
  }
  setInterval(syncRoutineUpdates, 15000);
  var annualPresenceBusy = false;
  function syncAnnualReportPresence() {
    if (annualPresenceBusy) return;
    annualPresenceBusy = true;
    fetch('/api/annual-reports', { cache: 'no-store' }).then(function (response) { if (!response.ok) throw new Error('report status unavailable'); return response.json(); })
      .then(function (data) {
        var next = new Set();
        (data.reports || []).filter(function (report) { return report.status === 'generating'; }).forEach(function (report) {
          (report.workers || []).forEach(function (id) { if (bots.some(function (bot) { return bot.id === id; })) next.add(id); });
        });
        var changed = next.size !== annualWorkingBotIds.size || Array.from(next).some(function (id) { return !annualWorkingBotIds.has(id); });
        if (changed) { annualWorkingBotIds = next; renderSidebar(); }
      }).catch(function () {}).finally(function () { annualPresenceBusy = false; });
  }
  syncAnnualReportPresence();
  setInterval(syncAnnualReportPresence, 2500);
  window.addEventListener('focus', syncAnnualReportPresence);
  // The floor is a second view of this live session, including in-flight turns.
  var floorMeeting = null;
  window.pixelSession = {
    snapshot: function () {
      var thread = activeBot();
      return { roster: scopedBots().map(function (b) {
        return { id:b.id, name:b.name, role:b.role, color:b.color, director:b.isDirector,
          office:b.officeName, sign:b.officeDescription };
      }), active:activeId, busy:streaming, meeting:floorMeeting,
      messages: (thread ? thread.messages : []).slice(-40).map(function (m) {
        return { speaker:m.role === 'user' ? '@player' : m.by || activeId,
          text:m.error || userText(m.content), role:m.role, time:m.time };
      }) };
    },
    select: function (id) {
      if (streaming && id !== activeId) return false;
      if (!scopedBots().some(function (b) { return b.id === id; })) return false;
      if (activeId !== id) openBot(id);
      return true;
    },
    send: function (id, text) {
      if (!text.trim() || !this.select(id)) return '当前对话正在进行';
      if (streaming && !meetingInProgress) return '正在等待回复';
      if (attachments.length || pendingUploads || input.value.trim()) return '请先到 Home 处理输入框中的草稿或附件';
      input.value = text;
      if (streaming) { $('#btn-send').click(); input.value = ''; }
      else onSendClicked();
      if (input.value === text) { input.value = ''; updateSendState(); return '请先在 Home 完成发送设置'; }
      return '';
    }
  };
  function switchMode() {
    var pixel = location.hash === '#pixel';
    var frame = $('#pixel-view');
    if (pixel && !frame.hasAttribute('src')) frame.src = '/pixel.html';
    frame.hidden = !pixel;
    $('#app').hidden = pixel;
    document.querySelectorAll('.mode-nav a').forEach(function (a) {
      if (a.hash === (pixel ? '#pixel' : '#home')) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    if (pixel) frame.focus();
  }
  window.addEventListener('hashchange', switchMode);
  switchMode();
})();
