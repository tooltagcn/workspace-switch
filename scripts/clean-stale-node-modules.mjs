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

/**
 * 旧布局或跨平台 shim 可能在 .bin 下留下普通文件（如 shell / cmd / ps1 包装脚本），
 * 里面写死了指向已被移除的本地 node_modules/<pkg> 的路径。这里解析这些目标路径，
 * 若脚本中引用的本地目标全部不存在则视为失效 shim 并清理。
 */
function isStaleBinShim(file, binDir) {
  let content;
  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return false;
  }
  if (!content || content.includes('\0')) return false;

  const candidates = new Set();
  // POSIX shell shim：$basedir/../pkg/... 或 ./../pkg/...
  const relativePathRe = /(?:\.\.\/|\.\.\\)[A-Za-z0-9_@.\-/\\]+/g;
  for (const match of content.matchAll(relativePathRe)) {
    candidates.add(path.resolve(binDir, match[0].replace(/\\/g, '/')));
  }
  // Windows cmd / ps1 shim：%~dp0\..\pkg\... 已包含在 relativePathRe 中；这里再解析绝对路径
  const absolutePathRe = /(?:\/(?:[^\s"'`()/]+\/)*node_modules\/[^\s"'`()]+)/g;
  for (const match of content.matchAll(absolutePathRe)) {
    candidates.add(match[0]);
  }

  if (candidates.size === 0) return false;
  for (const candidate of candidates) {
    try {
      fs.statSync(candidate);
      return false;
    } catch {
      // 候选目标不存在，继续检查其他候选路径
    }
  }
  return true;
}

function scanNodeModulesDir(dir, depth = 0) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }

  let removed = 0;
  const isBinDir = depth >= 1 && path.basename(dir) === '.bin';
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (isBrokenSymlink(target)) {
      removeSymlink(target);
      removed++;
      continue;
    }
    if (isBinDir && entry.isFile() && isStaleBinShim(target, dir)) {
      try {
        fs.unlinkSync(target);
        removed++;
      } catch {
        // 忽略删除失败
      }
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
  console.log(`[clean-stale-node-modules] 已清理 ${removed} 个失效的 node_modules 入口`);
}
