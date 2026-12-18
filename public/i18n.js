(function (root) {
  'use strict';

  const zh = {
    'StellaSmartBot': 'StellaSmartBot',
    'Search': '搜索', 'New Bot': '新建机器人', 'Bots': '机器人', 'Memory': '记忆', 'Knowledge': '知识库', 'Teams': '小队', 'Manage': '管理',
    'You': '我', 'Local': '本地', 'Working directory': '工作目录', 'Choose folder': '选择文件夹', 'Choose working directory': '选择工作目录', 'Connect apps': '连接应用', 'Not part of this clone': '当前版本暂不支持',
    'Light mode': '浅色模式', 'Dark mode': '深色模式', 'Sidebar': '侧边栏', 'Idle': '空闲', 'Working': '工作中',
    'Interjection received — pausing Bot discussion': '收到你的插话，正在暂停机器人讨论',
    'Toggle the Bot\'s computer view': '显示或隐藏机器人的电脑视图', 'Screen': '电脑视图', 'Activity': '活动记录',
    'You\'re in control': '由你控制', 'The server runs these tasks on schedule. The server must remain online and have an API key configured.': '定时任务由服务端执行。执行期间服务必须保持运行，并配置好 API Key。',
    'Create Routine': '创建定时任务', 'Drop files to attach': '拖放文件以添加附件', 'Attach': '添加附件',
    'Loop in another Bot': '邀请其他机器人协作', 'Send': '发送', 'Stop': '停止',
    'Hold to talk': '按住说话', 'Recording… click again to finish': '正在录音… 再次点击结束',
    'Transcribing speech…': '正在识别语音…', 'Recognized:': '识别结果：',
    'Voice replies off': '关闭语音回答', 'Voice replies on': '开启语音回答',
    'Attach up to 10 files (15 MB each): PDF, DOCX, PPTX, Excel, images, or text. Files are read locally in your browser. · Bots can make mistakes.': '最多添加 10 个文件（每个 15 MB）：PDF、Word、PPT、Excel、图片或文本。文件仅在浏览器本地读取。· 机器人可能出错。',
    'Introducing Primary Bot': '认识你的主机器人', 'Primary Bot does work proactively. It is your go-to for everyday tasks, unblocks your work, and checks in when it needs your help.': '主机器人会主动处理日常任务、协助推进工作，并在需要你帮助时与你确认。',
    'Use an existing Bot': '使用已有机器人', 'Create Primary Bot': '创建主机器人', 'Create Primary Bot': '创建主机器人',
    'New Bot': '新建机器人', 'Edit Bot': '编辑机器人', 'Close': '关闭', 'Bot name': '机器人名称',
    'Director': '总监', 'Pin as director': '置顶为总监', 'Remove director pin': '取消总监置顶', 'Bot pinned as director': '已将机器人置顶为总监', 'Director pin removed': '已取消总监置顶',
    'Avatar': '头像', 'Avatar shape': '头像形状', 'Avatar color': '头像颜色', 'Blob': '圆润', 'Circle': '圆形', 'Squircle': '圆角圆形', 'Rounded square': '圆角方形', 'Diamond': '菱形', 'Triangle': '三角形', 'Capsule': '胶囊形', 'Flower': '花形', 'Clover': '四叶形', 'Hexagon': '六边形', 'Star': '星形', 'Cross': '十字形',
    'e.g. Pipeline Scout': '例如：候选人筛选助手', 'What should it do?': '工作职责', '(becomes its persona)': '（将作为机器人的角色设定）',
    'Gender presentation': '性别特征', 'Woman': '女性', 'Neutral': '中性', 'Man': '男性',
    'Conversation style': '对话风格', 'Warm, playful & lightly flirtatious (non-explicit)': '温暖、活泼、轻度暧昧（非露骨）',
    'Warm & companionable': '温暖、陪伴型', 'Professional & concise': '专业、简洁', 'Cancel': '取消', 'Create Bot': '创建机器人', 'Save Changes': '保存修改',
    'Manage Bots': '管理机器人', 'Add, edit, or remove your teammates.': '新增、编辑或删除机器人。', '＋ Add Bot': '＋ 添加机器人', 'Done': '完成',
    'Manage Teams': '管理小队', 'A Bot can belong to multiple saved teams. Switching a team never removes its history or memories.': '一个 Bot 可加入多个已保存小队；切换小队不会删除其聊天记录或记忆。',
    'Create Team': '创建小队', 'Edit Team': '编辑小队', 'Team name': '小队名称', 'Team members': '小队成员', 'e.g. Growth Squad': '例如：增长小队', 'Save Team': '保存小队', 'Cancel edit': '取消编辑',
    'Edit': '编辑', 'Delete': '删除', 'No Bots yet. Add your first teammate.': '还没有机器人，添加你的第一个助手吧。',
    'Create Task': '创建任务', 'Edit Task': '编辑任务', 'Task name': '任务名称', 'Task prompt': '任务内容',
    'What should this Bot do at the scheduled time?': '到设定时间后，机器人要执行什么任务？', 'Bot': '执行机器人',
    'Repeat': '重复方式', 'Once': '单次', 'Every day': '每天', 'Every week': '每周', 'Every 2 weeks': '每两周',
    'Daily': '每天', 'Run date': '执行日期', 'Day of week': '星期', 'Sunday': '周日', 'Monday': '周一', 'Tuesday': '周二', 'Wednesday': '周三', 'Thursday': '周四', 'Friday': '周五', 'Saturday': '周六',
    'Run time': '执行时间', 'Time zone': '时区', '(IANA name)': '（IANA 时区名称）', 'Task name': '任务名称',
    'Enable this task': '启用此任务', 'Enable this one-time task': '启用此单次任务', 'Enable this recurring task': '启用此重复任务',
    'You can change this task between one-time and recurring schedules later. Run history is kept.': '之后可随时将单次任务改为重复任务，或反向切换；任务内容和执行历史都会保留。',
    'Runs only while this server is online. Background runs require XAI_API_KEY in the server .env file.': '仅当本地服务运行时才会执行。后台任务需要在服务端 .env 文件中配置 API Key。',
    'Runs only while this server is online.': '仅当服务端在线时才会执行。',
    'Create': '创建', 'Paused': '已暂停', 'Scheduling…': '正在安排…', 'Completed': '已完成', 'Failed': '失败', 'Last run failed': '上次执行失败',
    'Long-term memory': '长期记忆', 'Facts are retrieved when relevant. You can review or delete them anytime.': '机器人会在相关对话中检索记忆。你可以随时查看或删除。',
    'Central Knowledge Base': '集中知识库', 'Search the personal knowledge base or submit material for centralized ingestion.': '查询个人知识库，或将材料提交到集中知识入库流程。',
    'Query knowledge': '查询知识', 'Ingest knowledge': '知识入库', 'Question': '问题', 'Ask a question across your centralized knowledge base.': '向集中知识库提出问题。',
    'Allow the knowledge service to use its model to synthesize retrieved sources': '允许知识库服务使用模型归纳本次检索到的来源', 'Search knowledge': '查询知识库',
    'Source name': '来源名称', 'e.g. market-research.md': '例如：市场调研.md', 'Add local files': '添加本地文件', 'Knowledge content': '知识内容', 'Paste knowledge material here, or add local PDF/Office/text files to extract their contents.': '粘贴知识材料，或添加本地 PDF、Office、文本文件并提取内容。',
    'Processing instruction': '加工说明', 'For example: extract processes, systems, roles, KPIs and risks; match against existing topics.': '例如：提取流程、系统、角色、KPI 与风险，并匹配现有专题。', 'Commit policy': '归档策略', 'Review before archiving': '归档前人工审核', 'Archive automatically': '自动归档',
    'I am authorized to let the knowledge service process this material with its model.': '我确认有权允许知识库服务使用模型处理该材料。', 'Submit for ingestion': '提交入库',
    'User memory': '用户记忆', 'Bot memories': 'Bot 个体记忆', 'All Bots': '所有机器人',
    'Show memories for': '筛选机器人', 'Clear this Bot\'s memories': '清空该机器人的记忆',
    'Each Bot has a private memory of its work history, voice, collaboration habits, and ongoing context. Memories are retrieved only for that Bot.': '每个 Bot 都有独立记忆，记录工作经历、表达习惯、协作默契和持续中的事项；只会在该 Bot 的对话中检索。',
    'Memory type': '记忆类型', 'Memory': '记忆', 'Work history': '工作经历', 'Voice & style': '表达习惯',
    'Collaboration rapport': '协作默契', 'Ongoing context': '持续事项', 'A concise durable fact this Bot should remember about its work with you.': '写下一条值得这个 Bot 长期记住的工作信息。',
    'No Bot memories yet. They will accumulate from meaningful conversations.': '还没有 Bot 个体记忆；有意义的交流会逐渐积累到这里。',
    'Learned from conversation': '从对话中学习', 'Added manually': '手动添加', 'Edit memory': '编辑记忆', 'Save Bot memory': '保存 Bot 记忆',
    'Cancel edit': '取消编辑', 'Bot memory updated': 'Bot 记忆已更新', 'Bot memory saved': 'Bot 记忆已保存',
    'Added to my individual memory': '已记入我的个体记忆', 'Updated my individual memory': '已更新我的个体记忆',
    'Clear all saved memories for': '确定清空以下机器人的全部记忆：', 'Choose a Bot and write a memory first': '请选择机器人并填写记忆',
    'Could not update Bot memory:': '无法更新 Bot 记忆：', 'No passwords, API keys, or sensitive personal details.': '请勿保存密码、API Key 或敏感个人信息。',
    'Archived Bot': '已归档机器人',
    'Add a memory': '添加记忆', 'For example: I prefer concise answers with a short summary first.': '例如：我喜欢先给简短结论，再补充细节。',
    'Avoid passwords, keys, and sensitive financial details.': '请勿保存密码、密钥或敏感财务信息。', 'Save memory': '保存记忆', 'Save memory': '保存记忆',
    'Settings': '设置', 'API key': 'API Key', '(kept in this browser session; not stored in SQLite)': '（仅保存在当前浏览器会话，不写入 SQLite）',
    'Show / hide': '显示或隐藏', 'API base URL': 'API 基础地址', '(any OpenAI-compatible endpoint)': '（兼容 OpenAI 协议的服务地址）',
    'Model': '模型', 'Test connection': '测试连接', 'Save': '保存', 'Get an API key at': '请在此处获取 API Key：',
    'Keys are only ever sent to the endpoint above via your own server.': '密钥只会由你的本地服务发送到上方配置的接口。',
    'Interface language': '界面语言', '简体中文': '简体中文', 'English': 'English',
    'Saved to long-term memory': '已保存到长期记忆', 'Removed from long-term memory': '已从长期记忆中删除',
    'No saved memories yet.': '还没有保存的记忆。', 'Could not load memories.': '无法加载记忆。', 'Loading memories…': '正在加载记忆…',
    'No Bots found': '没有找到机器人', 'Open a Bot first': '请先打开一个机器人', 'Last run:': '上次执行：', 'completed': '已完成', 'failed': '失败', 'running': '执行中',
    'Delete memory': '删除记忆', 'More options': '更多选项', 'Edit routine': '编辑定时任务',
    'Name the routine': '请填写任务名称', 'Describe the task this Bot should run': '请填写机器人要执行的任务',
    'Choose a run date': '请选择执行日期', 'Routine updated': '定时任务已更新', 'Routine scheduled': '定时任务已创建', 'Routine saved paused': '定时任务已保存（暂停）',
    'Give your Bot a name': '请填写机器人名称', 'Bot updated': '机器人已更新', 'Bot created — it just said hi': '机器人已创建并发送了问候',
    'Stop the Bot first': '请先停止机器人当前任务', 'The Bot is already working': '机器人正在工作', 'Ask something first, then loop in a teammate': '请先输入问题，再邀请其他机器人协作',
    'Wait for this Bot to finish (or stop it)': '请等待机器人完成，或先停止当前任务', 'Wait for the current reply to finish before removing a Bot': '请等待当前回复完成后再删除机器人',
    'Wait for the current task to finish': '请等待当前任务完成', 'Wait for the current reply to finish': '请等待当前回复完成',
    'Wait for file reading to finish': '请等待文件读取完成', 'Add your xAI API key in Settings first (console.x.ai)': '请先在设置中配置 API Key',
    'Up to 10 files can be attached at once': '一次最多添加 10 个文件', 'is too large (max 15 MB per file)': '文件过大（每个文件最大 15 MB）',
    'Combined files are limited to 30 MB': '附件总大小不能超过 30 MB', 'Combined image attachments are limited to 8 MB': '图片附件总大小不能超过 8 MB',
    'Enter a valid IANA time zone, such as Asia/Shanghai': '请输入有效的 IANA 时区，例如 Asia/Shanghai',
    'Could not save to SQLite:': '无法保存到 SQLite：', 'Settings saved': '设置已保存',
    'Write a memory first': '请先填写要保存的记忆', 'Memory saved': '记忆已保存', 'Could not save memory:': '无法保存记忆：',
    'The Bot is already working': '机器人正在工作', 'Stop the Bot first': '请先停止机器人当前任务',
    'Stopped — the sign-in card stays, connect anytime': '已停止，登录卡片仍保留；你可以随时继续连接',
    'Ask something first, then loop in a teammate': '请先输入问题，再邀请其他机器人协作',
    'Could not read file': '无法读取文件', 'No long-term memories saved yet.': '还没有保存长期记忆。',
    'Connect apps is not part of this open-source clone': '当前开源版本暂不支持连接外部应用', 'Light mode': '浅色模式', 'Dark mode': '深色模式',
    'Today': '今天', 'Yesterday': '昨天'
  };

  const en = Object.fromEntries(Object.keys(zh).map(key => [zh[key], key]));
  en['正在录音… 再次点击结束'] = 'Recording… click again to finish';
  en['正在识别语音…'] = 'Transcribing speech…';
  en['识别结果：'] = 'Recognized:';
  en['关闭语音回答'] = 'Voice replies off';
  en['开启语音回答'] = 'Voice replies on';
  let locale = 'zh-CN';
  const sourceText = new WeakMap();
  const sourceAttributes = new WeakMap();
  let observer;

  function translate(value) {
    const original = String(value);
    const trimmed = original.trim();
    const translated = locale === 'en' ? (en[trimmed] || trimmed) : (zh[trimmed] || trimmed);
    if (translated === trimmed) return original;
    const start = original.indexOf(trimmed);
    return original.slice(0, start) + translated + original.slice(start + trimmed.length);
  }

  function excluded(node) {
    const element = node.nodeType === 1 ? node : node.parentElement;
    return !element || element.closest('script,style,#thread,#input,#head-name,#sp-caption,.ai-content,.msg-user-wrap,.bi-nm,.bi-preview,.ri-name,.manager-copy,[data-i18n-skip]');
  }
  function translateTree(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      if (!excluded(node)) {
        if (!sourceText.has(node)) sourceText.set(node, node.nodeValue);
        node.nodeValue = translate(sourceText.get(node));
      }
      return;
    }
    if (node.nodeType !== 1 && node !== document) return;
    if (node.nodeType === 1 && excluded(node)) return;
    if (node.nodeType === 1) {
      ['title', 'placeholder', 'aria-label', 'aria-description', 'alt'].forEach(name => {
        if (!node.hasAttribute(name)) return;
        let originals = sourceAttributes.get(node);
        if (!originals) { originals = new Map(); sourceAttributes.set(node, originals); }
        if (!originals.has(name)) originals.set(name, node.getAttribute(name));
        node.setAttribute(name, translate(originals.get(name)));
      });
    }
    for (const child of Array.from(node.childNodes || [])) translateTree(child);
  }

  function setLocale(value) {
    locale = value === 'en' ? 'en' : 'zh-CN';
    document.documentElement.lang = locale;
    if (observer) observer.disconnect();
    translateTree(document.body);
    if (observer) observe();
    window.dispatchEvent(new CustomEvent('grokbot:localechange', { detail: { locale } }));
  }
  function t(value) { return translate(value); }

  window.GrokBotI18n = { get locale() { return locale; }, setLocale, t };
  function observe() {
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeOldValue: true, characterDataOldValue: true,
      attributeFilter: ['title', 'placeholder', 'aria-label', 'aria-description', 'alt']
    });
  }
  observer = new MutationObserver(records => {
    observer.disconnect();
    records.forEach(record => {
      if (record.type === 'childList') record.addedNodes.forEach(translateTree);
      else if (record.type === 'characterData') {
        sourceText.set(record.target, record.target.nodeValue);
        translateTree(record.target);
      } else if (record.type === 'attributes') {
        const originals = sourceAttributes.get(record.target);
        if (originals) originals.set(record.attributeName, record.target.getAttribute(record.attributeName));
        translateTree(record.target);
      }
    });
    observe();
  });
  observe();
  setLocale(locale);
})(window);
