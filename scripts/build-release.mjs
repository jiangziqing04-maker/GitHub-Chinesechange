#!/usr/bin/env node
/**
 * Builds a clean, ready-to-upload GitHub Release ZIP package + SHA256SUMS.txt under dist/.
 * Zero external dependencies — uses PowerShell Compress-Archive on Windows (or zip on POSIX).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { c, bold, ok, step, fail } from '../src/ansi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version || '1.0.0';

const DIST_DIR = path.join(ROOT, 'dist');
const STAGE_NAME = `GitHub-Chinesechange-v${VERSION}`;
const STAGE_DIR = path.join(DIST_DIR, STAGE_NAME);
const ZIP_NAME = `${STAGE_NAME}-win.zip`;
const ZIP_PATH = path.join(DIST_DIR, ZIP_NAME);

const INCLUDE_ITEMS = [
  'bin',
  'src',
  'locales',
  'scripts',
  'package.json',
  'README.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'LICENSE',
  '启动-GitHub-Chinesechange.bat',
];

function copyRecursive(src, dst) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

step(`准备打包 ${bold(c.cyan(ZIP_NAME))} ...`);

fs.mkdirSync(DIST_DIR, { recursive: true });
if (fs.existsSync(STAGE_DIR)) fs.rmSync(STAGE_DIR, { recursive: true, force: true });
if (fs.existsSync(ZIP_PATH)) fs.rmSync(ZIP_PATH, { force: true });

fs.mkdirSync(STAGE_DIR, { recursive: true });

for (const item of INCLUDE_ITEMS) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) continue;
  copyRecursive(src, path.join(STAGE_DIR, item));
}

try {
  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Compress-Archive -Path '${STAGE_DIR.replace(/'/g, "''")}' -DestinationPath '${ZIP_PATH.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`,
      ],
      { stdio: 'pipe' }
    );
  } else {
    execFileSync('zip', ['-r', '-9', ZIP_PATH, STAGE_NAME], { cwd: DIST_DIR, stdio: 'pipe' });
  }
} catch (err) {
  fail(`压缩发行包失败: ${err.message}`);
  process.exit(1);
}

// Clean staging folder, keep only final ZIP + checksum
fs.rmSync(STAGE_DIR, { recursive: true, force: true });

const zipBuf = fs.readFileSync(ZIP_PATH);
const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
const sizeKB = (zipBuf.length / 1024).toFixed(1);

const sumsPath = path.join(DIST_DIR, 'SHA256SUMS.txt');
fs.writeFileSync(sumsPath, `${sha256}  ${ZIP_NAME}\n`, 'utf8');

ok(`发行压缩包已生成: ${c.cyan(ZIP_PATH)} (${sizeKB} KB)`);
ok(`SHA-256 校验文件: ${c.slate(sumsPath)}`);
ok(`SHA-256: ${c.emerald(sha256)}`);
