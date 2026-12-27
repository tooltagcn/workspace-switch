import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectAgentEnablement } from './types.js';
import { resolveTemplateForAgent } from '../agent/template-loader.js';
import { resolveCandidateDirNames } from '../agent/expand-paths.js';

interface ProjectAgentCandidate {
  id: string;
  config_dir_name: string;
  template_id: string | null;
}

function getProjectConfigDirNames(agent: ProjectAgentCandidate): string[] {
  const dirNames = new Set<string>([agent.config_dir_name]);
  const template = resolveTemplateForAgent({
    templateId: agent.template_id,
    configDirName: agent.config_dir_name,
  });
  if (template) {
    for (const dirName of resolveCandidateDirNames(template)) {
      dirNames.add(dirName);
    }
  }
  return [...dirNames].filter(Boolean);
}

export function isAgentPresentInProject(projectPath: string, agent: ProjectAgentCandidate): boolean {
  return getProjectConfigDirNames(agent).some((dirName) =>
    fs.existsSync(path.join(projectPath, dirName)),
  );
}

export function detectProjectAgents(
  db: Database.Database,
  projectPath: string,
): string[] {
  const agents = db
    .prepare('SELECT id, config_dir_name, template_id FROM agent WHERE enabled = 1')
    .all() as ProjectAgentCandidate[];

  return agents
    .filter((agent) => isAgentPresentInProject(projectPath, agent))
    .map((agent) => agent.id);
}

export function initializeProjectAgents(db: Database.Database, projectId: string, projectPath: string): void {
  const agents = db
    .prepare('SELECT id, config_dir_name, template_id FROM agent WHERE enabled = 1')
    .all() as ProjectAgentCandidate[];

  const insert = db.prepare(
    `INSERT OR IGNORE INTO project_agent (project_id, agent_id, enabled)
     VALUES (?, ?, ?)`,
  );

  for (const agent of agents) {
    const agentDirExists = isAgentPresentInProject(projectPath, agent);
    insert.run(projectId, agent.id, agentDirExists ? 1 : 0);
  }
}

export function getEnabledAgentsForProject(db: Database.Database, projectId: string): ProjectAgentEnablement[] {
  const rows = db.prepare(
    `SELECT pa.agent_id, pa.enabled, a.name, a.config_dir_name
     FROM project_agent pa
     JOIN agent a ON a.id = pa.agent_id
     WHERE pa.project_id = ? AND a.enabled = 1
     ORDER BY a.name ASC`,
  ).all(projectId) as { agent_id: string; enabled: number; name: string; config_dir_name: string }[];

  return rows.map((row) => ({
    agentId: row.agent_id,
    agentName: row.name,
    configDirName: row.config_dir_name,
    enabled: row.enabled === 1,
  }));
}

export function toggleAgentForProject(
  db: Database.Database,
  projectId: string,
  agentId: string,
  enabled: boolean,
): void {
  const existing = db
    .prepare('SELECT 1 FROM project_agent WHERE project_id = ? AND agent_id = ?')
    .get(projectId, agentId);

  if (existing) {
    db.prepare(
      'UPDATE project_agent SET enabled = ? WHERE project_id = ? AND agent_id = ?',
    ).run(enabled ? 1 : 0, projectId, agentId);
  } else {
    db.prepare(
      'INSERT INTO project_agent (project_id, agent_id, enabled) VALUES (?, ?, ?)',
    ).run(projectId, agentId, enabled ? 1 : 0);
  }
}
