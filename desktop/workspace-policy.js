'use strict';

const fs = require('fs');
const path = require('path');

function normalizeRoot(root) {
  if (!root || typeof root !== 'string') throw new Error('请先选择工作目录。');
  const resolved = fs.realpathSync(root);
  if (!fs.statSync(resolved).isDirectory()) throw new Error('工作目录不可用。');
  return resolved;
}

function resolveInWorkspace(root, relativePath = '') {
  const base = normalizeRoot(root);
  if (path.isAbsolute(relativePath)) throw new Error('只能使用工作目录内的相对路径。');
  const target = path.resolve(base, relativePath || '.');
  if (target !== base && !target.startsWith(base + path.sep)) throw new Error('操作被拒绝：路径不在工作目录内。');
  return target;
}

function assertExistingInWorkspace(root, relativePath) {
  const target = resolveInWorkspace(root, relativePath);
  const actual = fs.realpathSync(target);
  const base = normalizeRoot(root);
  if (actual !== base && !actual.startsWith(base + path.sep)) throw new Error('操作被拒绝：符号链接指向工作目录外。');
  return actual;
}

module.exports = { normalizeRoot, resolveInWorkspace, assertExistingInWorkspace };
