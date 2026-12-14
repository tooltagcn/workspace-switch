/**
 * macOS 开发模式启动器：`electron .` 默认运行 node_modules 里的 Electron.app，
 * 系统菜单栏 / Dock 的名称来自该 bundle 的 Info.plist，且 LaunchServices 会按
 * bundle 路径缓存名称，直接改原 Electron.app 不一定生效。
 *
 * 这里在 node_modules/.dev-app 下维护一份名为 "Workspace Switch.app" 的副本
 * （首次启动用 APFS clonefile 复制，之后复用），改写其 Info.plist 与主程序名
 * 后再启动，使 `make dev` 中菜单栏 / Dock / About / 进程名称与打包后一致。
 * 仅在 macOS 上需要，可重复运行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const APP_NAME = 'Workspace Switch';
const require = createRequire(import.meta.url);

const devEnv = { ...process.env, WS_DEV: '1' };

if (process.platform !== 'darwin') {
  const electronBinary = require('electron');
  const child = spawn(electronBinary, process.argv.slice(2), { stdio: 'inherit', env: devEnv });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
} else {
  const electronBinary = require('electron');
  const sourceBundle = path.resolve(path.dirname(electronBinary), '../..');
  const electronVersion = require('electron/package.json').version;
  const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const devRoot = path.join(desktopDir, 'node_modules', '.dev-app');
  const devBundle = path.join(devRoot, `${APP_NAME}.app`);
  const versionMarker = path.join(devRoot, '.electron-version');

  const needsCopy =
    !fs.existsSync(devBundle) ||
    !fs.existsSync(versionMarker) ||
    fs.readFileSync(versionMarker, 'utf8').trim() !== electronVersion;

  if (needsCopy) {
    fs.rmSync(devBundle, { recursive: true, force: true });
    fs.mkdirSync(devRoot, { recursive: true });
    try {
      // APFS clonefile：几乎瞬间完成且不额外占空间
      execFileSync('cp', ['-Rc', sourceBundle, devBundle]);
    } catch {
      fs.cpSync(sourceBundle, devBundle, { recursive: true });
    }
    fs.writeFileSync(versionMarker, `${electronVersion}\n`);
  }

  const contentsDir = path.join(devBundle, 'Contents');
  const plistPath = path.join(contentsDir, 'Info.plist');
  const plist = JSON.parse(
    execFileSync('plutil', ['-convert', 'json', '-o', '-', plistPath], { encoding: 'utf8' }),
  );
  const macosDir = path.join(contentsDir, 'MacOS');
  const currentExecutable = path.join(macosDir, plist.CFBundleExecutable || 'Electron');
  const renamedExecutable = path.join(macosDir, APP_NAME);

  if (currentExecutable !== renamedExecutable && fs.existsSync(currentExecutable)) {
    fs.renameSync(currentExecutable, renamedExecutable);
  }

  // 使用项目自己的品牌图标，避免 dev bundle 显示 Electron 默认图标
  const projectIcon = path.join(desktopDir, 'build', 'icon.icns');
  const resourcesDir = path.join(contentsDir, 'Resources');
  const bundleIcon = path.join(resourcesDir, 'electron.icns');
  if (fs.existsSync(projectIcon)) {
    fs.copyFileSync(projectIcon, bundleIcon);
  }

  plist.CFBundleName = APP_NAME;
  plist.CFBundleDisplayName = APP_NAME;
  plist.CFBundleExecutable = APP_NAME;
  plist.CFBundleIdentifier = 'com.workspaceswitch.desktop.dev';
  plist.CFBundleIconFile = path.basename(bundleIcon);
  const tmpPlist = `${plistPath}.tmp`;
  fs.writeFileSync(tmpPlist, JSON.stringify(plist, null, 2));
  execFileSync('plutil', ['-convert', 'xml1', tmpPlist]);
  fs.renameSync(tmpPlist, plistPath);

  const devBinary = path.join(macosDir, APP_NAME);
  const child = spawn(devBinary, process.argv.slice(2), { stdio: 'inherit', env: devEnv });
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}
