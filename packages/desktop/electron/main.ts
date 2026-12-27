import { app, BrowserWindow, shell } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerIpcHandlers, cleanupIpc } from './ipc.js';
import { initLogger, logger } from '@ws/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// WS_DEV is set by the dev launcher (scripts/brand-dev-electron.mjs) so dev mode
// is still detected when running from the renamed dev app bundle.
const isDev = process.env.WS_DEV === '1' || !app.isPackaged;

// Electron 自身的应用名（影响 About 面板、对话框、app.getName() 等）。
// macOS 菜单栏 / Dock 的原生名称来自 Electron.app 的 Info.plist，
// 开发模式由 scripts/brand-dev-electron.mjs 在启动前同步。
app.setName('Workspace Switch');
app.setAboutPanelOptions({
  applicationName: 'Workspace Switch',
  applicationVersion: app.getVersion(),
});

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Open links from embedded web content in the system browser instead of
  // spawning uncontrolled Electron windows.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url).catch((err) => logger.error('Failed to open external URL:', err));
    }
    return { action: 'deny' };
  });

  if (isDev) {
    win.loadURL('http://localhost:5173');
    // 默认不打开 DevTools，需要调试时用 WS_OPEN_DEVTOOLS=1 make dev（或 Cmd+Option+I）
    if (process.env.WS_OPEN_DEVTOOLS === '1') {
      win.webContents.openDevTools();
    }
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  // 开发模式下 macOS 没有 app bundle，Dock 图标需要手动设置
  if (process.platform === 'darwin' && isDev) {
    app.dock?.setIcon(path.join(__dirname, '../../build/icon.png'));
  }

  const dataDir = path.join(os.homedir(), '.workspace_switch');
  initLogger(dataDir);
  logger.info('Electron app ready, registering IPC handlers...');
  registerIpcHandlers();
  logger.info('IPC handlers registered, creating window...');
  createWindow();
  logger.info('Window created');

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  try {
    cleanupIpc();
  } catch (err) {
    // Cleanup must never block the app from exiting (e.g. during Windows
    // uninstall/upgrade, where the installer waits for this process to exit).
    logger.error('Failed to clean up IPC resources:', err);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
