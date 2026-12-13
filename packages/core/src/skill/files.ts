import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Skill } from './types.js';
import { getSkill } from './manager.js';

/** Maximum size of a single skill file that can be read or written as text. */
export const SKILL_FILE_MAX_BYTES = 2 * 1024 * 1024;

/** Hard cap on the number of entries returned by `listSkillFiles`. */
const SKILL_FILE_MAX_ENTRIES = 2000;

export interface SkillFileEntry {
  /** POSIX-style path relative to the skill directory, e.g. `scripts/run.sh`. */
  path: string;
  name: string;
  isDirectory: boolean;
  depth: number;
  size: number;
}

export interface SkillFileContent {
  /** POSIX-style path relative to the skill directory. */
  path: string;
  absolutePath: string;
  content: string;
  binary: boolean;
  size: number;
}

export interface SaveSkillFileResult {
  path: string;
  absolutePath: string;
  size: number;
  created: boolean;
}

/** Marker file that must only be edited through the validated content editor. */
const SKILL_MD = 'SKILL.md';

/**
 * Canonical skill directory, always derived from the workspace skills dir and
 * the skill row (never from raw user input), so writes stay inside the trusted
 * source.
 */
export function resolveSkillDir(skill: Skill, workspaceDir: string): string {
  if (
    !skill.name ||
    skill.name === '.' ||
    skill.name === '..' ||
    skill.name.includes('/') ||
    skill.name.includes('\\')
  ) {
    throw new Error(`Invalid skill name: "${skill.name}"`);
  }
  return path.join(workspaceDir, 'skills', skill.name);
}

function isProtectedPath(relPath: string): boolean {
  return relPath.toLowerCase() === SKILL_MD.toLowerCase();
}

/**
 * Normalize a user-supplied relative path and verify it resolves inside the
 * skill directory. Rejects absolute paths, `..` traversal, and symlinked
 * ancestors so a skill editor can never escape its own directory.
 */
function resolveInsideSkillDir(skillDir: string, relPath: string): string {
  const trimmed = relPath.replace(/\\/g, '/').trim();
  if (!trimmed) throw new Error('File path must not be empty');
  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:\//.test(trimmed)) {
    throw new Error('Absolute paths are not allowed');
  }

  const segments = trimmed.split('/');
  if (segments.some((s) => s === '..' || s === '.' || s === '')) {
    throw new Error(`Invalid file path: "${relPath}"`);
  }

  const skillRoot = path.resolve(skillDir);
  const target = path.resolve(skillRoot, ...segments);
  if (target !== skillRoot && !target.startsWith(skillRoot + path.sep)) {
    throw new Error(`Path escapes the skill directory: "${relPath}"`);
  }

  // Walk existing ancestors and reject symlinks: a symlinked subdirectory
  // could otherwise point anywhere on disk.
  let current = skillRoot;
  for (const segment of segments.slice(0, -1)) {
    current = path.join(current, segment);
    if (!fs.existsSync(current)) break;
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed inside skill directories: ${relPath}`);
    }
    if (!stat.isDirectory()) {
      throw new Error(`Not a directory: ${path.relative(skillRoot, current)}`);
    }
  }

  if (fs.existsSync(target)) {
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed inside skill directories: ${relPath}`);
    }
  }

  return target;
}

function toPosixAbsolute(relPath: string): string {
  return relPath.split(path.sep).join('/');
}

function requireSkill(db: Database.Database, skillId: string): Skill {
  const skill = getSkill(db, skillId);
  if (!skill) throw new Error(`Skill not found: ${skillId}`);
  return skill;
}

function isBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, 8000).includes(0);
}

function safeSize(absolutePath: string): number {
  try {
    return fs.statSync(absolutePath).size;
  } catch {
    return 0;
  }
}

/**
 * List every file and directory inside a skill, depth-first with directories
 * before files. Symlinks and `.DS_Store` are skipped.
 */
export function listSkillFiles(
  db: Database.Database,
  skillId: string,
  workspaceDir: string,
): SkillFileEntry[] {
  const skill = requireSkill(db, skillId);
  const skillDir = resolveSkillDir(skill, workspaceDir);
  if (!fs.existsSync(skillDir)) return [];

  const entries: SkillFileEntry[] = [];

  const walk = (dir: string, depth: number): void => {
    if (entries.length >= SKILL_FILE_MAX_ENTRIES) return;
    let dirents: fs.Dirent[];
    try {
      dirents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const dirs = dirents
      .filter((d) => d.isDirectory() && !d.isSymbolicLink())
      .sort((a, b) => a.name.localeCompare(b.name));
    const files = dirents
      .filter((d) => !d.isDirectory() && !d.isSymbolicLink() && d.name !== '.DS_Store')
      .sort((a, b) => a.name.localeCompare(b.name));

    // Pin the skill manifest to the very top of the tree.
    const skillMd = files.find((dirent) => dirent.name === SKILL_MD);
    if (skillMd) {
      entries.push({
        path: toPosixAbsolute(path.relative(skillDir, path.join(dir, skillMd.name))),
        name: skillMd.name,
        isDirectory: false,
        depth,
        size: safeSize(path.join(dir, skillMd.name)),
      });
    }

    for (const dirent of dirs) {
      const abs = path.join(dir, dirent.name);
      entries.push({
        path: toPosixAbsolute(path.relative(skillDir, abs)),
        name: dirent.name,
        isDirectory: true,
        depth,
        size: 0,
      });
      walk(abs, depth + 1);
      if (entries.length >= SKILL_FILE_MAX_ENTRIES) return;
    }

    for (const dirent of files) {
      if (dirent === skillMd) continue;
      const abs = path.join(dir, dirent.name);
      let size = 0;
      try {
        size = fs.statSync(abs).size;
      } catch {
        continue;
      }
      entries.push({
        path: toPosixAbsolute(path.relative(skillDir, abs)),
        name: dirent.name,
        isDirectory: false,
        depth,
        size,
      });
    }
  };

  walk(skillDir, 0);
  return entries;
}

/**
 * Read a text file from a skill. Returns `binary: true` (and empty content)
 * for binary files so the caller can show a read-only hint instead of mojibake.
 */
export function readSkillFile(
  db: Database.Database,
  skillId: string,
  relPath: string,
  workspaceDir: string,
): SkillFileContent {
  const skill = requireSkill(db, skillId);
  const skillDir = resolveSkillDir(skill, workspaceDir);
  const absolutePath = resolveInsideSkillDir(skillDir, relPath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`File not found: ${relPath}`);
  }
  const stat = fs.lstatSync(absolutePath);
  if (!stat.isFile()) {
    throw new Error(`Not a file: ${relPath}`);
  }
  if (stat.size > SKILL_FILE_MAX_BYTES) {
    throw new Error(`File is too large to edit (max ${SKILL_FILE_MAX_BYTES / 1024 / 1024} MB)`);
  }

  const buffer = fs.readFileSync(absolutePath);
  const binary = isBinary(buffer);
  return {
    path: toPosixAbsolute(path.relative(skillDir, absolutePath)),
    absolutePath,
    content: binary ? '' : buffer.toString('utf-8'),
    binary,
    size: stat.size,
  };
}

/**
 * Create or overwrite a skill file. Parent directories are created on demand.
 * SKILL.md is rejected: it must go through `saveSkillContent` so frontmatter
 * validation and DB description sync are not bypassed.
 */
export function writeSkillFile(
  db: Database.Database,
  skillId: string,
  relPath: string,
  content: string,
  workspaceDir: string,
): SaveSkillFileResult {
  const skill = requireSkill(db, skillId);
  const skillDir = resolveSkillDir(skill, workspaceDir);
  const absolutePath = resolveInsideSkillDir(skillDir, relPath);
  const normalizedRel = toPosixAbsolute(path.relative(skillDir, absolutePath));

  if (isProtectedPath(normalizedRel)) {
    throw new Error('SKILL.md must be edited through the skill content editor');
  }

  const size = Buffer.byteLength(content, 'utf-8');
  if (size > SKILL_FILE_MAX_BYTES) {
    throw new Error(`File is too large to save (max ${SKILL_FILE_MAX_BYTES / 1024 / 1024} MB)`);
  }

  if (!fs.existsSync(skillDir)) {
    throw new Error(`Skill directory not found: ${skillDir}`);
  }
  if (fs.existsSync(absolutePath) && !fs.lstatSync(absolutePath).isFile()) {
    throw new Error(`Not a file: ${relPath}`);
  }

  const created = !fs.existsSync(absolutePath);
  const parentDir = path.dirname(absolutePath);
  fs.mkdirSync(parentDir, { recursive: true });

  const tmpPath = path.join(parentDir, `.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, absolutePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }

  return { path: normalizedRel, absolutePath, size, created };
}

/**
 * Delete a skill file. Empty directories may also be removed; non-empty
 * directories are rejected to avoid accidental recursive deletion. SKILL.md
 * cannot be deleted here.
 */
export function deleteSkillFile(
  db: Database.Database,
  skillId: string,
  relPath: string,
  workspaceDir: string,
): boolean {
  const skill = requireSkill(db, skillId);
  const skillDir = resolveSkillDir(skill, workspaceDir);
  const absolutePath = resolveInsideSkillDir(skillDir, relPath);

  if (isProtectedPath(relPath)) {
    throw new Error('SKILL.md cannot be deleted through the file manager');
  }
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`File not found: ${relPath}`);
  }

  const stat = fs.lstatSync(absolutePath);
  if (stat.isDirectory()) {
    fs.rmdirSync(absolutePath);
  } else {
    fs.unlinkSync(absolutePath);
  }
  return true;
}
