import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ProcessPlatform } from './process-platform.js';
import { findPortOwnersPosix, killValidatedProcess } from './process-posix.js';
import type { KillSignal, PortOwner } from './types.js';

const execFileAsync = promisify(execFile);

export const darwinProcessPlatform: ProcessPlatform = {
  platform: 'darwin',
  findPortOwners(port: number): Promise<PortOwner[]> {
    return findPortOwnersPosix(port);
  },
  killProcess(pid: number, signal: KillSignal): void {
    killValidatedProcess(pid, signal);
  },
  async openTerminal(dirPath: string): Promise<void> {
    const candidates = ['Terminal', 'iTerm'];
    const errors: string[] = [];
    for (const app of candidates) {
      try {
        await execFileAsync('open', ['-a', app, dirPath], { timeout: 5000 });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`${app}: ${message}`);
      }
    }
    throw new Error(errors.join('; '));
  },
};
