#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {
  c,
  bold,
  gradient,
  box,
  info,
  ok,
  warn,
  fail,
  step,
  selectMenu,
  confirmPrompt,
  inputPrompt,
  pausePrompt,
} from '../src/ansi.mjs';
import {
  detectInstallations,
  getUserConfigDir,
  getWindowsBuildInfo,
  isGitHubDesktopRunning,
  closeGitHubDesktop,
} from '../src/locator.mjs';
import { restoreBackup } from '../src/backup.mjs';
import { loadDictionaries } from '../src/patcher/ast-i18n.mjs';
import { applyPatch, LOCALES_DIR } from '../src/patcher/apply.mjs';

const VERSION = '1.0.0';

function renderBanner() {
  console.clear();
  const titleArt = [
    gradient('   ╔══════════════════════════════════════════════════════════════╗'),
    gradient('   ║          ✦  GitHub Chinesechange  v' + VERSION + '  ✦               ║'),
    gradient('   ║    GitHub Desktop 4.0.1+ 静态汉化 · 磨砂视觉个性化引擎      ║'),
    gradient('   ╚══════════════════════════════════════════════════════════════╝'),
  ];
  console.log('\n' + titleArt.join('\n') + '\n');
}

function formatModeLabel(state) {
  if (!state) return c.slate('原版未修改');
  if (state.mode === 'full') return c.emerald('已安装完整版（静态汉化 + 磨砂美化）');
  if (state.mode === 'i18n-only') return c.sky('已安装仅静态汉化');
  if (state.mode === 'theme-only') return c.violet('已安装仅磨砂美化');
  return c.amber(`已打补丁 (${state.mode})`);
}

function renderStatusCard(target, winInfo, dictStats) {
  const lines = [];
  if (target) {
    lines.push(`${c.muted('目标版本')}  ${bold(c.cyan(`GitHub Desktop v${target.version}`))} ${c.muted(`(${target.productName})`)}`);
    lines.push(`${c.muted('安装路径')}  ${c.slate(target.appDir)}`);
    lines.push(`${c.muted('当前状态')}  ${formatModeLabel(target.patchState)}`);
    lines.push(
      `${c.muted('安全备份')}  ${
        target.hasBackup
          ? c.emerald('✔ 已就绪 (.ghcc-backup)')
          : c.amber('尚未创建（首次安装时自动备份）')
      }`
    );
  } else {
    lines.push(`${c.rose('✖ 未自动检测到 GitHub Desktop 安装目录')}`);
    lines.push(`${c.muted('提示')}      请通过菜单选择“手动指定安装路径”`);
  }

  lines.push(
    `${c.muted('系统材质')}  Windows Build ${c.white(String(winInfo.build))} · ${
      winInfo.supportsNativeMaterial
        ? c.emerald('支持原生 Mica / Acrylic 磨砂')
        : c.amber('自动降级为 Web 毛玻璃模式')
    }`
  );
  lines.push(
    `${c.muted('汉化词库')}  ${c.cyan(String(dictStats.files.length))} 个模块 · ${c.white(
      String(dictStats.totalExactMain + dictStats.totalExactRenderer)
    )} 条全中文词条`
  );

  console.log(box(lines, { title: bold(c.sky('系统与环境概览')), width: 72, borderColor: c.indigo }));
  console.log('');
}

async function handleInstall(target, mode, { dryRun = false, skipPrompts = false } = {}) {
  if (!target) {
    fail('未找到有效的 GitHub Desktop 安装目录，请先指定路径。');
    return;
  }

  if (!dryRun && !skipPrompts && isGitHubDesktopRunning()) {
    warn('检测到 GitHub Desktop 正在运行，建议先关闭以防止文件被占用。');
    const shouldClose = await confirmPrompt('是否现在自动关闭 GitHub Desktop？', true);
    if (shouldClose) {
      closeGitHubDesktop();
      ok('已尝试关闭 GitHub Desktop 进程。');
    }
  }

  const modeName =
    mode === 'full'
      ? '完整版（全中文静态汉化 + 高对比磨砂视觉与配色细调）'
      : mode === 'i18n-only'
      ? '仅全中文静态汉化'
      : '仅磨砂视觉与个性化面板';

  console.log('');
  step(`${dryRun ? '[演练模式] ' : ''}正在应用: ${bold(c.cyan(modeName))}`);

  try {
    const res = applyPatch(target, { mode, dryRun });

    if (res.backupCreated) {
      ok('已首次创建官方原版安全备份 (.ghcc-backup)');
    }
    if (mode !== 'theme-only') {
      ok(
        `主进程 main.js 静态汉化完成：替换 ${bold(c.cyan(String(res.mainI18nStats.replacedCount)))} 处（命中 ${res.mainI18nStats.uniqueMatched} 词条 + ${res.mainI18nStats.patternHits} 动态模板）`
      );
      ok(
        `渲染层 renderer.js 静态汉化完成：替换 ${bold(c.cyan(String(res.rendererI18nStats.replacedCount)))} 处（命中 ${res.rendererI18nStats.uniqueMatched} 词条 + ${res.rendererI18nStats.patternHits} 动态模板）`
      );
    }
    if (mode !== 'i18n-only') {
      ok(`视觉与材质引擎注入完成：挂载点 [${c.violet(res.hooksApplied.join(', '))}]`);
    }
    ok(`V8 语法校验通过，总耗时 ${bold(c.emerald(`${res.durationMs} ms`))}`);

    if (!dryRun) {
      console.log('');
      console.log(
        box(
          [
            c.emerald('🎉 安装完成！现在可以启动 GitHub Desktop 体验全新界面。'),
            `${c.muted('个性化入口')}  标题栏右上角 ${bold(c.cyan('[🎨 个性化]'))} 按钮，或快捷键 ${bold(c.sky('Ctrl+Shift+,'))}`,
            `${c.muted('配置路径')}    ${c.slate(path.join(getUserConfigDir(), 'config.json'))}`,
          ],
          { title: bold(c.emerald('完成')), width: 72, borderColor: c.emerald }
        )
      );
    }
  } catch (err) {
    fail(`执行失败：${err.message}`);
  }
}

async function handlePresetConfig() {
  const cfgDir = getUserConfigDir();
  const cfgPath = path.join(cfgDir, 'config.json');
  let current = {};
  if (fs.existsSync(cfgPath)) {
    try {
      current = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    } catch {}
  }

  const theme = await selectMenu('选择默认视觉系统预设（均可在软件内「配色细调」精调）', [
    { value: 'frosted-dark', label: '深邃磨砂 · 暗夜 (Frosted Midnight)', hint: '深石板蓝灰 + 锐利纯白字（推荐）' },
    { value: 'frosted-light', label: '清透霜雪 · 晴昼 (Frosted Daylight)', hint: '洁净霜白 + 墨黑高对比正文' },
    { value: 'nord-frost', label: '北欧冰霜 · Nord', hint: '极夜冷灰蓝 + 雪白正文与冰青' },
    { value: 'tokyo-night', label: '静谧夜蓝 · Tokyo', hint: '深邃夜蓝 + 高清柔白字' },
    { value: 'obsidian-oled', label: '极简纯黑 · OLED', hint: '纯黑高对比 + 翡翠绿强调' },
  ]);

  const material = await selectMenu('选择默认窗口磨砂材质（Win11 原生）', [
    { value: 'acrylic', label: 'Acrylic 亚克力', hint: '强磨砂毛玻璃，透底效果明显（推荐）' },
    { value: 'mica', label: 'Mica 云母', hint: '柔和吸收桌面壁纸色调，极省性能' },
    { value: 'tabbed', label: 'Mica Alt (Tabbed)', hint: '更深沉的 Win11 云母层次' },
    { value: 'none', label: '纯色（关闭透明）', hint: '不透明主题配色，适合高对比度场景' },
  ]);

  const uiFont = await selectMenu('选择默认 UI 字体', [
    { value: 'system-zh', label: 'Windows 现代中文优化', hint: 'Segoe UI Variable + 微软雅黑 UI' },
    { value: 'harmony', label: '鸿蒙黑体 (HarmonyOS Sans SC)', hint: '需本机已安装' },
    { value: 'source-han', label: '思源黑体 (Source Han Sans SC)', hint: '需本机已安装' },
    { value: 'lxgw', label: '霞鹜文楷 (LXGW WenKai)', hint: '文艺清晰手写楷风' },
  ]);

  const next = {
    ...current,
    enabled: true,
    theme,
    material,
    uiFont,
  };
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2), 'utf8');
  ok(`已保存预设配置至 ${c.slate(cfgPath)}（启动后也可在软件内实时微调）`);
}

async function handleRestore(target, { skipPrompts = false } = {}) {
  if (!target) {
    fail('未找到目标安装目录。');
    return;
  }
  if (!skipPrompts) {
    const yes = await confirmPrompt('确定要还原为 GitHub Desktop 官方原版文件吗？（用户主题配置将保留）', true);
    if (!yes) {
      info('已取消还原操作。');
      return;
    }
    if (isGitHubDesktopRunning()) {
      warn('检测到 GitHub Desktop 正在运行，正在尝试关闭...');
      closeGitHubDesktop();
    }
  }

  const res = restoreBackup(target.appDir);
  if (res.restored) {
    ok(`已无损还原以下文件: ${c.cyan(res.files.join(', '))}，并已清理注入模块。`);
  } else {
    warn(res.reason);
  }
}

async function runCliFlags(args) {
  const customIdx = args.indexOf('--path');
  const customPath = customIdx !== -1 ? args[customIdx + 1] : null;
  const installs = detectInstallations(customPath);
  const target = installs[0] || null;
  const dryRun = args.includes('--dry-run');

  if (args.includes('--status')) {
    const winInfo = getWindowsBuildInfo();
    const { stats } = loadDictionaries(LOCALES_DIR);
    renderStatusCard(target, winInfo, stats);
    return true;
  }
  if (args.includes('--install') || args.includes('--full')) {
    await handleInstall(target, 'full', { dryRun, skipPrompts: true });
    return true;
  }
  if (args.includes('--i18n-only')) {
    await handleInstall(target, 'i18n-only', { dryRun, skipPrompts: true });
    return true;
  }
  if (args.includes('--theme-only')) {
    await handleInstall(target, 'theme-only', { dryRun, skipPrompts: true });
    return true;
  }
  if (args.includes('--restore')) {
    await handleRestore(target, { skipPrompts: true });
    return true;
  }
  if (args.includes('--help') || args.includes('-h')) {
    console.log(bold(c.cyan('\nGitHub Chinesechange CLI 参数用法:')));
    console.log('  node bin/cli.mjs                  启动彩色交互式终端（默认）');
    console.log('  node bin/cli.mjs --install        直接安装完整版（汉化 + 磨砂美化）');
    console.log('  node bin/cli.mjs --i18n-only      仅安装静态汉化');
    console.log('  node bin/cli.mjs --theme-only     仅安装磨砂美化引擎');
    console.log('  node bin/cli.mjs --restore        一键无损还原官方原版');
    console.log('  node bin/cli.mjs --dry-run        配合上述安装参数进行安全演练（不写盘）');
    console.log('  node bin/cli.mjs --status         查看本地检测状态');
    console.log('  node bin/cli.mjs --path <dir>     手动指定 GitHub Desktop 目录\n');
    return true;
  }
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    const handled = await runCliFlags(args);
    if (handled) return;
  }

  let customPath = null;
  const winInfo = getWindowsBuildInfo();

  while (true) {
    const installs = detectInstallations(customPath);
    const target = installs[0] || null;
    const { stats } = loadDictionaries(LOCALES_DIR);

    renderBanner();
    renderStatusCard(target, winInfo, stats);

    const action = await selectMenu('请选择操作', [
      { value: 'full', label: '一键安装完整版（推荐）', hint: '静态汉化 + 磨砂质感多视觉系统 + 专属面板' },
      { value: 'i18n-only', label: '仅安装全中文静态汉化包', hint: '全中文词典，保持官方原版外观' },
      { value: 'theme-only', label: '仅安装磨砂美化与个性化面板', hint: '保留英文界面，解锁主题/字体/壁纸' },
      { value: 'preset', label: '预配置默认主题 / 材质 / 字体', hint: '提前选好首次启动的磨砂视觉预设' },
      { value: 'restore', label: '一键无损还原官方原版', hint: '从 .ghcc-backup 恢复并卸载注入模块' },
      { value: 'custom-path', label: '手动指定 GitHub Desktop 路径', hint: '用于自定义安装位置或指定版本号目录' },
      { value: 'exit', label: '退出工具', hint: 'Bye!' },
    ]);

    if (action === 'exit') {
      console.log(`\n  ${gradient('感谢使用 GitHub Chinesechange！欢迎 Star & PR ✦')}\n`);
      break;
    }

    if (action === 'full' || action === 'i18n-only' || action === 'theme-only') {
      await handleInstall(target, action);
      await pausePrompt();
    } else if (action === 'preset') {
      await handlePresetConfig();
      await pausePrompt();
    } else if (action === 'restore') {
      await handleRestore(target);
      await pausePrompt();
    } else if (action === 'custom-path') {
      const entered = await inputPrompt('请输入 app-4.0.x 或 resources\\app 完整路径');
      if (entered) {
        const check = detectInstallations(entered);
        if (check.length) {
          customPath = entered;
          ok(`已切换目标目录至 v${check[0].version}`);
        } else {
          fail('该目录下未找到有效的 GitHub Desktop 文件 (package.json / main.js / renderer.js)。');
        }
      }
      await pausePrompt();
    }
  }
}

main().catch((err) => {
  fail(`发生未预期错误: ${err.message}`);
  process.exit(1);
});
