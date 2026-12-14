import fs from 'node:fs';
import path from 'node:path';
import type { SkillProvider, SkillSearchResult } from './types.js';
import { importSkillFromGit, normalizeGitUrl, parseGitHubUrl, parseGitSource } from '../import.js';

function lastSegment(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? '';
}

export class GitHubUrlProvider implements SkillProvider {
  readonly id = 'github-url';
  readonly name = 'GitHub URL';
  readonly description =
    'Install a skill from a GitHub repository, or from a specific skill folder inside a multi-skill repository';
  readonly inputPlaceholder = 'GitHub URL (e.g. owner/repo or .../tree/main/skills/my-skill)';

  async search(query: string): Promise<SkillSearchResult[]> {
    const parsed = parseGitHubUrl(query);
    if (!parsed) return [];

    const name = parsed.subdir ? lastSegment(parsed.subdir) : parsed.repo;
    const repoLabel = `${parsed.owner}/${parsed.repo}`;
    const description = parsed.subdir
      ? `${repoLabel} › ${parsed.subdir}${parsed.ref ? ` (${parsed.ref})` : ''}`
      : repoLabel;

    return [
      {
        name,
        description,
        source: query.trim().startsWith('http') ? query.trim() : normalizeGitUrl(query.trim()),
      },
    ];
  }

  async install(name: string, source: string, skillsDir: string) {
    const result = await importSkillFromGit(source, name, { skillsDir });

    if (!fs.existsSync(path.join(result.dir, 'SKILL.md'))) {
      fs.rmSync(result.dir, { recursive: true, force: true });
      const parsed = parseGitSource(source);
      throw new Error(
        parsed.subdir
          ? `The folder "${parsed.subdir}" inside ${parsed.gitUrl} has no SKILL.md and is not a skill.`
          : `${parsed.gitUrl} has no SKILL.md at the repository root. If this repository contains multiple skills, ` +
              'paste the URL of a specific skill folder instead, e.g. https://github.com/owner/repo/tree/main/skills/my-skill',
      );
    }

    return result;
  }
}
