import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BACKUP_DIR_NAME = '.ghcc-backup';
const TARGET_FILES = ['main.js', 'renderer.js', 'index.html'];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function getBackupDir(appDir) {
  return path.join(appDir, BACKUP_DIR_NAME);
}

/**
 * Ensures pristine original files are backed up once before any modification.
 * Subsequent patches ALWAYS read from this pristine backup to remain 100% idempotent.
 */
export function ensureBackup(appDir, appVersion) {
  const backupDir = getBackupDir(appDir);
  const manifestPath = path.join(backupDir, 'manifest.json');

  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const allPresent = TARGET_FILES.every((f) => fs.existsSync(path.join(backupDir, f)));
    if (allPresent) {
      return { created: false, backupDir, manifest };
    }
  }

  fs.mkdirSync(backupDir, { recursive: true });
  const hashes = {};

  for (const rel of TARGET_FILES) {
    const src = path.join(appDir, rel);
    const dst = path.join(backupDir, rel);
    const buf = fs.readFileSync(src);
    hashes[rel] = sha256(buf);
    fs.writeFileSync(dst, buf);
  }

  const manifest = {
    tool: 'GitHub Chinesechange',
    appVersion,
    createdAt: new Date().toISOString(),
    files: hashes,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  return { created: true, backupDir, manifest };
}

/**
 * Read pristine original file content (from backup if available, else current).
 */
export function readOriginalFile(appDir, fileName) {
  const backupPath = path.join(getBackupDir(appDir), fileName);
  if (fs.existsSync(backupPath)) {
    return fs.readFileSync(backupPath, 'utf8');
  }
  return fs.readFileSync(path.join(appDir, fileName), 'utf8');
}

/**
 * Restore all files back to pristine official state and remove injected runtime folder.
 */
export function restoreBackup(appDir) {
  const backupDir = getBackupDir(appDir);
  const manifestPath = path.join(backupDir, 'manifest.json');

  if (!fs.existsSync(manifestPath)) {
    return { restored: false, reason: '未找到 GitHub Chinesechange 备份目录 (.ghcc-backup)' };
  }

  for (const rel of TARGET_FILES) {
    const src = path.join(backupDir, rel);
    const dst = path.join(appDir, rel);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
    }
  }

  // Remove injected runtime assets & state file
  const runtimeDir = path.join(appDir, 'ghcc');
  if (fs.existsSync(runtimeDir)) {
    fs.rmSync(runtimeDir, { recursive: true, force: true });
  }

  const statePath = path.join(appDir, '.ghcc-state.json');
  if (fs.existsSync(statePath)) {
    fs.unlinkSync(statePath);
  }

  return { restored: true, files: [...TARGET_FILES] };
}

export function writePatchState(appDir, state) {
  const statePath = path.join(appDir, '.ghcc-state.json');
  fs.writeFileSync(
    statePath,
    JSON.stringify(
      {
        tool: 'GitHub Chinesechange',
        updatedAt: new Date().toISOString(),
        ...state,
      },
      null,
      2
    ),
    'utf8'
  );
}
