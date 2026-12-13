import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { migrate } from '../db/migrate.js';
import { createSkill } from '../skill/manager.js';
import {
  SKILL_FILE_MAX_BYTES,
  listSkillFiles,
  readSkillFile,
  writeSkillFile,
  deleteSkillFile,
  resolveSkillDir,
} from '../skill/files.js';

const SKILL_MD_CONTENT = `---
name: my-skill
description: A skill that does useful things
---

# my-skill
`;

describe('skill files', () => {
  let tmpDir: string;
  let workspaceDir: string;
  let skillDir: string;
  let db: Database.Database;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-files-'));
    workspaceDir = path.join(tmpDir, 'ws');
    skillDir = path.join(workspaceDir, 'skills', 'my-skill');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), SKILL_MD_CONTENT, 'utf-8');
    db = new Database(path.join(tmpDir, 'test.db'));
    migrate(db);
  });

  afterEach(() => {
    db.close();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  function seedSkill() {
    return createSkill(db, { name: 'my-skill', sourcePath: skillDir });
  }

  describe('resolveSkillDir', () => {
    it('rejects names that could escape the skills directory', () => {
      expect(() =>
        resolveSkillDir(
          {
            id: 'x',
            name: '../evil',
            description: null,
            sourcePath: null,
            tags: [],
            createdAt: '',
            updatedAt: '',
          },
          workspaceDir,
        ),
      ).toThrow('Invalid skill name');
    });
  });

  describe('listSkillFiles', () => {
    it('lists files and directories depth-first with depth metadata', () => {
      fs.mkdirSync(path.join(skillDir, 'scripts'));
      fs.writeFileSync(path.join(skillDir, 'scripts', 'run.sh'), 'echo hi\n');
      fs.mkdirSync(path.join(skillDir, 'references'));
      fs.writeFileSync(path.join(skillDir, 'references', 'guide.md'), '# Guide\n');

      const skill = seedSkill();
      const files = listSkillFiles(db, skill.id, workspaceDir);

      expect(files.map((f) => f.path)).toEqual([
        'SKILL.md',
        'references',
        'references/guide.md',
        'scripts',
        'scripts/run.sh',
      ]);

      const guide = files.find((f) => f.path === 'references/guide.md')!;
      expect(guide).toMatchObject({ name: 'guide.md', isDirectory: false, depth: 1 });
      expect(guide.size).toBe(Buffer.byteLength('# Guide\n'));

      const scripts = files.find((f) => f.path === 'scripts')!;
      expect(scripts).toMatchObject({ isDirectory: true, depth: 0 });
    });

    it('returns an empty list when the skill directory is missing', () => {
      const skill = seedSkill();
      fs.rmSync(skillDir, { recursive: true, force: true });
      expect(listSkillFiles(db, skill.id, workspaceDir)).toEqual([]);
    });

    it('skips symlinks', () => {
      const outside = path.join(tmpDir, 'outside');
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      fs.symlinkSync(outside, path.join(skillDir, 'linked'));

      const skill = seedSkill();
      const files = listSkillFiles(db, skill.id, workspaceDir);
      expect(files.map((f) => f.path)).toEqual(['SKILL.md']);
    });

    it('throws for an unknown skill id', () => {
      expect(() => listSkillFiles(db, 'nope', workspaceDir)).toThrow('Skill not found');
    });
  });

  describe('readSkillFile', () => {
    it('reads a text file inside the skill directory', () => {
      fs.mkdirSync(path.join(skillDir, 'references'));
      fs.writeFileSync(path.join(skillDir, 'references', 'guide.md'), '# Guide\n');

      const skill = seedSkill();
      const result = readSkillFile(db, skill.id, 'references/guide.md', workspaceDir);

      expect(result.content).toBe('# Guide\n');
      expect(result.binary).toBe(false);
      expect(result.path).toBe('references/guide.md');
      expect(result.absolutePath).toBe(path.join(skillDir, 'references', 'guide.md'));
    });

    it('flags binary files instead of decoding them', () => {
      fs.writeFileSync(path.join(skillDir, 'logo.bin'), Buffer.from([0x89, 0x50, 0x00, 0x01]));

      const skill = seedSkill();
      const result = readSkillFile(db, skill.id, 'logo.bin', workspaceDir);

      expect(result.binary).toBe(true);
      expect(result.content).toBe('');
    });

    it('rejects path traversal and absolute paths', () => {
      const skill = seedSkill();
      fs.writeFileSync(path.join(workspaceDir, 'secret.txt'), 'secret');

      expect(() => readSkillFile(db, skill.id, '../secret.txt', workspaceDir)).toThrow(
        'Invalid file path',
      );
      expect(() => readSkillFile(db, skill.id, 'scripts/../../secret.txt', workspaceDir)).toThrow(
        'Invalid file path',
      );
      expect(() => readSkillFile(db, skill.id, path.join(workspaceDir, 'secret.txt'), workspaceDir)).toThrow(
        'Absolute paths are not allowed',
      );
    });

    it('rejects reading through a symlinked directory', () => {
      const outside = path.join(tmpDir, 'outside');
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      fs.symlinkSync(outside, path.join(skillDir, 'linked'));

      const skill = seedSkill();
      expect(() => readSkillFile(db, skill.id, 'linked/secret.txt', workspaceDir)).toThrow(
        'Symbolic links are not allowed',
      );
    });

    it('rejects files over the size limit', () => {
      fs.writeFileSync(
        path.join(skillDir, 'big.txt'),
        Buffer.alloc(SKILL_FILE_MAX_BYTES + 1, 0x61),
      );

      const skill = seedSkill();
      expect(() => readSkillFile(db, skill.id, 'big.txt', workspaceDir)).toThrow('too large');
    });

    it('rejects directories', () => {
      fs.mkdirSync(path.join(skillDir, 'scripts'));
      const skill = seedSkill();
      expect(() => readSkillFile(db, skill.id, 'scripts', workspaceDir)).toThrow('Not a file');
    });
  });

  describe('writeSkillFile', () => {
    it('creates parent directories and reports created on first write', () => {
      const skill = seedSkill();
      const first = writeSkillFile(db, skill.id, 'scripts/deploy/run.sh', '#!/bin/sh\n', workspaceDir);

      expect(first.created).toBe(true);
      expect(fs.readFileSync(path.join(skillDir, 'scripts', 'deploy', 'run.sh'), 'utf-8')).toBe(
        '#!/bin/sh\n',
      );

      const second = writeSkillFile(db, skill.id, 'scripts/deploy/run.sh', '#!/bin/bash\n', workspaceDir);
      expect(second.created).toBe(false);
      expect(fs.readFileSync(path.join(skillDir, 'scripts', 'deploy', 'run.sh'), 'utf-8')).toBe(
        '#!/bin/bash\n',
      );
    });

    it('refuses to write SKILL.md', () => {
      const skill = seedSkill();
      expect(() => writeSkillFile(db, skill.id, 'SKILL.md', 'x', workspaceDir)).toThrow(
        'SKILL.md must be edited through the skill content editor',
      );
      expect(() => writeSkillFile(db, skill.id, 'skill.md', 'x', workspaceDir)).toThrow(
        'SKILL.md must be edited through the skill content editor',
      );
    });

    it('rejects traversal, absolute paths, and symlinked ancestors', () => {
      const skill = seedSkill();
      expect(() => writeSkillFile(db, skill.id, '../evil.txt', 'x', workspaceDir)).toThrow(
        'Invalid file path',
      );
      expect(() =>
        writeSkillFile(db, skill.id, path.join(tmpDir, 'evil.txt'), 'x', workspaceDir),
      ).toThrow('Absolute paths are not allowed');

      const outside = path.join(tmpDir, 'outside');
      fs.mkdirSync(outside);
      fs.symlinkSync(outside, path.join(skillDir, 'linked'));
      expect(() => writeSkillFile(db, skill.id, 'linked/evil.txt', 'x', workspaceDir)).toThrow(
        'Symbolic links are not allowed',
      );
      expect(fs.existsSync(path.join(outside, 'evil.txt'))).toBe(false);
    });

    it('rejects content over the size limit', () => {
      const skill = seedSkill();
      expect(() =>
        writeSkillFile(db, skill.id, 'big.txt', 'a'.repeat(SKILL_FILE_MAX_BYTES + 1), workspaceDir),
      ).toThrow('too large');
    });
  });

  describe('deleteSkillFile', () => {
    it('deletes a file and then an empty directory', () => {
      fs.mkdirSync(path.join(skillDir, 'scripts'));
      fs.writeFileSync(path.join(skillDir, 'scripts', 'run.sh'), 'echo hi\n');
      const skill = seedSkill();

      expect(deleteSkillFile(db, skill.id, 'scripts/run.sh', workspaceDir)).toBe(true);
      expect(fs.existsSync(path.join(skillDir, 'scripts', 'run.sh'))).toBe(false);

      expect(deleteSkillFile(db, skill.id, 'scripts', workspaceDir)).toBe(true);
      expect(fs.existsSync(path.join(skillDir, 'scripts'))).toBe(false);
    });

    it('refuses to delete a non-empty directory', () => {
      fs.mkdirSync(path.join(skillDir, 'scripts'));
      fs.writeFileSync(path.join(skillDir, 'scripts', 'run.sh'), 'echo hi\n');
      const skill = seedSkill();

      expect(() => deleteSkillFile(db, skill.id, 'scripts', workspaceDir)).toThrow();
      expect(fs.existsSync(path.join(skillDir, 'scripts', 'run.sh'))).toBe(true);
    });

    it('refuses to delete SKILL.md', () => {
      const skill = seedSkill();
      expect(() => deleteSkillFile(db, skill.id, 'SKILL.md', workspaceDir)).toThrow(
        'SKILL.md cannot be deleted',
      );
    });

    it('throws when the file does not exist', () => {
      const skill = seedSkill();
      expect(() => deleteSkillFile(db, skill.id, 'missing.txt', workspaceDir)).toThrow(
        'File not found',
      );
    });
  });
});
