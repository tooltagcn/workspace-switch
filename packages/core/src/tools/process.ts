import { stat } from 'node:fs/promises';
import { platform } from 'node:os';
import path from 'node:path';
import type { ProcessPlatform } from './process-platform.js';
import { darwinProcessPlatform } from './process-darwin.js';
import { linuxProcessPlatform } from './process-linux.js';
import { win32ProcessPlatform } from './process-win32.js';
import type { KillProcessResult, KillSignal, OpenTerminalResult, PortOwnersResult } from './types.js';

const implementations: Record<string, ProcessPlatform> = {
  darwin: darwinProcessPlatform,
  linux: linuxProcessPlatform,
  win32: win32ProcessPlatform,
};

export function getProcessPlatform(): ProcessPlatform {
  const current = platform();
  const impl = implementations[current];
  if (!impl) {
    throw new Error(`Unsupported platform: ${current}`);
  }
  return impl;
}

export async function findPortOwners(port: number): Promise<PortOwnersResult> {
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Port must be an integer between 1 and 65535');
    }
    const owners = await getProcessPlatform().findPortOwners(port);
    return { success: true, port, owners, selfPid: process.pid };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function killProcess(
  pid: number,
  signal: KillSignal = 'SIGTERM'
): Promise<KillProcessResult> {
  try {
    if (signal !== 'SIGTERM' && signal !== 'SIGKILL') {
      throw new Error(`Unsupported signal: ${String(signal)}`);
    }
    getProcessPlatform().killProcess(pid, signal);
    return { success: true, pid, signal };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function openTerminal(dirPath: string): Promise<OpenTerminalResult> {
  try {
    if (!path.isAbsolute(dirPath)) {
      throw new Error('Path must be absolute');
    }
    const info = await stat(dirPath);
    if (!info.isDirectory()) {
      throw new Error('Path is not a directory');
    }
    await getProcessPlatform().openTerminal(dirPath);
    return { success: true, path: dirPath };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
