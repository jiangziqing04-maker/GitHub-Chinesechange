import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ensureBackup, readOriginalFile, writePatchState } from '../backup.mjs';
import { loadDictionaries, localizeJsBundle } from './ast-i18n.mjs';
import { injectMainJs } from './main-inject.mjs';
import { injectIndexHtml } from './html-inject.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
export const LOCALES_DIR = path.join(PROJECT_ROOT, 'locales', 'zh-CN');
export const RUNTIME_SRC_DIR = path.join(PROJECT_ROOT, 'src', 'runtime');

const RUNTIME_FILES = [
  'main-bridge.cjs',
  'ghcc-themes.js',
  'ghcc-base.css',
  'ghcc-runtime.js',
];

/**
 * Apply GitHub Chinesechange patch cleanly and idempotently.
 * @param {object} target - Installation info from locator.mjs
 * @param {object} options - { mode: 'full'|'i18n-only'|'theme-only', dryRun?: boolean }
 */
export function applyPatch(target, { mode = 'full', dryRun = false } = {}) {
  const enableI18n = mode === 'full' || mode === 'i18n-only';
  const enableTheme = mode === 'full' || mode === 'theme-only';

  const startedAt = Date.now();
  let backupResult = { created: false, backupDir: null };

  if (!dryRun) {
    backupResult = ensureBackup(target.appDir, target.version);
  }

  // Always patch from pristine originals (from backup if present)
  let mainCode = readOriginalFile(target.appDir, 'main.js');
  let rendererCode = readOriginalFile(target.appDir, 'renderer.js');
  let indexHtml = readOriginalFile(target.appDir, 'index.html');

  const dict = loadDictionaries(LOCALES_DIR);
  let mainI18nStats = { replacedCount: 0, uniqueMatched: 0, patternHits: 0 };
  let rendererI18nStats = { replacedCount: 0, uniqueMatched: 0, patternHits: 0 };
  let hooksApplied = [];

  if (enableI18n) {
    const mRes = localizeJsBundle(mainCode, dict.exactMain, dict.patternsMain, {
      verifySyntax: true,
      fileLabel: 'main.js',
    });
    mainCode = mRes.code;
    mainI18nStats = {
      replacedCount: mRes.replacedCount,
      uniqueMatched: mRes.uniqueMatched,
      patternHits: mRes.patternHits,
    };

    const rRes = localizeJsBundle(rendererCode, dict.exactRenderer, dict.patternsRenderer, {
      verifySyntax: true,
      fileLabel: 'renderer.js',
    });
    rendererCode = rRes.code;
    rendererI18nStats = {
      replacedCount: rRes.replacedCount,
      uniqueMatched: rRes.uniqueMatched,
      patternHits: rRes.patternHits,
    };
  }

  if (enableTheme) {
    const injectRes = injectMainJs(mainCode, { enableTheme: true });
    mainCode = injectRes.code;
    hooksApplied = injectRes.hooksApplied;

    // Final V8 syntax check on main.js after hook injection
    try {
      new vm.Script(mainCode, { filename: 'main.js (injected)' });
    } catch (err) {
      throw new Error(`主进程注入后语法校验失败: ${err.message}`);
    }

    indexHtml = injectIndexHtml(indexHtml);
  }

  if (!dryRun) {
    fs.writeFileSync(path.join(target.appDir, 'main.js'), mainCode, 'utf8');
    fs.writeFileSync(path.join(target.appDir, 'renderer.js'), rendererCode, 'utf8');
    fs.writeFileSync(path.join(target.appDir, 'index.html'), indexHtml, 'utf8');

    const runtimeDstDir = path.join(target.appDir, 'ghcc');
    if (enableTheme) {
      fs.mkdirSync(runtimeDstDir, { recursive: true });
      for (const f of RUNTIME_FILES) {
        fs.copyFileSync(path.join(RUNTIME_SRC_DIR, f), path.join(runtimeDstDir, f));
      }
    } else if (fs.existsSync(runtimeDstDir)) {
      fs.rmSync(runtimeDstDir, { recursive: true, force: true });
    }

    writePatchState(target.appDir, {
      appVersion: target.version,
      mode,
      enableI18n,
      enableTheme,
      hooksApplied,
      stats: {
        main: mainI18nStats,
        renderer: rendererI18nStats,
      },
    });
  }

  return {
    dryRun,
    mode,
    durationMs: Date.now() - startedAt,
    backupCreated: backupResult.created,
    hooksApplied,
    dictionaryStats: dict.stats,
    mainI18nStats,
    rendererI18nStats,
  };
}
