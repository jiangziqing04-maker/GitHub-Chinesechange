import readline from 'node:readline';

const ESC = '\x1b[';
export const reset = `${ESC}0m`;
export const bold = (s) => `${ESC}1m${s}${reset}`;
export const dim = (s) => `${ESC}2m${s}${reset}`;
export const italic = (s) => `${ESC}3m${s}${reset}`;
export const underline = (s) => `${ESC}4m${s}${reset}`;

export const rgb = (r, g, b) => (s) => `${ESC}38;2;${r};${g};${b}m${s}${reset}`;
export const bgRgb = (r, g, b) => (s) => `${ESC}48;2;${r};${g};${b}m${s}${reset}`;

// Frosted Aurora palette for terminal UI
export const c = {
  cyan: rgb(103, 232, 249),
  sky: rgb(125, 211, 252),
  blue: rgb(96, 165, 250),
  indigo: rgb(129, 140, 248),
  violet: rgb(192, 132, 252),
  pink: rgb(244, 114, 182),
  emerald: rgb(52, 211, 153),
  amber: rgb(251, 191, 36),
  rose: rgb(251, 113, 133),
  slate: rgb(148, 163, 184),
  muted: rgb(100, 116, 139),
  white: rgb(248, 250, 252),
  pillBg: bgRgb(30, 41, 59),
  activeBg: bgRgb(30, 58, 95),
};

export function gradient(text, from = [103, 232, 249], to = [192, 132, 252]) {
  const chars = [...text];
  const len = Math.max(1, chars.length - 1);
  return (
    chars
      .map((ch, i) => {
        const t = i / len;
        const r = Math.round(from[0] + (to[0] - from[0]) * t);
        const g = Math.round(from[1] + (to[1] - from[1]) * t);
        const b = Math.round(from[2] + (to[2] - from[2]) * t);
        return `${ESC}38;2;${r};${g};${b}m${ch}`;
      })
      .join('') + reset
  );
}

export function stripAnsi(str) {
  return String(str).replace(/\x1b\[[0-9;]*m/g, '');
}

export function displayWidth(str) {
  const clean = stripAnsi(str);
  let w = 0;
  for (const ch of clean) {
    const code = ch.codePointAt(0);
    // CJK / fullwidth / common emoji rough width
    if (
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1f9ff)
    ) {
      w += 2;
    } else {
      w += 1;
    }
  }
  return w;
}

export function padRight(str, width) {
  const diff = width - displayWidth(str);
  return diff > 0 ? str + ' '.repeat(diff) : str;
}

export function box(lines, { title = '', width = 68, borderColor = c.indigo } = {}) {
  const maxContent = lines.reduce((m, l) => Math.max(m, displayWidth(l)), displayWidth(title) + 4);
  const finalWidth = Math.max(width, maxContent + 4);
  const inner = finalWidth - 4;
  const topTitle = title ? ` ${title} ` : '';
  const topRightLen = Math.max(0, finalWidth - 3 - displayWidth(topTitle));
  const top = borderColor(`╭─`) + topTitle + borderColor(`${'─'.repeat(topRightLen)}╮`);
  const bottom = borderColor(`╰${'─'.repeat(finalWidth - 2)}╯`);
  const body = lines.map((line) => {
    const padded = padRight(line, inner);
    return `${borderColor('│')} ${padded} ${borderColor('│')}`;
  });
  return [top, ...body, bottom].join('\n');
}

export function hr(width = 68) {
  return c.muted('─'.repeat(width));
}

export function info(msg) {
  console.log(`  ${c.sky('ℹ')} ${msg}`);
}

export function ok(msg) {
  console.log(`  ${c.emerald('✔')} ${msg}`);
}

export function warn(msg) {
  console.log(`  ${c.amber('⚠')} ${msg}`);
}

export function fail(msg) {
  console.log(`  ${c.rose('✖')} ${msg}`);
}

export function step(msg) {
  console.log(`  ${c.violet('▸')} ${msg}`);
}

/**
 * Interactive arrow-key selector with fallback for non-TTY pipes.
 */
export async function selectMenu(title, items) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.log('\n' + bold(c.sky(title)));
    items.forEach((item, idx) => {
      console.log(`  ${c.cyan(String(idx + 1))}. ${item.label} ${item.hint ? c.muted(`- ${item.hint}`) : ''}`);
    });
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = await new Promise((resolve) => rl.question(c.sky('\n请输入序号: '), resolve));
    rl.close();
    const num = Number.parseInt(ans.trim(), 10);
    return items[Math.max(0, Math.min(items.length - 1, (Number.isNaN(num) ? 1 : num) - 1))].value;
  }

  return new Promise((resolve) => {
    let cursor = 0;
    const render = (first = false) => {
      if (!first) {
        process.stdout.write(`${ESC}${items.length + 2}A`);
      }
      process.stdout.write(`${ESC}2K${bold(c.sky(`◆ ${title}`))} ${c.muted('(↑/↓ 选择，Enter 确认，数字键直达)')}\n`);
      items.forEach((item, i) => {
        const isActive = i === cursor;
        const badge = isActive ? c.cyan('❯') : ' ';
        const num = c.muted(`[${i + 1}]`);
        const label = isActive ? bold(c.white(item.label)) : c.slate(item.label);
        const hint = item.hint ? (isActive ? c.sky(`  ${item.hint}`) : c.muted(`  ${item.hint}`)) : '';
        const line = `  ${badge} ${num} ${label}${hint}`;
        process.stdout.write(`${ESC}2K${isActive ? c.activeBg(padRight(line, 68)) : line}\n`);
      });
      process.stdout.write(`${ESC}2K\n`);
    };

    readline.emitKeypressEvents(process.stdin);
    const wasRaw = process.stdin.isRaw;
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdout.write(`${ESC}?25l`); // hide cursor

    render(true);

    const cleanup = () => {
      process.stdin.removeListener('keypress', onKey);
      process.stdin.setRawMode(Boolean(wasRaw));
      process.stdout.write(`${ESC}?25h`); // show cursor
    };

    const onKey = (str, key) => {
      if (!key) return;
      if (key.ctrl && key.name === 'c') {
        cleanup();
        process.exit(0);
      }
      if (key.name === 'up' || key.name === 'k') {
        cursor = (cursor - 1 + items.length) % items.length;
        render();
      } else if (key.name === 'down' || key.name === 'j') {
        cursor = (cursor + 1) % items.length;
        render();
      } else if (key.name === 'return') {
        cleanup();
        resolve(items[cursor].value);
      } else if (str && /^[1-9]$/.test(str)) {
        const idx = Number.parseInt(str, 10) - 1;
        if (idx >= 0 && idx < items.length) {
          cursor = idx;
          render();
          cleanup();
          resolve(items[cursor].value);
        }
      }
    };

    process.stdin.on('keypress', onKey);
  });
}

export async function confirmPrompt(question, defaultYes = true) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const suffix = defaultYes ? c.muted('[Y/n]') : c.muted('[y/N]');
  const ans = await new Promise((resolve) => rl.question(`  ${c.sky('?')} ${question} ${suffix} `, resolve));
  rl.close();
  const trimmed = ans.trim().toLowerCase();
  if (!trimmed) return defaultYes;
  return trimmed === 'y' || trimmed === 'yes';
}

export async function inputPrompt(question, defaultVal = '') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const hint = defaultVal ? c.muted(` (${defaultVal})`) : '';
  const ans = await new Promise((resolve) => rl.question(`  ${c.sky('?')} ${question}${hint}: `, resolve));
  rl.close();
  return ans.trim() || defaultVal;
}

export async function pausePrompt(label = '按 Enter 返回主菜单...') {
  if (!process.stdin.isTTY) return;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise((resolve) => rl.question(`\n  ${c.muted(label)}`, resolve));
  rl.close();
}
