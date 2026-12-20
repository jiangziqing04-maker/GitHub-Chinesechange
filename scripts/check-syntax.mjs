#!/usr/bin/env node
/**
 * Checks syntax of every .mjs / .js / .cjs source file in the repository using `node --check`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { c, ok, fail } from '../src/ansi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['bin', 'src', 'scripts'];
const EXTENSIONS = new Set(['.mjs', '.js', '.cjs']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d))).sort();
let failures = 0;

for (const file of files) {
  const rel = path.relative(ROOT, file);
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    ok(`语法校验通过: ${c.cyan(rel)}`);
  } catch (err) {
    fail(`语法校验失败: ${rel}\n${err.stderr?.toString() || err.message}`);
    failures++;
  }
}

if (failures > 0) {
  fail(`共有 ${failures} 个文件语法校验失败。`);
  process.exit(1);
}
ok(`全部 ${files.length} 个脚本文件语法校验通过！`);
