# GrokBot

<p align="center">
  <img src="docs/screenshot-chat.png" width="860" alt="GrokBot — a team of AI teammates" />
</p>

**开源复刻 xAI [Grok Bot](https://x.ai/bot) —— 一队"永远在线的 AI 同事"。** 你像给真人同事发消息一样给 Bot 派活；每个 Bot 有自己的角色人设、自己的消息线程，右侧面板实时展示它"云电脑"上的工作活动。Express + 原生 JS，零构建，自带密钥（BYOK）。

**Open-source clone of xAI's Grok Bot** — a team of always-on AI teammates. Message Bots like coworkers, each with its own role and thread; a live "Screen" panel shows what the Bot's computer is up to. Express + vanilla JS, zero build step, bring your own API key.

> ⚠️ 仅供学习交流的非官方复刻项目，与 xAI 无任何关联。"Grok" / "Grok Bot" 是 xAI 的商标。云电脑为本地模拟演示；请使用自己的 API Key。
>
> Unofficial fan project for learning purposes. Not affiliated with xAI. The cloud computer is simulated locally.

## 截图 / Screenshots

| First launch 首次启动 | Light mode 亮色 |
|---|---|
| ![onboarding](docs/screenshot-onboarding.png) | ![light](docs/screenshot-light.png) |

## 它能做什么 / What it does

- 👥 **预置 Bot 团队**：Chief of Staff、Inbox Manager、Talent Scout、Expense Manager、Account Manager —— 每个都有独立角色、可配置性别呈现和对话风格；默认女性化、温柔俏皮且轻微暧昧（非露骨）
- 🎬 **任务运行时序**（复刻真实产品）：派活后 Bot 走完整生命周期 —— typing 打字点 → 状态变 **Working** → Screen 面板滚任务专属步骤流（带时间戳 + ✓ 对勾 + 进度条 + 迷你浏览器动画）→ 流式汇报卡片 → **Done.** → Idle。同类任务永远跑同样的步骤序列
- 🔐 **中途 check-in**：任务涉及 Gmail / Zendesk / X / Sheets 等应用且未连接时，Bot 会暂停并在聊天里发 "Sign in to …" 卡片，点击连接后自动续跑；连接状态按 Bot 持久化，下次同类任务直通
- 🤝 **多 Bot 协作**：既可通过聊天框旁的 Loop in 手动拉入 Bot，也可直接用自然语言让主 Bot 联系队友；队友会以自己的角色单独回答，主 Bot 根据真实返回内容再汇总。服务端限制单层委派和每轮最多 6 次联系
- 🗣️ **团队会议**：提出“召集团队讨论……”即可让主持 Bot 邀请最多 4 位队友进行两轮发言（独立观点 → 阅读彼此意见后回应），聊天中实时显示每位 Bot 的发言，最后由主持 Bot 综合成结论和行动建议
- 🀄 **中文任务全中文运行**：任务语言跟随你——中文派活就是中文步骤流、中文 check-in、中文字幕和汇报；新用户还会预置一段**团队协作示例线程**（派活 → 汇报 → 拉人协作 → 交回）+ 一条例程，打开即知怎么用
- 💬 **同事式消息**：像 iMessage 一样与 Bot 对话，Bot 用要点卡片汇报工作；流式输出、停止、重发、编辑后重新派活
- 📎 **多文件附件**：支持拖放或多选 PDF、DOCX、PPTX、XLS/XLSX、CSV、常见图片和文本文件；在浏览器本地提取文本，不另行上传文件，最多 10 个/次、单文件 15 MB、总计 30 MB
- ✨ **活着的界面**：blob 头像各自节奏眨眼、工作时轻轻浮动；消息入场滑入、发送按钮弹跳、屏幕面板滑入
- 🖥 **Bot 的"云电脑"**：右侧 Screen 面板实时滚动 Bot 的活动日志（Opening browser… / Working the inbox…），状态芯片 Idle ↔ Working ↔ Waiting，"You're in control"
- ➕ **新建 Bot**：起名 + 描述职责即创建，新 Bot 会说 *"Hey! What do you want me around for?"*
- ⏱ **Routines 定时任务**：可设置任务内容、Bot、日/周/双周频率、星期、时间、时区和启用状态；服务端按时调用模型，把结果写回对应聊天并保存执行记录；可从侧栏编辑或删除
- 🧩 **首启引导**：复刻官方 "Introducing Primary Bot" 弹窗（Use an existing Bot / Create Primary Bot）
- 🔑 **BYOK**：浏览器本地或服务端 `.env` 存 xAI Key；支持任意 OpenAI 兼容端点（中转可用）
- 🌓 暗色 / 亮色主题；Markdown + 代码块复制；图片 / 文件附件

## 快速开始 / Quick start

```bash
git clone https://github.com/kylin-feng/grokbot.git
cd grokbot
npm install
npm start
# 打开 http://localhost:3060
```

到 [console.x.ai](https://console.x.ai) 申请 API Key，在 **Settings**（侧边栏底部齿轮）里填入即可开聊。也可以复制 `.env.example` → `.env` 设置 `XAI_API_KEY`（密钥保留在服务端）。

## 配置 / Configuration

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `XAI_API_KEY` | — | xAI API Key（也可在网页设置里填） |
| `XAI_BASE_URL` | `https://api.x.ai/v1` | 任意 OpenAI 兼容 base URL |
| `PORT` | `3060` | 服务端口 |
| `HOST` | `127.0.0.1` | 监听地址；SQLite 当前是单用户本机数据，默认只允许本机访问 |
| `SQLITE_PATH` | `data/grokbot.sqlite` | SQLite 数据库文件 |

定时任务只在 GrokBot 服务进程运行时触发，并使用服务端 `.env` 中的 `XAI_API_KEY`；仅在浏览器会话中输入的 API Key 不能用于后台任务。服务器关闭期间不会补跑每个错过的周期，重启后最多立即补跑一次到期任务，然后恢复下一周期。自动运行会产生模型 API 用量。Routine 默认暂停，创建/编辑时可明确启用。

聊天、Bot、routines、常规设置和长期记忆保存在 SQLite，浏览器首次启动会自动迁移同一网页来源下旧的 localStorage 状态。API Key 不进入 SQLite：服务端 `.env` Key 仍由服务端读取，网页临时填写的 Key 只在当前浏览器 session 中保留。长期记忆只有在用户明确要求“记住”后才由 Bot 保存，也可在左侧 **Memory** 管理；聊天时仅检索相关条目。数据库位于 `data/` 且被 Git 忽略，请定期自行备份。

如果旧 Bot 是在 `http://localhost:3000` 创建，而现在使用 `http://localhost:3060`，浏览器会将两个端口视为不同来源。可临时用 `PORT=3000 npm start` 打开旧来源；页面检测到 SQLite 缺少的旧 Bot 后会询问是否合并导入，导入后再回到默认 3060。现有 SQLite 记录不会被覆盖。

当前没有登录/多用户隔离，因此默认仅监听本机。不要将 `HOST` 改为 `0.0.0.0` 暴露给网络；多人或公网部署前需要先加入身份认证和用户级数据隔离。

### 火山方舟 Responses API

在本地 `.env` 配置以下内容（不要提交密钥）：

```env
XAI_API_KEY=你的方舟API密钥
XAI_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
XAI_API_MODE=responses
```

本地版本默认使用 `deepseek-v4-pro-ga-260813`，并启用 `web_search`（`max_keyword: 3`）。如果浏览器之前保存过其他模型，请在 Settings 中选择 **DeepSeek V4 Pro (Ark)**，清空旧的 API Key 和 Base URL，以使用服务端配置。Responses 模式会把聊天消息和流式文本转换成原页面支持的格式；图片生成仍需要上游单独支持。

## 架构 / How it works

```
┌─ Bots sidebar ─┐ ┌──── Chat thread ────┐ ┌─ Bot's "computer" ─┐
│ blob avatars   │ │ teammate messages   │ │ activity log (sim) │
│ scheduled jobs │ │ stream via SSE      │ │ simulated screen   │
└────────────────┘ └─────────┬───────────┘ └────────────────────┘
                             │ POST /api/chat
                     Express proxy → api.x.ai/v1/chat/completions
                     (注入密钥、透传 SSE 流)
```

每个 Bot = 一段角色 system prompt + 独立 SQLite 消息历史。云电脑活动为本地模拟（开源复刻无法提供真实云主机），Bot 的回复由真实 LLM 生成。

```
grokbot/
├── server.js              # Express 代理 + 静态托管
├── public/
│   ├── index.html         # 三栏消息应用结构
│   ├── style.css          # 暗色/亮色主题、blob 头像、消息卡片
│   ├── app.js             # Bot 团队、流式对话、Working 模拟、Routine
│   └── markdown.js        # 轻量防 XSS Markdown 渲染器
├── test/mock-upstream.js  # 本地 mock 上游（无 Key 全链路测试）
└── docs/                  # 截图
```

## 无 Key 本地体验 / Try it without a key

```bash
node test/mock-upstream.js   # 在 :3999 起一个 OpenAI 兼容 mock
# Settings 里 Base URL 填 http://localhost:3999/v1，Key 随便填
```

## 与官方 Grok Bot 的差异 / Not included

真实的 Grok Bot 给每个用户提供一台持续运行的云电脑（浏览器、登录态、文件系统），Bot 能真正操作外部软件。本复刻聚焦界面与交互形态：云电脑为模拟日志，Bot 不会真的发邮件或浏览网页 —— 其 system prompt 也明确要求它输出"将要执行的步骤"而不是谎称已完成。

The real Grok Bot gives every user a persistent cloud computer (browser, logins, files) that Bots actually operate. This clone reproduces the UI/UX shape only: the computer is a simulated activity log, and Bot prompts forbid claiming real external actions.

## 路线图 / Roadmap

- [x] 多 Bot 协作调用（自然语言委派及真实队友模型回复；暂不支持嵌套委派）
- [ ] Teach a task（录一次操作 → Routine）
- [ ] Connect apps 占位接真实 OAuth（需自行接入）

## 许可 / License

MIT © 2026 GrokBot Contributors
