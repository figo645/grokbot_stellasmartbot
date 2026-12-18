'use strict';

const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalizeRoot, assertExistingInWorkspace } = require('./workspace-policy');

const DEFAULT_SHARED_SERVER_URL = 'http://127.0.0.1:3060';
const LEGACY_APP_DATA_NAME = 'GrokBot';
let windowRef;
let serverProcess;
let workspaceRoot = '';
let port = 3060;
let serverError = '';
let serverUrl = '';
let serverMode = 'embedded';
const settingsFile = () => path.join(app.getPath('userData'), 'workspace.json');

function loadWorkspace() {
  try {
    const currentDirectory = app.getPath('userData');
    const oldDirectory = path.join(app.getPath('appData'), LEGACY_APP_DATA_NAME);
    fs.mkdirSync(currentDirectory, { recursive: true });
    for (const fileName of ['workspace.json', '.env']) {
      const newFile = path.join(currentDirectory, fileName);
      const oldFile = path.join(oldDirectory, fileName);
      if (!fs.existsSync(newFile) && fs.existsSync(oldFile)) {
        fs.copyFileSync(oldFile, newFile, fs.constants.COPYFILE_EXCL);
        if (fileName === '.env') fs.chmodSync(newFile, 0o600);
      }
    }
    const settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    workspaceRoot = normalizeRoot(settings.root);
    sharedServerUrl = normalizeServerUrl(settings.sharedServerUrl || process.env.STELLASMARTBOT_SHARED_URL || process.env.GROKBOT_SHARED_URL || DEFAULT_SHARED_SERVER_URL);
  } catch { workspaceRoot = ''; sharedServerUrl = normalizeServerUrl(process.env.STELLASMARTBOT_SHARED_URL || process.env.GROKBOT_SHARED_URL || DEFAULT_SHARED_SERVER_URL); }
}
let sharedServerUrl = '';
function normalizeServerUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (!/^https?:$/.test(url.protocol)) return '';
    return url.origin;
  } catch { return ''; }
}
function saveWorkspace(root) {
  fs.writeFileSync(settingsFile(), JSON.stringify({ root, sharedServerUrl }), { mode: 0o600 });
  workspaceRoot = root;
}
function stopServer() {
  if (!serverProcess) return;
  serverProcess.kill();
  serverProcess = null;
}
async function waitForServer() {
  const address = 'http://127.0.0.1:' + port + '/api/health';
  for (let attempt = 0; attempt < 80; attempt++) {
    if (!serverProcess) throw new Error(serverError || '内嵌服务意外退出。');
    try {
      const response = await fetch(address);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error('内嵌服务在 10 秒内没有启动。');
}
async function sharedServerIsAvailable() {
  if (!sharedServerUrl) return false;
  try {
    const response = await fetch(sharedServerUrl + '/api/health', { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch { return false; }
}
async function startServer() {
  stopServer();
  serverError = '';
  port = 3060;
  // Packaged builds deliberately keep the service payload as real files under
  // Resources/app (not app.asar). A child process needs a real cwd; app.asar
  // is a file from macOS's perspective and causes spawn ENOTDIR.
  const root = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const appData = path.join(app.getPath('userData'), 'data');
  const env = {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', WORKSPACE_ROOT: workspaceRoot, WORKSPACE_COMMANDS_ENABLED: '1', ELECTRON_RUN_AS_NODE: '1',
    MASTER_SQLITE_PATH: path.join(appData, 'master.sqlite'), RUNTIME_SQLITE_PATH: path.join(appData, 'runtime.sqlite'),
    LEGACY_SQLITE_PATH: 'disabled', CONFIG_ENV_PATH: path.join(app.getPath('userData'), '.env')
  };
  const logFile = path.join(app.getPath('userData'), 'desktop-server.log');
  const logFd = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: root, env, stdio: ['ignore', logFd, logFd] });
  serverProcess = child;
  child.on('error', error => { if (serverProcess === child) serverError = error.message; });
  child.on('exit', code => { if (serverProcess === child) { serverError = serverError || '内嵌服务退出（代码 ' + code + '）。详情见 ' + logFile; serverProcess = null; } });
  await waitForServer();
  serverUrl = DEFAULT_SHARED_SERVER_URL;
  serverMode = 'shared';
}
async function connectOrStartServer() {
  stopServer();
  if (await sharedServerIsAvailable()) {
    serverUrl = sharedServerUrl;
    serverMode = 'shared';
    return;
  }
  if (sharedServerUrl !== DEFAULT_SHARED_SERVER_URL) {
    throw new Error('配置的共享服务不可访问：' + sharedServerUrl + '。为保持 Web 与 Mac 端使用同一套记忆，桌面端不会另行创建独立数据库。');
  }
  await startServer();
}
function createWindow() {
  windowRef = new BrowserWindow({
    width: 1440, height: 940, minWidth: 980, minHeight: 680,
    title: 'StellaSmartBot',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  windowRef.loadURL(serverUrl).catch(showStartupFailure);
}
function showStartupFailure(error) {
  const logFile = path.join(app.getPath('userData'), 'desktop-server.log');
  const message = (error && error.message) || serverError || '未知启动错误';
  const html = '<!doctype html><meta charset="utf-8"><style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:48px;background:#17171b;color:#f5f5f7;line-height:1.55}code{display:block;white-space:pre-wrap;background:#25252b;padding:16px;border-radius:10px;color:#ffb4ab}</style><h1>StellaSmartBot 无法启动</h1><p>本地服务没有成功打开，因此没有加载工作台。</p><code>' + String(message).replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char])) + '</code><p>日志位置：<br><code>' + logFile + '</code></p><p>修复后关闭并重新打开应用。</p>';
  windowRef?.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
}
async function chooseWorkspace() {
  const result = await dialog.showOpenDialog(windowRef, { title: '选择 StellaSmartBot 工作目录', properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true, root: workspaceRoot };
  const root = normalizeRoot(result.filePaths[0]);
  saveWorkspace(root);
  return { canceled: false, root };
}

app.whenReady().then(async () => {
  loadWorkspace();
  try { await connectOrStartServer(); createWindow(); }
  catch (error) { createWindow(); showStartupFailure(error); }
  ipcMain.handle('workspace:status', () => ({ desktop: true, root: workspaceRoot || null, serverMode, serverUrl, sharedServerUrl }));
  ipcMain.handle('workspace:choose', async () => {
    const result = await chooseWorkspace();
    if (!result.canceled) {
      try { await connectOrStartServer(); windowRef?.loadURL(serverUrl); }
      catch (error) { showStartupFailure(error); }
    }
    return result;
  });
  ipcMain.handle('workspace:select-files', async () => {
    if (!workspaceRoot) throw new Error('请先选择工作目录。');
    const result = await dialog.showOpenDialog(windowRef, { title: '从工作目录添加文件', defaultPath: workspaceRoot, properties: ['openFile', 'multiSelections'] });
    if (result.canceled) return [];
    return result.filePaths.map(filePath => {
      const actual = assertExistingInWorkspace(workspaceRoot, path.relative(workspaceRoot, filePath));
      const stat = fs.statSync(actual);
      if (!stat.isFile()) throw new Error('只能选择工作目录内的文件。');
      if (stat.size > 15 * 1024 * 1024) throw new Error(path.basename(actual) + ' 超过单文件 15 MB 上限。');
      return { name: path.basename(actual), bytes: fs.readFileSync(actual), mime: '' };
    });
  });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', stopServer);
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
