import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { KillSignal, PortOwner } from './types.js';

const execFileAsync = promisify(execFile);
const LSOF_TIMEOUT_MS = 5_000;
const LSOF_MAX_BUFFER = 4 * 1024 * 1024;

/**
 * Parse `lsof -FpcLPn` output into owners grouped by PID.
 * Example block:
 *   p1407
 *   cnode
 *   Llykos
 *   f12
 *   PTCP
 *   n127.0.0.1:3000
 */
export function parseLsofOutput(output: string): PortOwner[] {
  const owners = new Map<number, PortOwner>();
  let current: PortOwner | null = null;
  let pendingAddress: string | null = null;

  const flushAddress = () => {
    if (!current || !pendingAddress) return;
    if (!current.addresses.includes(pendingAddress)) {
      current.addresses.push(pendingAddress);
    }
    pendingAddress = null;
  };

  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const field = line[0];
    const value = line.slice(1);

    if (field === 'p') {
      flushAddress();
      const pid = Number(value);
      if (!Number.isInteger(pid) || pid <= 0) {
        current = null;
        continue;
      }
      let owner = owners.get(pid);
      if (!owner) {
        owner = { pid, command: '', user: '', addresses: [] };
        owners.set(pid, owner);
      }
      current = owner;
      continue;
    }

    if (!current) continue;

    if (field === 'c') {
      if (!current.command) current.command = value;
    } else if (field === 'L') {
      if (!current.user) current.user = value;
    } else if (field === 'f') {
      flushAddress();
    } else if (field === 'n') {
      flushAddress();
      pendingAddress = value;
    }
  }

  flushAddress();

  return [...owners.values()].map((owner) => ({
    ...owner,
    command: owner.command || 'unknown',
    user: owner.user || 'unknown',
  }));
}

export async function findPortOwnersPosix(port: number): Promise<PortOwner[]> {
  const args = ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-FpcLPn'];
  try {
    const { stdout } = await execFileAsync('lsof', args, {
      timeout: LSOF_TIMEOUT_MS,
      maxBuffer: LSOF_MAX_BUFFER,
    });
    return parseLsofOutput(stdout);
  } catch (err) {
    const error = err as { code?: string | number; stdout?: string };
    if (typeof error.stdout === 'string' && error.stdout.trim()) {
      return parseLsofOutput(error.stdout);
    }
    // lsof exits with status 1 when no matching open files are found.
    if (error.code === 1 || error.code === '1') {
      return [];
    }
    if (error.code === 'ENOENT') {
      throw new Error('lsof is not installed or not available in PATH');
    }
    throw err;
  }
}

export function killValidatedProcess(pid: number, signal: KillSignal): void {
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error('PID must be a positive integer');
  }
  if (pid === 1) {
    throw new Error('Refusing to kill PID 1');
  }
  if (pid === process.pid) {
    throw new Error('Refusing to kill Workspace Switch itself');
  }
  try {
    process.kill(pid, signal);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') {
      throw new Error(`Process ${pid} not found`);
    }
    if (code === 'EPERM') {
      throw new Error(`Permission denied to kill process ${pid}`);
    }
    throw err;
  }
}
