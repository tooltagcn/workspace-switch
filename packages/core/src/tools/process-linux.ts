import type { ProcessPlatform } from './process-platform.js';
import { findPortOwnersPosix, killValidatedProcess } from './process-posix.js';
import type { KillSignal, PortOwner } from './types.js';

export const linuxProcessPlatform: ProcessPlatform = {
  platform: 'linux',
  findPortOwners(port: number): Promise<PortOwner[]> {
    return findPortOwnersPosix(port);
  },
  killProcess(pid: number, signal: KillSignal): void {
    killValidatedProcess(pid, signal);
  },
  async openTerminal() {
    throw new Error('Opening a terminal is not supported on this platform yet');
  },
};
