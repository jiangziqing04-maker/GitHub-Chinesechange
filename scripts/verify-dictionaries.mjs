#!/usr/bin/env node
/**
 * Validates all JSON dictionary files under locales/zh-CN for JSON syntax,
 * duplicate keys, and valid RegExp patterns.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { c, ok, warn, fail } from '../src/ansi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCALES_DIR = path.resolve(__dirname, '..', 'locales', 'zh-CN');

const files = fs.readdirSync(LOCALES_DIR).filter((f) => f.endsWith('.json')).sort();
const seenRenderer = new Map();
const seenMain = new Map();
let total = 0;
let errors = 0;

for (const file of files) {
  const full = path.join(LOCALES_DIR, file);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    fail(`${file}: JSON 解析失败 - ${err.message}`);
    errors++;
    continue;
  }

  const target = data.target || 'renderer';
  const entries = data.entries || {};
  const count = Object.keys(entries).length;
  total += count;

  for (const [k, v] of Object.entries(entries)) {
    if (typeof v !== 'string' || !v.trim()) {
      fail(`${file}: 空译文 key="${k}"`);
      errors++;
    }
    const map = target === 'main' ? seenMain : seenRenderer;
    if (map.has(k)) {
      warn(`${file}: 重复词条 "${k}" (已在 ${map.get(k)} 定义)`);
    } else {
      map.set(k, file);
    }
  }

  for (const p of data.patterns || []) {
    try {
      new RegExp(p.regex, p.flags || 'g');
    } catch (err) {
      fail(`${file}: 无效正则 "${p.regex}" - ${err.message}`);
      errors++;
    }
  }

  ok(`${c.cyan(file)} (${target}): ${count} 条词典, ${(data.patterns || []).length} 条模式`);
}

if (errors > 0) {
  fail(`词典校验失败，共发现 ${errors} 个错误。`);
  process.exit(1);
}
ok(`全部词典校验通过！共 ${total} 条精确汉化词条。`);
