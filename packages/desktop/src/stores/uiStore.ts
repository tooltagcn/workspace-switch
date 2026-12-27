import { create } from 'zustand';
import { api } from '../lib/ipc.js';

type Theme = 'light' | 'dark' | 'system';

interface UiStore {
  sidebarOpen: boolean;
  headerVisible: boolean;
  toolsHeaderVisible: boolean;
  theme: Theme;
  workspacePath: string;
  toggleSidebar: () => void;
  toggleHeader: () => void;
  toggleToolsHeader: () => void;
  setToolsHeaderVisible: (visible: boolean) => void;
  setTheme: (theme: Theme) => void;
  setWorkspacePath: (path: string) => void;
  loadSettings: () => Promise<void>;
}

function persist(key: string, value: string): void {
  api.setSetting(key, value).catch(() => {});
}

export const useUiStore = create<UiStore>((set) => ({
  sidebarOpen: true,
  headerVisible: true,
  toolsHeaderVisible: true,
  theme: 'light',
  workspacePath: '',
  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarOpen;
      persist('sidebarOpen', String(next));
      return { sidebarOpen: next };
    }),
  toggleHeader: () =>
    set((state) => {
      const next = !state.headerVisible;
      persist('headerVisible', String(next));
      return { headerVisible: next };
    }),
  toggleToolsHeader: () =>
    set((state) => {
      const next = !state.toolsHeaderVisible;
      persist('toolsHeaderVisible', String(next));
      return { toolsHeaderVisible: next };
    }),
  setToolsHeaderVisible: (visible) => {
    persist('toolsHeaderVisible', String(visible));
    set({ toolsHeaderVisible: visible });
  },
  setTheme: (theme) => {
    set({ theme });
    persist('theme', theme);
  },
  setWorkspacePath: (path) => {
    set({ workspacePath: path });
    persist('workspacePath', path);
  },
  loadSettings: async () => {
    try {
      const [theme, workspacePath, sidebarOpen, headerVisible, toolsHeaderVisible] =
        await Promise.all([
          api.getSetting('theme'),
          api.getSetting('workspacePath'),
          api.getSetting('sidebarOpen'),
          api.getSetting('headerVisible'),
          api.getSetting('toolsHeaderVisible'),
        ]);
      set({
        theme: (theme as Theme) || 'light',
        workspacePath: workspacePath || '',
        sidebarOpen: sidebarOpen !== 'false',
        headerVisible: headerVisible !== 'false',
        toolsHeaderVisible: toolsHeaderVisible !== 'false',
      });
    } catch {
      // ignore — fall back to defaults
    }
  },
}));
