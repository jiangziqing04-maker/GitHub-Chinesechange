#!/usr/bin/env node
/**
 * Developer helper: scans an installed GitHub Desktop main.js / renderer.js
 * and lists high-value untranslated UI strings so maintainers can easily update
 * dictionaries for 4.0.2+ releases.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectInstallations } from '../src/locator.mjs';
import { readOriginalFile } from '../src/backup.mjs';
import { tokenizeJs, loadDictionaries } from '../src/patcher/ast-i18n.mjs';
import { c, bold, info, ok, fail } from '../src/ansi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LOCALES_DIR = path.join(ROOT, 'locales', 'zh-CN');

const installs = detectInstallations();
if (!installs.length) {
  fail('未检测到本地 GitHub Desktop 安装目录。');
  process.exit(1);
}

const target = installs[0];
const { exactMain, exactRenderer } = loadDictionaries(LOCALES_DIR);

info(`扫描目标: ${c.cyan(`v${target.version}`)} (${target.appDir})`);

function scanFile(fileName, dict) {
  const src = readOriginalFile(target.appDir, fileName);
  const tokens = tokenizeJs(src);
  const candidates = new Map();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== 'string') continue;
    if (tok.end - tok.start < 4 || tok.end - tok.start > 140) continue;

    let val;
    try {
      val = JSON.parse(tok.raw.startsWith('"') ? tok.raw : `"${tok.raw.slice(1, -1).replace(/"/g, '\\"')}"`);
    } catch {
      continue;
    }

    // Heuristic: looks like human-facing English UI sentence/label
    if (!/^[A-Z&][A-Za-z0-9\s\-',.?!…()&/]+$/.test(val)) continue;
    if (!val.includes(' ') && val.length < 5) continue;
    if (dict.has(val)) continue;

    const prev = i > 0 ? tokens[i - 1] : null;
    const prev2 = i > 1 ? tokens[i - 2] : null;
    if (prev?.value === ':' && prev2?.type === 'ident') {
      if (['label', 'title', 'placeholder', 'tooltip', 'description', 'okButtonText', 'message'].includes(prev2.value)) {
        candidates.set(val, (candidates.get(val) || 0) + 1);
      }
    }
  }

  return [...candidates.entries()].sort((a, b) => b[1] - a[1]);
}

const mainMissing = scanFile('main.js', exactMain);
const rendererMissing = scanFile('renderer.js', exactRenderer);

ok(`main.js 未收录候选 UI 词条: ${bold(c.amber(String(mainMissing.length)))}`);
mainMissing.slice(0, 20).forEach(([k, n]) => console.log(`    ${c.muted(`(${n}x)`)} ${k}`));

ok(`renderer.js 未收录候选 UI 词条: ${bold(c.amber(String(rendererMissing.length)))}`);
rendererMissing.slice(0, 40).forEach(([k, n]) => console.log(`    ${c.muted(`(${n}x)`)} ${k}`));
