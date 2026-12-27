import { create } from 'zustand';
import { api } from '../lib/ipc.js';
import type { KillSignal, PortOwner } from '@ws/core';

interface KillRecord {
  pid: number;
  signal: KillSignal;
}

interface ToolsStore {
  // Port owner lookup
  lookupPortNumber: number | null;
  lookupOwners: PortOwner[];
  lookupSelfPid: number | null;
  lookingUp: boolean;
  lookupError: string | null;
  lookupPort: (port: number) => Promise<void>;
  clearLookup: () => void;

  // Kill process
  killingPid: number | null;
  lastKill: KillRecord | null;
  killProcess: (pid: number, signal: KillSignal) => Promise<boolean>;
  clearFeedback: () => void;

  // Clipboard
  copyError: string | null;
  copyToClipboard: (text: string) => Promise<boolean>;

  // External links
  externalError: string | null;
  openExternal: (url: string) => Promise<void>;

  // Terminal
  terminalError: string | null;
  openTerminal: (dirPath: string) => Promise<boolean>;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const useToolsStore = create<ToolsStore>((set, get) => ({
  lookupPortNumber: null,
  lookupOwners: [],
  lookupSelfPid: null,
  lookingUp: false,
  lookupError: null,

  lookupPort: async (port) => {
    set({ lookingUp: true, lookupError: null, lastKill: null });
    try {
      const result = await api.toolsFindPortOwners(port);
      if (!result.success) {
        set({
          lookingUp: false,
          lookupError: result.error ?? 'Lookup failed',
          lookupPortNumber: port,
          lookupOwners: [],
          lookupSelfPid: null,
        });
        return;
      }
      set({
        lookingUp: false,
        lookupError: null,
        lookupPortNumber: result.port ?? port,
        lookupOwners: result.owners ?? [],
        lookupSelfPid: result.selfPid ?? null,
      });
    } catch (err) {
      set({
        lookingUp: false,
        lookupError: errorMessage(err),
        lookupPortNumber: port,
        lookupOwners: [],
        lookupSelfPid: null,
      });
    }
  },

  clearLookup: () => {
    set({
      lookupPortNumber: null,
      lookupOwners: [],
      lookupSelfPid: null,
      lookingUp: false,
      lookupError: null,
      lastKill: null,
    });
  },

  killingPid: null,
  lastKill: null,

  killProcess: async (pid, signal) => {
    set({ killingPid: pid, lookupError: null, lastKill: null });
    try {
      const result = await api.toolsKillProcess(pid, signal);
      if (!result.success) {
        set({ killingPid: null, lookupError: result.error ?? 'Failed to kill process' });
        return false;
      }
      set({ killingPid: null });
      const port = get().lookupPortNumber;
      if (port !== null) {
        await get().lookupPort(port);
      }
      set({ lastKill: { pid, signal } });
      return true;
    } catch (err) {
      set({ killingPid: null, lookupError: errorMessage(err) });
      return false;
    }
  },

  clearFeedback: () => {
    set({ lookupError: null, lastKill: null });
  },

  copyError: null,

  copyToClipboard: async (text) => {
    set({ copyError: null });
    try {
      const result = await api.toolsCopyText(text);
      if (!result.success) {
        set({ copyError: result.error ?? 'Failed to copy' });
        return false;
      }
      return true;
    } catch (err) {
      set({ copyError: errorMessage(err) });
      return false;
    }
  },

  externalError: null,

  openExternal: async (url) => {
    set({ externalError: null });
    try {
      const result = await api.toolsOpenExternal(url);
      if (!result.success) {
        set({ externalError: result.error ?? 'Failed to open link' });
      }
    } catch (err) {
      set({ externalError: errorMessage(err) });
    }
  },

  terminalError: null,

  openTerminal: async (dirPath) => {
    set({ terminalError: null });
    try {
      const result = await api.toolsOpenTerminal(dirPath);
      if (!result.success) {
        set({ terminalError: result.error ?? 'Failed to open terminal' });
        return false;
      }
      return true;
    } catch (err) {
      set({ terminalError: errorMessage(err) });
      return false;
    }
  },
}));
