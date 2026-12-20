'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const CONFIG_DIR = path.join(
  process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
  'GitHubChinesechange'
);
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');
const ALLOWED_MATERIALS = new Set(['none', 'mica', 'acrylic', 'tabbed', 'auto']);

let mainWin = null;
let electronRef = null;
let currentMaterial = 'acrylic';
let currentMode = 'dark';
let lastOpaqueBg = '#131926';
let ipcBound = false;

function getWindowsBuild() {
  const parts = os.release().split('.').map((n) => Number.parseInt(n, 10) || 0);
  return {
    major: parts[0] || 0,
    build: parts[2] || 0,
    supportsNativeMaterial: (parts[0] || 0) >= 10 && (parts[2] || 0) >= 22621,
  };
}

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch (err) {
    console.error('[GHCC] Failed to read config:', err);
  }
  return {};
}

function writeConfig(nextCfg) {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(nextCfg, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[GHCC] Failed to write config:', err);
    return false;
  }
}

function inferModeFromConfig(cfg) {
  if (cfg.enabled === false) return 'system';
  if (cfg.customMode === 'light' || cfg.customMode === 'dark') return cfg.customMode;
  if (cfg.theme === 'frosted-light') return 'light';
  return 'dark';
}

function resolveInitialMaterial(cfg) {
  if (cfg.enabled === false) return 'none';
  if (cfg.bgImage && String(cfg.bgImage).trim()) return 'none';
  const winInfo = getWindowsBuild();
  const requested = cfg.material || (winInfo.supportsNativeMaterial ? 'acrylic' : 'none');
  if (!ALLOWED_MATERIALS.has(requested)) return 'none';
  if (requested !== 'none' && !winInfo.supportsNativeMaterial) return 'none';
  return requested;
}

function syncNativeThemeSource(mode) {
  if (!electronRef || !electronRef.nativeTheme) return;
  const target = mode === 'light' ? 'light' : mode === 'dark' ? 'dark' : 'system';
  try {
    electronRef.nativeTheme.themeSource = target;
  } catch {}
}

function patchWindowOptions(opts) {
  const cfg = readConfig();
  const mat = resolveInitialMaterial(cfg);
  currentMaterial = mat;
  currentMode = inferModeFromConfig(cfg);
  if (mat !== 'none') {
    opts.backgroundColor = '#00000000';
    opts.backgroundMaterial = mat;
  } else {
    opts.backgroundColor = currentMode === 'light' ? '#f5f7fb' : '#131926';
  }
  return opts;
}

function applyMaterial(win, material, mode) {
  const winInfo = getWindowsBuild();
  const safeMat = ALLOWED_MATERIALS.has(material) ? material : 'none';
  currentMaterial = safeMat;
  if (mode === 'dark' || mode === 'light' || mode === 'system') {
    currentMode = mode;
    syncNativeThemeSource(mode);
  }

  if (!win || win.isDestroyed()) return { ok: false, material: safeMat };

  try {
    if (safeMat === 'none' || !winInfo.supportsNativeMaterial) {
      if (typeof win.setBackgroundMaterial === 'function') {
        win.setBackgroundMaterial('none');
      }
      const fallbackBg = currentMode === 'light' ? '#f5f7fb' : '#131926';
      win.setBackgroundColor(lastOpaqueBg || fallbackBg);
      return { ok: true, material: 'none', mode: currentMode, nativeSupported: winInfo.supportsNativeMaterial };
    }

    win.setBackgroundColor('#00000000');
    if (typeof win.setBackgroundMaterial === 'function') {
      win.setBackgroundMaterial(safeMat);
    }
    return { ok: true, material: safeMat, mode: currentMode, nativeSupported: true };
  } catch (err) {
    console.error('[GHCC] Failed applying material:', err);
    return { ok: false, error: String(err), material: safeMat };
  }
}

function handleBgColor(win, color) {
  if (typeof color === 'string' && color.trim()) {
    lastOpaqueBg = color;
  }
  if (!win || win.isDestroyed()) return;
  if (currentMaterial !== 'none') {
    try {
      win.setBackgroundColor('#00000000');
    } catch {}
    return;
  }
  // Keep consistent with our active mode if custom theme is enabled
  win.setBackgroundColor(color);
}

function attachWindow(win, electron) {
  mainWin = win;
  electronRef = electron;

  syncNativeThemeSource(currentMode);

  if (currentMaterial !== 'none') {
    win.once('ready-to-show', () => applyMaterial(win, currentMaterial, currentMode));
  }

  if (ipcBound || !electron || !electron.ipcMain) return;
  ipcBound = true;

  electron.ipcMain.handle('ghcc-get-env', () => {
    const winInfo = getWindowsBuild();
    return {
      platform: process.platform,
      osRelease: os.release(),
      winBuild: winInfo.build,
      supportsNativeMaterial: winInfo.supportsNativeMaterial,
      electronVersion: process.versions.electron || 'unknown',
      configPath: CONFIG_PATH,
      configDir: CONFIG_DIR,
      currentMaterial,
      currentMode,
    };
  });

  electron.ipcMain.handle('ghcc-set-material', (_evt, material, mode) => {
    return applyMaterial(mainWin, material, mode);
  });

  electron.ipcMain.handle('ghcc-read-config', () => {
    return readConfig();
  });

  electron.ipcMain.handle('ghcc-write-config', (_evt, cfg) => {
    return writeConfig(cfg);
  });

  electron.ipcMain.handle('ghcc-pick-background', async () => {
    if (!mainWin || mainWin.isDestroyed()) return null;
    const res = await electron.dialog.showOpenDialog(mainWin, {
      title: '选择自定义背景图片 - GitHub Chinesechange',
      properties: ['openFile'],
      filters: [
        { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'] },
      ],
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return null;
    return res.filePaths[0];
  });
}

function getWindow() {
  return mainWin;
}

module.exports = {
  patchWindowOptions,
  attachWindow,
  handleBgColor,
  applyMaterial,
  getWindow,
  CONFIG_PATH,
  CONFIG_DIR,
};
