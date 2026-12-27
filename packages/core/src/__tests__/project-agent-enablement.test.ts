import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { migrate } from '../db/migrate.js';
import { initBuiltinAgents } from '../agent/init-builtins.js';
import { createAgent } from '../agent/registry.js';
import { createProject } from '../project/manager.js';
import { getEnabledAgentsForProject, detectProjectAgents } from '../project/agent-enablement.js';

describe('Project agent auto-detection', () => {
  let db: Database.Database;
  let tmpHome: string;
  let projectPath: string;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    migrate(db);
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-project-agents-'));
    projectPath = path.join(tmpHome, 'my-app');
    fs.mkdirSync(projectPath);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('enables only agents whose config directory exists in the project', () => {
    initBuiltinAgents(db, tmpHome);
    fs.mkdirSync(path.join(projectPath, '.claude'));

    const project = createProject(db, { path: projectPath });
    const agents = getEnabledAgentsForProject(db, project.id);

    expect(agents.find((a) => a.agentName === 'Claude Code')!.enabled).toBe(true);
    expect(agents.find((a) => a.agentName === 'Cursor')!.enabled).toBe(false);
  });

  it('detects agents via template candidate directory names (e.g. Codex .codex)', () => {
    initBuiltinAgents(db, tmpHome);
    fs.mkdirSync(path.join(projectPath, '.codex'));

    const project = createProject(db, { path: projectPath });
    const agents = getEnabledAgentsForProject(db, project.id);

    expect(agents.find((a) => a.agentName === 'Codex')!.enabled).toBe(true);
  });

  it('detects nested candidate dirs (e.g. OpenCode .opencode)', () => {
    initBuiltinAgents(db, tmpHome);
    fs.mkdirSync(path.join(projectPath, '.opencode'));

    const project = createProject(db, { path: projectPath });
    const agents = getEnabledAgentsForProject(db, project.id);

    expect(agents.find((a) => a.agentName === 'OpenCode')!.enabled).toBe(true);
  });

  it('detects custom (non-template) agents by config dir name', () => {
    initBuiltinAgents(db, tmpHome);
    createAgent(db, { id: 'custom-iflow', name: 'iflow', configDirName: '.iflow' });
    fs.mkdirSync(path.join(projectPath, '.iflow'));

    const project = createProject(db, { path: projectPath });
    const agents = getEnabledAgentsForProject(db, project.id);

    expect(agents.find((a) => a.agentId === 'custom-iflow')!.enabled).toBe(true);
  });

  it('detectProjectAgents returns present agent ids', () => {
    initBuiltinAgents(db, tmpHome);
    fs.mkdirSync(path.join(projectPath, '.claude'));
    fs.mkdirSync(path.join(projectPath, '.cursor'));

    const detected = detectProjectAgents(db, projectPath);
    expect(detected).toContain('claude-code');
    expect(detected).toContain('cursor');
    expect(detected).not.toContain('codex');
  });
});
