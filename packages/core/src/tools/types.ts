export interface PortOwner {
  pid: number;
  command: string;
  user: string;
  addresses: string[];
}

export interface PortOwnersResult {
  success: boolean;
  port?: number;
  owners?: PortOwner[];
  selfPid?: number;
  error?: string;
}

export type KillSignal = 'SIGTERM' | 'SIGKILL';

export interface KillProcessResult {
  success: boolean;
  pid?: number;
  signal?: KillSignal;
  error?: string;
}

export interface OpenExternalResult {
  success: boolean;
  error?: string;
}

export interface CopyTextResult {
  success: boolean;
  error?: string;
}

export interface OpenTerminalResult {
  success: boolean;
  path?: string;
  error?: string;
}
