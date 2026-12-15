'use strict';

const { spawn } = require('child_process');

// Commands are invoked without a shell, so argument text cannot be expanded
// into a second command. The list covers normal project inspection, editing,
// version-control, package, test and build workflows.
const ALLOWED_COMMANDS = new Set([
  'ls', 'find', 'rg', 'grep', 'cat', 'head', 'tail', 'sed', 'sort', 'wc',
  'git', 'npm', 'npx', 'pnpm', 'yarn', 'node', 'python', 'python3', 'pip', 'pip3',
  'make', 'cmake', 'cargo', 'go', 'java', 'javac', 'ruby', 'bundle',
  'mkdir', 'touch', 'cp', 'mv', 'rm', 'ln', 'chmod'
]);
const FORBIDDEN_COMMANDS = new Set(['sh', 'bash', 'zsh', 'fish', 'osascript', 'open', 'sudo', 'su', 'ssh', 'scp', 'curl', 'wget']);

function hasOutsidePath(value) {
  const text = String(value || '');
  return text.startsWith('/') || text.startsWith('~') || /(^|[\\/])\.\.([\\/]|$)/.test(text);
}

function normalizeCommandSpec(input) {
  if (!input || typeof input.command !== 'string') throw new Error('命令无效。');
  const command = input.command.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(command) || FORBIDDEN_COMMANDS.has(command) || !ALLOWED_COMMANDS.has(command)) {
    throw new Error('该命令不在桌面端允许范围内。请使用工作目录内的项目工具，不能启动 Shell 或系统应用。');
  }
  if (!Array.isArray(input.args) || input.args.length > 60) throw new Error('命令参数无效或过多。');
  const args = input.args.map(arg => {
    if (typeof arg !== 'string' || !arg || arg.length > 2000 || /[\0\r\n]/.test(arg)) throw new Error('命令参数无效。');
    if (hasOutsidePath(arg)) throw new Error('命令参数不能引用工作目录外的路径。');
    return arg;
  });
  return { command, args };
}

function displayCommand(spec) {
  return [spec.command].concat(spec.args.map(arg => /[\s"'\\]/.test(arg) ? JSON.stringify(arg) : arg)).join(' ');
}

function commandRisk(spec) {
  if (['rm', 'mv', 'cp', 'chmod', 'ln'].includes(spec.command)) return '会修改或删除工作目录中的文件。';
  if (['npm', 'npx', 'pnpm', 'yarn', 'pip', 'pip3', 'bundle'].includes(spec.command)) return '可能安装依赖、运行项目脚本或访问网络。';
  if (['node', 'python', 'python3', 'make', 'cmake', 'cargo', 'go', 'java', 'javac', 'ruby'].includes(spec.command)) return '可能运行项目代码、生成或修改工作目录中的文件。';
  if (spec.command === 'git') return '可能变更工作目录中的版本控制状态。';
  return '仅会在当前工作目录范围内执行。';
}

function executeWorkspaceCommand(root, spec, { signal, timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(spec.command, spec.args, { cwd: root, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let finished = false;
    const maxOutput = 160 * 1024;
    const append = (current, chunk) => (current + chunk.toString('utf8')).slice(-maxOutput);
    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(value);
    };
    const abort = () => { child.kill('SIGTERM'); finish(new Error('命令已取消。')); };
    const timer = setTimeout(() => { child.kill('SIGTERM'); finish(new Error('命令超过 120 秒仍未结束，已停止。')); }, timeoutMs);
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
    child.on('error', error => finish(new Error('无法启动命令：' + error.message)));
    child.on('close', code => finish(null, { command: displayCommand(spec), exitCode: code, stdout, stderr, truncated: Buffer.byteLength(stdout) >= maxOutput || Buffer.byteLength(stderr) >= maxOutput }));
  });
}

module.exports = { normalizeCommandSpec, displayCommand, commandRisk, executeWorkspaceCommand };
