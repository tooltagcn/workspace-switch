/**
 * 清理 node_modules 中的悬空软链接。
 *
 * 项目从 pnpm 默认的 isolated 布局切换为 hoisted 布局后，旧布局残留的
 * packages/<pkg>/node_modules/<dep> 与 .bin/* 软链接可能仍指向已被移除的
 * .pnpm store，导致 concurrently 等命令报 MODULE_NOT_FOUND。
 *
 * 这里只删除目标不存在的软链接，可在 postinstall 与开发脚本中安全重复执行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isRealDirectory(target) {
  try {
    const stat = fs.lstatSync(target);
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch {
    return false;
  }
}

function collectNodeModulesDirs() {
  const dirs = [];
  const rootNodeModules = path.join(root, 'node_modules');
  if (isRealDirectory(rootNodeModules)) dirs.push(rootNodeModules);

  const packagesDir = path.join(root, 'packages');
  // 不跟随软链接，避免扫描到项目目录之外
  if (isRealDirectory(packagesDir)) {
    for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const nodeModulesDir = path.join(packagesDir, entry.name, 'node_modules');
      if (isRealDirectory(nodeModulesDir)) dirs.push(nodeModulesDir);
    }
  }
  return dirs;
}

function isBrokenSymlink(target) {
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch {
    return false;
  }
  if (!stat.isSymbolicLink()) return false;
  try {
    // 跟随链接，目标存在则保留
    fs.statSync(target);
    return false;
  } catch {
    return true;
  }
}

function removeSymlink(target) {
  try {
    fs.unlinkSync(target);
  } catch {
    // Windows 上的目录 junction / 目录软链接需要用 rmdir 移除
    try {
      fs.rmdirSync(target);
    } catch {
      // 忽略并发删除等情况
    }
  }
}

function scanNodeModulesDir(dir, depth = 0) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (isBrokenSymlink(target)) {
      removeSymlink(target);
      removed++;
      continue;
    }
    // 只检查 .bin 与 @scope 这一层，不深入真实包目录，避免扫描整个 node_modules
    if (depth === 0 && entry.isDirectory()) {
      if (entry.name === '.bin' || entry.name.startsWith('@')) {
        removed += scanNodeModulesDir(target, depth + 1);
      }
    }
  }
  return removed;
}

let removed = 0;
for (const dir of collectNodeModulesDirs()) {
  removed += scanNodeModulesDir(dir);
}

if (removed > 0) {
  console.log(`[clean-stale-node-modules] 已清理 ${removed} 个悬空软链接`);
}
