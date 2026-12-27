/**
 * Post-packaging smoke check.
 *
 * electron-builder can silently produce an app.asar that is missing runtime
 * dependencies (notably when pnpm's node_modules layout is stale or not
 * hoisted). Such an artifact only fails on the user's machine with errors like:
 *   Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'zod' imported from ...
 *
 * This script validates the packaged archive immediately after packaging:
 * 1. Required app files and runtime packages exist inside app.asar.
 * 2. ESM imports of `@ws/core`'s MCP client actually resolve inside the archive
 *    using the bundled Electron runtime (exercises transitive `zod/v4`).
 * 3. On macOS, Info.plist `CFBundleName` matches the Helper.app bundle names so
 *    Electron can find its helper apps (otherwise startup dies with
 *    "Unable to find helper app").
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(desktopDir, 'dist');

function findAppAsarCandidates() {
  if (!fs.existsSync(distDir)) return [];
  const candidates = [];

  const pushIfFile = (p) => {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      candidates.push({ asarPath: p, appPath: null, mtimeMs: fs.statSync(p).mtimeMs });
    }
  };

  for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const outDir = path.join(distDir, entry.name);

    // Windows / Linux unpacked layout
    pushIfFile(path.join(outDir, 'resources', 'app.asar'));

    // macOS .app layout (<outDir>/<productName>.app/Contents/Resources/app.asar)
    for (const appEntry of fs.readdirSync(outDir, { withFileTypes: true })) {
      if (!appEntry.isDirectory() || !appEntry.name.endsWith('.app')) continue;
      const appPath = path.join(outDir, appEntry.name);
      const asarPath = path.join(appPath, 'Contents', 'Resources', 'app.asar');
      if (fs.existsSync(asarPath) && fs.statSync(asarPath).isFile()) {
        candidates.push({
          asarPath,
          appPath,
          mtimeMs: fs.statSync(asarPath).mtimeMs,
        });
      }
    }
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates;
}

function fail(message) {
  console.error(`\n[verify-packaged] ✗ ${message}\n`);
  process.exit(1);
}

const candidates = findAppAsarCandidates();
if (candidates.length === 0) {
  fail(`No app.asar found under ${distDir}. Did electron-builder produce an artifact?`);
}
const { asarPath, appPath } = candidates[0];
console.log(`[verify-packaged] Checking ${path.relative(desktopDir, asarPath)}`);

const entries = new Set(asar.listPackage(asarPath));

const requiredEntries = [
  'package.json',
  'dist/electron/main.js',
  'dist/electron/ipc.js',
  'dist/electron/preload.cjs',
  'dist/renderer/index.html',
  'node_modules/@ws/core/package.json',
  'node_modules/@ws/core/dist/index.js',
  'node_modules/@ws/core/dist/agent/templates',
  'node_modules/@modelcontextprotocol/sdk/package.json',
  'node_modules/zod/package.json',
  'node_modules/zod/v4/index.js',
  'node_modules/better-sqlite3/package.json',
  'node_modules/keytar/package.json',
];

const missing = requiredEntries.filter((entry) => !entries.has(`/${entry}`));
if (missing.length > 0) {
  fail(
    `app.asar is missing required runtime files:\n  - ${missing.join('\n  - ')}\n` +
      'This usually means node_modules is stale or not using the hoisted layout. ' +
      'Run `rm -rf node_modules && pnpm install` from the repo root, then rebuild.',
  );
}

// Exercise real ESM resolution inside the archive with the packaged Electron
// Node runtime. Importing the MCP tester loads @modelcontextprotocol/sdk and
// its transitive `zod/v4` import.
const electronPath = require('electron');
const testerPath = path.join(
  asarPath,
  'node_modules',
  '@ws',
  'core',
  'dist',
  'mcp',
  'tester.js',
);
const probe = `
import { pathToFileURL } from 'node:url';
const mod = await import(pathToFileURL(${JSON.stringify(testerPath)}).href);
if (typeof mod.testMcpConnection !== 'function') {
  throw new Error('testMcpConnection export missing');
}
console.log('esm-ok');
`;
const probeResult = spawnSync(electronPath, ['--input-type=module', '-e', probe], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  encoding: 'utf8',
});
if (probeResult.status !== 0 || !probeResult.stdout.includes('esm-ok')) {
  const detail = [probeResult.stderr, probeResult.stdout].filter(Boolean).join('\n').trim();
  fail(
    `Packaged ESM import probe failed (exit ${probeResult.status}).\n${detail || '(no output)'}`,
  );
}

if (process.platform === 'darwin' && appPath) {
  const plistPath = path.join(appPath, 'Contents', 'Info.plist');
  const plistResult = spawnSync('plutil', ['-convert', 'json', '-o', '-', plistPath], {
    encoding: 'utf8',
  });
  if (plistResult.status !== 0) {
    fail(`Unable to read ${plistPath}: ${plistResult.stderr}`);
  }
  const plist = JSON.parse(plistResult.stdout);
  const bundleName = plist.CFBundleName;
  const frameworksDir = path.join(appPath, 'Contents', 'Frameworks');
  const helpers = fs
    .readdirSync(frameworksDir)
    .filter((name) => name.startsWith('Helper') || name.includes(' Helper'));
  if (!bundleName || !fs.existsSync(path.join(frameworksDir, `${bundleName} Helper.app`))) {
    fail(
      `CFBundleName "${bundleName}" does not match helper apps (${helpers.join(', ')}). ` +
        'Electron will crash with "Unable to find helper app". ' +
        'Remove any CFBundleName override from build.mac.extendInfo.',
    );
  }
}

console.log('[verify-packaged] ✓ packaged app looks healthy');
