import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const GIT_CLONE_TIMEOUT_MS = 120_000;

export type OnDuplicate = 'error' | 'overwrite' | 'rename';

export interface ImportOptions {
  skillsDir: string;
  onDuplicate?: OnDuplicate;
  /** Branch, tag or commit to check out (defaults to the remote HEAD). */
  ref?: string;
  /** Sub-directory inside the repository that contains the skill. */
  subdir?: string;
}

export interface ImportResult {
  name: string;
  dir: string;
  strategy: 'created' | 'overwritten' | 'renamed';
}

/** A GitHub repository, optionally pointing at a folder/branch inside it. */
export interface GitHubPath {
  owner: string;
  repo: string;
  ref?: string;
  subdir?: string;
}

/** A git repository URL plus the optional branch and sub-directory to import. */
export interface GitSource {
  gitUrl: string;
  ref?: string;
  subdir?: string;
}

function ensureUniqueName(skillsDir: string, baseName: string): string {
  let candidate = baseName;
  let counter = 1;
  while (fs.existsSync(path.join(skillsDir, candidate))) {
    candidate = `${baseName}-${counter}`;
    counter++;
  }
  return candidate;
}

function copyDirSync(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      throw new Error(`Symbolic links not allowed in skill import: ${entry.name}`);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function moveDirSync(src: string, dest: string): void {
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.cpSync(src, dest, { recursive: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

function handleDuplicate(
  skillsDir: string,
  name: string,
  onDuplicate: OnDuplicate,
): { finalName: string; strategy: ImportResult['strategy'] } {
  const target = path.join(skillsDir, name);
  if (!fs.existsSync(target)) {
    return { finalName: name, strategy: 'created' };
  }

  switch (onDuplicate) {
    case 'error':
      throw new Error(`Skill "${name}" already exists in ${skillsDir}`);
    case 'overwrite':
      fs.rmSync(target, { recursive: true, force: true });
      return { finalName: name, strategy: 'overwritten' };
    case 'rename': {
      const newName = ensureUniqueName(skillsDir, name);
      return { finalName: newName, strategy: 'renamed' };
    }
  }
}

function sanitizeRef(raw: string | undefined, source: string): string | undefined {
  if (!raw) return undefined;
  // Keep refs argument-safe: they are passed to `git clone --branch`.
  if (!/^[\w./-]+$/.test(raw) || raw.startsWith('-')) {
    throw new Error(`Invalid branch/tag name in URL: ${raw} (${source})`);
  }
  return raw;
}

function sanitizeSubdir(raw: string | undefined, source: string): string | undefined {
  if (!raw) return undefined;
  const segments = raw.split('/').filter((segment) => segment.length > 0 && segment !== '.');
  if (segments.length === 0) return undefined;
  if (segments.some((segment) => segment === '..' || segment.includes('\\'))) {
    throw new Error(`Invalid skill path in URL: ${raw} (${source})`);
  }
  return segments.join('/');
}

/**
 * Parse a GitHub repository URL, including "copy link" URLs that point at a
 * folder or file inside the repository:
 *
 * - `https://github.com/owner/repo`
 * - `https://github.com/owner/repo/tree/main/skills/my-skill`
 * - `https://github.com/owner/repo/blob/main/skills/my-skill/SKILL.md`
 * - `owner/repo`
 */
export function parseGitHubUrl(input: string): GitHubPath | null {
  // Drop query/hash suffixes (`?ref_type=heads`, `#L10`) and trailing slashes.
  const trimmed = input
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/(tree|blob)\/(.+))?$/i,
  );
  if (!urlMatch) {
    const shortMatch = trimmed.match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
    if (!shortMatch) return null;
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }

  const [, owner, repo, kind, rest] = urlMatch;
  if (!kind) return { owner, repo };

  const segments = (rest ?? '').split('/').filter(Boolean);
  const ref = sanitizeRef(segments.shift(), trimmed);
  // A `blob` URL addresses a file, so the skill lives in its parent directory.
  const pathSegments = kind.toLowerCase() === 'blob' ? segments.slice(0, -1) : segments;

  return {
    owner,
    repo,
    ref,
    subdir: sanitizeSubdir(pathSegments.join('/'), trimmed),
  };
}

/**
 * Normalise any git source into a clone URL plus optional ref/subdir.
 * A plain GitHub URL keeps pointing at the repository root.
 */
export function parseGitSource(source: string): GitSource {
  const trimmed = source.trim();
  const github = parseGitHubUrl(trimmed);
  if (github) {
    return {
      gitUrl: `https://github.com/${github.owner}/${github.repo}.git`,
      ref: github.ref,
      subdir: github.subdir,
    };
  }
  return { gitUrl: normalizeGitUrl(trimmed) };
}

export function importSkillFromLocal(
  sourcePath: string,
  name: string,
  options: ImportOptions,
): ImportResult {
  const { skillsDir, onDuplicate = 'error' } = options;
  const resolvedSource = path.resolve(sourcePath);

  if (!fs.existsSync(resolvedSource) || !fs.statSync(resolvedSource).isDirectory()) {
    throw new Error(`Source path is not a valid directory: ${resolvedSource}`);
  }

  fs.mkdirSync(skillsDir, { recursive: true });
  const { finalName, strategy } = handleDuplicate(skillsDir, name, onDuplicate);
  const destDir = path.join(skillsDir, finalName);

  copyDirSync(resolvedSource, destDir);

  return { name: finalName, dir: destDir, strategy };
}

export function normalizeGitUrl(source: string): string {
  if (/^[\w.-]+\/[\w.-]+\.git$/.test(source)) {
    return `https://github.com/${source}`;
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(source)) {
    return `https://github.com/${source}.git`;
  }
  return source;
}

interface CheckoutTarget {
  url: string;
  ref?: string;
  subdir?: string;
}

/**
 * A `/tree/` URL does not delimit the branch name, so `tree/feature/x/skills/foo`
 * is first tried as ref=`feature`. If that ref does not exist, longer candidates
 * (`feature/x`, ...) are retried.
 */
function buildCheckoutTargets(source: GitSource, options: ImportOptions): CheckoutTarget[] {
  const base: CheckoutTarget = {
    url: source.gitUrl,
    ref: options.ref ? sanitizeRef(options.ref, source.gitUrl) : source.ref,
    subdir: options.subdir ? sanitizeSubdir(options.subdir, source.gitUrl) : source.subdir,
  };
  const targets = [base];

  if (base.ref && base.subdir) {
    const segments = base.subdir.split('/');
    for (let i = 1; i < segments.length; i += 1) {
      targets.push({
        url: base.url,
        ref: `${base.ref}/${segments.slice(0, i).join('/')}`,
        subdir: segments.slice(i).join('/'),
      });
    }
  }

  return targets;
}

function isMissingRefError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /Remote branch .* not found|couldn't find remote ref|not our ref/i.test(message);
}

async function cloneRepo(url: string, ref: string | undefined, destDir: string): Promise<void> {
  const args = ['clone', '--depth', '1'];
  if (ref) args.push('--branch', ref);
  args.push(url, destDir);
  await execFileAsync('git', args, { timeout: GIT_CLONE_TIMEOUT_MS });
}

async function checkoutSkill(
  target: CheckoutTarget,
  stagingDir: string,
  destDir: string,
): Promise<void> {
  if (!target.subdir) {
    await cloneRepo(target.url, target.ref, destDir);
    fs.rmSync(path.join(destDir, '.git'), { recursive: true, force: true });
    return;
  }

  await cloneRepo(target.url, target.ref, stagingDir);
  const skillSourceDir = path.join(stagingDir, target.subdir);
  if (!fs.existsSync(skillSourceDir) || !fs.statSync(skillSourceDir).isDirectory()) {
    throw new Error(`Skill path "${target.subdir}" not found in ${target.url}`);
  }
  // Move only the skill folder into the skills directory; the rest of the
  // repository (other skills, repo metadata, .git) stays in staging and is removed.
  moveDirSync(skillSourceDir, destDir);
}

export async function importSkillFromGit(
  source: string,
  name: string,
  options: ImportOptions,
): Promise<ImportResult> {
  const { skillsDir, onDuplicate = 'error' } = options;
  const parsed = parseGitSource(source);
  const targets = buildCheckoutTargets(parsed, options);

  fs.mkdirSync(skillsDir, { recursive: true });
  const { finalName, strategy } = handleDuplicate(skillsDir, name, onDuplicate);
  const destDir = path.join(skillsDir, finalName);
  // Clone into an isolated staging directory: only the requested skill folder
  // ends up in skillsDir, everything else is discarded with the staging dir.
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-skill-git-'));

  try {
    let lastError: unknown;
    for (const target of targets) {
      try {
        await checkoutSkill(target, stagingDir, destDir);
        lastError = undefined;
        break;
      } catch (error) {
        lastError = error;
        fs.rmSync(destDir, { recursive: true, force: true });
        fs.rmSync(stagingDir, { recursive: true, force: true });
        fs.mkdirSync(stagingDir, { recursive: true });
        if (!(target.ref && isMissingRefError(error))) break;
      }
    }
    if (lastError) throw lastError;
  } catch (error) {
    fs.rmSync(destDir, { recursive: true, force: true });
    throw error;
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }

  return { name: finalName, dir: destDir, strategy };
}
