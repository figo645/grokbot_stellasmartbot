/**
 * GrokBot — frontend application logic
 * A clone of xAI's Grok Bot: a team of always-on AI teammates you message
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
  var meetingWorkingBotIds = new Set();
  var workingThreadBotId = null;
  var meetingInProgress = false;
  var queuedMeetingInterjection = null;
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

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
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
      var affinity = Number.isFinite(Number(p.affinity)) ? Math.max(0, Math.min(9999, Number(p.affinity))) : 0;
      return '<span class="bi-presence" title="拟人化互动状态：' + esc(moods[p.mood] || '平静') + (p.note ? ' · ' + p.note : '') + '"><span>' + esc(moods[p.mood] || '平静') + '</span><b>💗 ' + affinity + '</b></span>';
    }
    $('#director-spotlight').innerHTML = directors.length ? '<div class="director-grid' + (directors.length > 1 ? ' multiple' : '') + '">' + directors.map(function (b) {
      return '<div class="director-card' + (b.id === activeId ? ' active' : '') + '" data-id="' + esc(b.id) + '">' +
        '<button class="director-select" data-id="' + esc(b.id) + '" title="' + esc(b.name) + '">' +
          '<span class="director-avatar-wrap">' + blobHtml(b.color, 'director-avatar', b.avatarShape) + '<span class="director-star" aria-hidden="true">' + ICONS.star + '</span></span>' +
          '<span class="director-name"><strong>' + tr('Director') + '</strong> ' + esc(b.name) + presenceLine(b) + (workingBotIds.has(b.id) ? '<span class="bi-work" aria-label="' + esc(tr('Working')) + '"><i></i>' + esc(tr('Working')) + '</span>' : '<span class="bi-idle">' + esc(tr('Idle')) + '</span>') + '</span></button>' +
        '<button class="bot-more director-more" data-menu-bot="' + esc(b.id) + '" aria-label="More options for ' + esc(b.name) + '" title="More options">•••</button></div>';
    }).join('') + '</div>' : '';

    $('#bot-list').innerHTML = list.length ? list.map(function (b) {
      var last = lastMessage(b);
      return '<div class="bot-item' + (b.id === activeId ? ' active' : '') + '" data-id="' + esc(b.id) + '">' +
        '<button class="bot-select" data-id="' + esc(b.id) + '" title="' + esc(b.name) + '">' +
        blobHtml(b.color, '', b.avatarShape) +
        '<span class="bi-body">' +
          '<span class="bi-name"><span class="bi-nm">' + esc(b.name) + '</span>' + (workingBotIds.has(b.id) ? '<span class="bi-work" aria-label="' + esc(tr('Working')) + '" title="' + esc(tr('Working')) + '"><i></i>' + esc(tr('Working')) + '</span>' : '<span class="bi-idle" title="' + esc(tr('Idle')) + '">' + esc(tr('Idle')) + '</span>') +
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
      source_name: $('#knowledge-source-name').value.trim() || 'grokbot_input.md', content: content,
      instruction: $('#knowledge-instruction').value.trim(), model_consent: true, commit_policy: $('#knowledge-policy').value,
      idempotency_key: 'grokbot-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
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
        html += '<div class="sys-caption">' + esc(m.content) + '</div>';
        return;
      }
      if (m.role === 'user') {
        var imgs = userImages(m.content).map(function (u) { return '<img src="' + esc(u) + '" alt="">'; }).join('');
        html += '<div class="msg-user-wrap" style="display:flex;flex-direction:column" data-idx="' + i + '">' +
          '<div class="msg msg-user">' + esc(userText(m.content)) + (imgs ? '<div class="u-imgs">' + imgs + '</div>' : '') + '</div>' +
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
          body = '<div class="ai-content">' + (m.content ? MD.render(m.content) : '') + '</div>';
        }
        html += '<div class="msg bot-msg" data-idx="' + i + '">' + blobHtml(m.color || bot.color, '', m.avatarShape || bot.avatarShape) +
          '<div class="bot-card">' + byLine + body + '</div></div>' +
          '<div class="msg-actions">' +
            '<button class="act" data-act="copy" title="Copy">' + ICONS.copy + '</button>' +
            (isLast ? '<button class="act" data-act="regen" title="Run again">' + ICONS.refresh + '</button>' : '') +
          '</div>';
      }
    });
    thread.innerHTML = html;
    scrollToEnd(true);
  }

  $('#thread').addEventListener('click', function (e) {
    var cbBtn = e.target.closest('.cb-copy');
    if (cbBtn) {
      copyText(MD.getCode(+cbBtn.getAttribute('data-code')) || '');
      flashCopied(cbBtn);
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
    var act = btn.getAttribute('data-act');

    if (act === 'copy' || act === 'ucopy') {
      copyText(msg.role === 'user' ? userText(msg.content) : (msg.content || ''));
      flashCopied(btn);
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
      else workingBotIds.delete(ownerId);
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
      if (controller) controller.abort();
      else cancelWaiting();
      return;
    }
    onSendClicked();
  });
  function onSendClicked() {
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
    return 'You are ' + bot.name + ', one of the user\'s always-on Grok Bots — AI teammates with their ' +
      'own cloud computer. Your job: ' + (bot.role || 'help the user with whatever they need') + '. ' +
      genderStyle + ' Your voice is ' + voice + '. You may occasionally invite lighthearted conversation, but never pressure the user or pretend to be a real romantic partner. Keep flirtation mild and non-explicit, and respect boundaries immediately.' + continuityGuidance + growthProfile + directorCompanion + ' ' +
      'Reply like a concise teammate reporting work: short lines, bullet lists of what was done, clear next steps. ' +
      'Always reply in the language the user writes in (e.g. Chinese if they write Chinese). ' +
      'When the user attaches an image, perform genuine visual analysis rather than OCR-only extraction: first identify the overall scene or chart, then inspect objects, shapes, colours, spatial layout, hierarchy, connectors/arrows, grouping, emphasis and their relationships. Use visible text only as one signal alongside the visual evidence. Separate observations from interpretations, explain plausible relationships or causes with confidence levels, and state uncertainty instead of inventing hidden details. If the image is a diagram, describe its nodes, edges, direction and dependencies; if it is a chart, explain encodings, comparisons, trends and anomalies. ' +
      'Internal teammates can be contacted using the provided collaboration tools. These tools are real model calls, not external apps. ' +
      'This desktop application has a real persistent server-side routine scheduler. When the user asks about timers, scheduled tasks, reminders, or whether a task will run later, do not say that you cannot run in the background or that the user must message again. Explain accurately: enabled routines are stored persistently, checked about every 15 seconds, and execute at their scheduled time while the GrokBot desktop application remains running. When a routine is due, its result is recorded in the assigned Bot\'s conversation and routine history. Do not pretend a routine exists unless it is actually shown in the saved task list. ' +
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

  function buildPayload(spk, threadBot) {
    var p = {
      model: settings.model || 'deepseek-v4-pro-ga-260813',
      messages: [{ role: 'system', content: systemPrompt(spk) }].concat(historyForApi(threadBot)),
      active_bot_id: spk.id,
      team: scopedBots().map(function (b) { return { id: b.id, name: b.name, role: b.role, genderPresentation: b.genderPresentation || 'female', conversationStyle: b.conversationStyle || 'playful', isDirector: !!b.isDirector, officeName: b.officeName || '', officeDescription: b.officeDescription || '', personalityTraits: b.personalityTraits || [], interactionNotes: b.interactionNotes || '', growthSummary: b.growthSummary || '', presence: b.presence || {} }; }),
      stream: true
    };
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

  function sendChat(bot, text, scheduled) {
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

    streamReply(bot, null, null, textFiles.map(function (a) { return { name: a.name, text: a.text }; }));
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

  function streamReply(bot, speaker, taskText, documents) {
    var spk = speaker || bot;
    var task = taskText || userText(bot.messages[bot.messages.length - 1].content) || 'new task';
    $('#app').classList.remove('no-screen');   // the computer view is the show
    $('#sp-caption').textContent = spk.name + "'s screen";
    resetScreenLog();
    streaming = true;
    controller = null;
    workingThreadBotId = bot.id;
    updateSendState();
    setWorking(true);
    appendTyping(spk);
    startWorkSim(bot, task);
    runFetch(bot, spk, documents);
  }

  function runFetch(bot, spk, documents) {
    var payload = buildPayload(spk, bot);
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
      streaming = false;
      if (floorMeeting && floorMeeting.host === bot.id && (aborted || assistant.error)) floorMeeting = null;
      controller = null;
      if (aborted) meetingInProgress = false;
      if (aborted && !assistant.content) {
        var emptyAssistantIndex = bot.messages.indexOf(assistant);
        if (emptyAssistantIndex >= 0) bot.messages.splice(emptyAssistantIndex, 1);
      }
      meetingWorkingBotIds.forEach(function (id) { workingBotIds.delete(id); });
      meetingWorkingBotIds.clear();
      contentEl.classList.remove('stream-cursor');
      saveBots();
      renderChat();
      renderSidebar();
      updateSendState();
      if (!aborted && !assistant.error) {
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
            if (c.botId && c.status === 'started') workingBotIds.add(c.botId);
            if (c.botId && (c.status === 'completed' || c.status === 'failed')) workingBotIds.delete(c.botId);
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
