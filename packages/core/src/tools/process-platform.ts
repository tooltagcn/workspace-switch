import type { KillSignal, PortOwner } from './types.js';

export interface ProcessPlatform {
  readonly platform: string;
  findPortOwners(port: number): Promise<PortOwner[]>;
  killProcess(pid: number, signal: KillSignal): void;
  openTerminal(dirPath: string): Promise<void>;
}
