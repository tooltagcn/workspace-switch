import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { GitHubUrlProvider } from '../skill/discovery/github-url.js';

describe('GitHubUrlProvider.search', () => {
  const provider = new GitHubUrlProvider();

  it('returns the repository as a single result for a repo URL', async () => {
    expect(await provider.search('https://github.com/user/repo')).toEqual([
      { name: 'repo', description: 'user/repo', source: 'https://github.com/user/repo' },
    ]);
  });

  it('returns the skill folder for a folder URL', async () => {
    const [result] = await provider.search(
      'https://github.com/tooltagcn/tooltag-skills/tree/main/skills/tooltag-cli',
    );
    expect(result.name).toBe('tooltag-cli');
    expect(result.description).toBe('tooltagcn/tooltag-skills › skills/tooltag-cli (main)');
    expect(result.source).toBe(
      'https://github.com/tooltagcn/tooltag-skills/tree/main/skills/tooltag-cli',
    );
  });

  it('supports the owner/repo shorthand', async () => {
    const [result] = await provider.search('user/repo');
    expect(result.name).toBe('repo');
    expect(result.source).toBe('https://github.com/user/repo.git');
  });

  it('ignores invalid input', async () => {
    expect(await provider.search('not a repository')).toEqual([]);
  });
});

describe('GitHubUrlProvider.install', () => {
  let tmpDir: string;

  afterEach(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  async function createRepoWithNestedSkill(): Promise<{ bareRepo: string; skillsDir: string }> {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-github-provider-'));
    const skillsDir = path.join(tmpDir, 'skills');
    const workDir = path.join(tmpDir, 'work');
    const bareRepo = path.join(tmpDir, 'bare-repo');
    const { execFile: execFileCb } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execLocal = promisify(execFileCb);

    fs.mkdirSync(workDir);
    await execLocal('git', ['init', '-b', 'main', workDir]);
    await execLocal('git', ['-C', workDir, 'config', 'user.email', 'test@test.com']);
    await execLocal('git', ['-C', workDir, 'config', 'user.name', 'Test']);
    fs.writeFileSync(path.join(workDir, 'README.md'), '# Multi-skill repo');
    const skillDir = path.join(workDir, 'skills', 'alpha');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# alpha');
    await execLocal('git', ['-C', workDir, 'add', '.']);
    await execLocal('git', ['-C', workDir, 'commit', '-m', 'init']);
    await execLocal('git', ['clone', '--bare', workDir, bareRepo]);

    return { bareRepo, skillsDir };
  }

  it('rejects a repository root without SKILL.md and removes the checkout', async () => {
    const { bareRepo, skillsDir } = await createRepoWithNestedSkill();
    const provider = new GitHubUrlProvider();

    await expect(provider.install('mono', bareRepo, skillsDir)).rejects.toThrow(
      'no SKILL.md at the repository root',
    );
    expect(fs.existsSync(path.join(skillsDir, 'mono'))).toBe(false);
  }, 20000);
});
