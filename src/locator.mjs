import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync } from 'node:child_process';

function parseSemver(ver) {
  const clean = String(ver || '0.0.0').replace(/^app-/, '');
  const [a = 0, b = 0, c = 0] = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [a, b, c];
}

function compareSemverDesc(a, b) {
  const va = parseSemver(a.version);
  const vb = parseSemver(b.version);
  for (let i = 0; i < 3; i++) {
    if (va[i] !== vb[i]) return vb[i] - va[i];
  }
  return 0;
}

export function getDefaultInstallRoot() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'GitHubDesktop');
}

export function getUserConfigDir() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'GitHubChinesechange');
}

/**
 * Inspect a specific resources/app directory.
 */
export function inspectAppDir(appDir) {
  const pkgPath = path.join(appDir, 'package.json');
  const mainJs = path.join(appDir, 'main.js');
  const rendererJs = path.join(appDir, 'renderer.js');
  const indexHtml = path.join(appDir, 'index.html');

  if (!fs.existsSync(pkgPath) || !fs.existsSync(mainJs) || !fs.existsSync(rendererJs) || !fs.existsSync(indexHtml)) {
    return null;
  }

  let pkg = {};
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch {
    return null;
  }

  const backupMetaPath = path.join(appDir, '.ghcc-backup', 'manifest.json');
  const patchStatePath = path.join(appDir, '.ghcc-state.json');

  let patchState = null;
  if (fs.existsSync(patchStatePath)) {
    try {
      patchState = JSON.parse(fs.readFileSync(patchStatePath, 'utf8'));
    } catch {
      patchState = null;
    }
  }

  return {
    appDir,
    version: pkg.version || 'unknown',
    productName: pkg.productName || 'GitHub Desktop',
    hasBackup: fs.existsSync(backupMetaPath),
    hasLegacyEnBackup: fs.existsSync(path.join(appDir, 'en', 'main.js')),
    patchState,
    files: {
      mainJs,
      rendererJs,
      indexHtml,
      rendererCss: path.join(appDir, 'renderer.css'),
    },
  };
}

/**
 * Auto-discover all GitHub Desktop installations under %LOCALAPPDATA%\GitHubDesktop
 */
export function detectInstallations(customPath = null) {
  const found = [];

  if (customPath) {
    const candidates = [
      customPath,
      path.join(customPath, 'resources', 'app'),
    ];
    for (const dir of candidates) {
      const info = inspectAppDir(dir);
      if (info) {
        found.push(info);
        break;
      }
    }
    return found;
  }

  const root = getDefaultInstallRoot();
  if (!fs.existsSync(root)) return found;

  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return found;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('app-')) continue;
    const appDir = path.join(root, entry.name, 'resources', 'app');
    const info = inspectAppDir(appDir);
    if (info) found.push(info);
  }

  found.sort(compareSemverDesc);
  return found;
}

export function isGitHubDesktopRunning() {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq GitHubDesktop.exe" /NH', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.toLowerCase().includes('githubdesktop.exe');
  } catch {
    return false;
  }
}

export function closeGitHubDesktop() {
  try {
    execSync('taskkill /F /IM GitHubDesktop.exe', {
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

export function getWindowsBuildInfo() {
  const release = os.release(); // e.g. 10.0.26300
  const parts = release.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const build = parts[2] || 0;
  return {
    release,
    build,
    isWin11: parts[0] >= 10 && build >= 22000,
    supportsNativeMaterial: parts[0] >= 10 && build >= 22621,
  };
}
