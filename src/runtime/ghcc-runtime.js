(function () {
  'use strict';

  const CACHE_KEY = 'ghcc:config:v2';
  const presets = window.__GHCC_PRESETS__;
  if (!presets) return;

  let ipcRenderer = null;
  let pathToFileURL = null;
  try {
    ipcRenderer = require('electron').ipcRenderer;
    pathToFileURL = require('node:url').pathToFileURL;
  } catch (err) {
    console.warn('[GHCC] Running without electron bridge:', err);
  }

  let envInfo = { supportsNativeMaterial: true, winBuild: 0, electronVersion: '' };
  let activeTab = 'themes';
  let config = loadCachedConfig();
  let enforcedMode = 'dark';
  let bodyClassObserver = null;

  function loadCachedConfig() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...presets.DEFAULT_CONFIG,
          ...parsed,
          customColors: { ...(parsed.customColors || {}) },
        };
      }
    } catch {}
    return { ...presets.DEFAULT_CONFIG, customColors: {} };
  }

  async function syncLoadConfig() {
    if (!ipcRenderer) return;
    try {
      const [env, diskCfg] = await Promise.all([
        ipcRenderer.invoke('ghcc-get-env'),
        ipcRenderer.invoke('ghcc-read-config'),
      ]);
      if (env) envInfo = env;
      if (diskCfg && typeof diskCfg === 'object' && Object.keys(diskCfg).length > 0) {
        // Migrate removed themes gracefully
        if (diskCfg.theme && !presets.THEMES[diskCfg.theme]) {
          diskCfg.theme = 'frosted-dark';
        }
        config = {
          ...presets.DEFAULT_CONFIG,
          ...diskCfg,
          customColors: { ...(diskCfg.customColors || {}) },
        };
        localStorage.setItem(CACHE_KEY, JSON.stringify(config));
        applyConfig();
      }
    } catch (err) {
      console.warn('[GHCC] IPC config sync skipped:', err);
    }
  }

  let saveTimer = null;
  function saveConfig(immediate = false) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(config));
    } catch {}
    if (!ipcRenderer) return;
    clearTimeout(saveTimer);
    const writeNow = () => {
      ipcRenderer.invoke('ghcc-write-config', config).catch(() => {});
    };
    if (immediate) writeNow();
    else saveTimer = setTimeout(writeNow, 150);
  }

  function toCssFileUrl(filePath) {
    if (!filePath) return '';
    let href = '';
    try {
      if (pathToFileURL) href = pathToFileURL(filePath).href;
    } catch {}
    if (!href) href = `file:///${encodeURI(String(filePath).replace(/\\/g, '/'))}`;
    return href.replace(/"/g, '%22').replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
  }

  function ensureStyleEl(id) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      document.head.appendChild(el);
    }
    return el;
  }

  function ensureBgLayer() {
    let layer = document.getElementById('ghcc-bg-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'ghcc-bg-layer';
      layer.innerHTML = '<div class="ghcc-bg-img"></div><div class="ghcc-bg-dim"></div>';
      document.body.prepend(layer);
    }
    return layer;
  }

  function showToast(msg) {
    let toast = document.getElementById('ghcc-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'ghcc-toast';
      toast.className = 'ghcc-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast.__timer);
    toast.__timer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  function enforceBodyThemeClass(mode) {
    if (!config.enabled || !document.body) return;
    const cls = document.body.classList;
    const wantDark = mode === 'dark';
    const hasDark = cls.contains('theme-dark');
    const hasLight = cls.contains('theme-light');

    // Early-return if already in desired state — guarantees zero redundant DOM mutations
    if (wantDark && hasDark && !hasLight) return;
    if (!wantDark && !hasDark && hasLight) return;

    if (wantDark) {
      if (!hasDark) cls.add('theme-dark');
      if (hasLight) cls.remove('theme-light');
    } else {
      if (hasDark) cls.remove('theme-dark');
      if (!hasLight) cls.add('theme-light');
    }

    // Drain our own mutation record synchronously so observer never re-triggers on self-edits
    if (bodyClassObserver) {
      bodyClassObserver.takeRecords();
    }
  }

  function applyConfig() {
    const { palette, mode } = presets.resolveEffectivePalette(config);
    enforcedMode = mode;

    const styleEl = ensureStyleEl('ghcc-dynamic-vars');
    const customEl = ensureStyleEl('ghcc-custom-css');
    const bgLayer = ensureBgLayer();
    const body = document.body;

    if (!config.enabled) {
      body.classList.remove(
        'ghcc-active',
        'ghcc-translucent',
        'ghcc-bg-sidebar-only',
        'ghcc-ligatures-on',
        'ghcc-ligatures-off'
      );
      styleEl.textContent = '';
      customEl.textContent = '';
      bgLayer.classList.remove('active');
      if (ipcRenderer) ipcRenderer.invoke('ghcc-set-material', 'none', 'system').catch(() => {});
      return;
    }

    body.classList.add('ghcc-active');
    const hasBg = Boolean(config.bgImage && config.bgImage.trim());
    const useNativeGlass = config.material !== 'none' && !hasBg;
    const translucent = useNativeGlass || hasBg;

    body.classList.toggle('ghcc-translucent', translucent);
    body.classList.toggle('ghcc-bg-sidebar-only', hasBg && config.bgScope === 'sidebar-blankslate');
    body.classList.toggle('ghcc-ligatures-on', Boolean(config.codeLigatures));
    body.classList.toggle('ghcc-ligatures-off', !config.codeLigatures);

    enforceBodyThemeClass(mode);

    const completeVars = presets.buildCompleteCssVars(palette, mode, {
      translucent,
      surfaceOpacity: Number(config.surfaceOpacity),
      diffOpacity: Number(config.diffOpacity),
      borderStrength: Number(config.borderStrength ?? 0.14),
    });

    const uiFontObj = presets.UI_FONTS[config.uiFont] || presets.UI_FONTS['system-zh'];
    const uiFontStack =
      config.uiFont === 'custom' && config.uiFontCustom.trim()
        ? `"${config.uiFontCustom.trim()}", "Microsoft YaHei UI", system-ui, sans-serif`
        : uiFontObj.stack;

    const codeFontObj = presets.CODE_FONTS[config.codeFont] || presets.CODE_FONTS.jetbrains;
    const codeFontStack =
      config.codeFont === 'custom' && config.codeFontCustom.trim()
        ? `"${config.codeFontCustom.trim()}", Consolas, monospace`
        : codeFontObj.stack;

    const extraVars = {
      '--ghcc-glass-blur': `${Number(config.glassBlur)}px`,
      '--ghcc-radius': `${Number(config.radius)}px`,
      '--font-family-sans-serif': uiFontStack,
      '--font-family-monospace': codeFontStack,
      '--font-size': `${Number(config.fontSize)}px`,
      '--font-size-sm': `${Math.max(10, Number(config.fontSize) - 1)}px`,
      '--font-size-md': `${Number(config.fontSize) + 2}px`,
    };

    const lines = Object.entries({ ...completeVars, ...extraVars }).map(([k, v]) => `  ${k}: ${v} !important;`);
    styleEl.textContent = `:root, body, body.theme-dark, body.theme-light {\n${lines.join('\n')}\n}`;

    // Background image layer
    if (hasBg) {
      bgLayer.classList.add('active');
      const imgEl = bgLayer.querySelector('.ghcc-bg-img');
      const dimEl = bgLayer.querySelector('.ghcc-bg-dim');
      imgEl.style.backgroundImage = `url("${toCssFileUrl(config.bgImage)}")`;
      imgEl.style.backgroundSize =
        config.bgFit === 'contain' ? 'contain' : config.bgFit === 'fill' ? '100% 100%' : 'cover';
      bgLayer.style.setProperty('--ghcc-bg-blur', `${Number(config.bgBlur)}px`);
      const dimRgb = mode === 'dark' ? '6, 10, 20' : '248, 250, 252';
      dimEl.style.background = `rgba(${dimRgb}, ${Number(config.bgDim)})`;
    } else {
      bgLayer.classList.remove('active');
    }

    customEl.textContent = config.customCss || '';

    // Sync Windows 11 native DWM material & dark/light backdrop!
    if (ipcRenderer) {
      const targetMat = hasBg ? 'none' : config.material;
      ipcRenderer.invoke('ghcc-set-material', targetMat, mode).catch(() => {});
    }
  }

  /* ---------- Safe Dynamic Chinese Fallback (Relative Time & Counters) ---------- */
  const DYNAMIC_ZH_RULES = [
    [/^just now$/i, '刚刚'],
    [/^a few seconds ago$/i, '几秒前'],
    [/^(\d+)\s+seconds? ago$/i, '$1 秒前'],
    [/^a minute ago$/i, '1 分钟前'],
    [/^(\d+)\s+minutes? ago$/i, '$1 分钟前'],
    [/^an hour ago$/i, '1 小时前'],
    [/^(\d+)\s+hours? ago$/i, '$1 小时前'],
    [/^yesterday$/i, '昨天'],
    [/^a day ago$/i, '1 天前'],
    [/^(\d+)\s+days? ago$/i, '$1 天前'],
    [/^last week$/i, '上周'],
    [/^(\d+)\s+weeks? ago$/i, '$1 周前'],
    [/^a month ago$/i, '1 个月前'],
    [/^last month$/i, '上个月'],
    [/^(\d+)\s+months? ago$/i, '$1 个月前'],
    [/^a year ago$/i, '1 年前'],
    [/^last year$/i, '去年'],
    [/^(\d+)\s+years? ago$/i, '$1 年前'],
    [/^(\d+)\s+changed files?$/i, '$1 个已更改文件'],
    [/^(\d+)\s+files? changed$/i, '$1 个文件已更改'],
    [/^(\d+)\s+commits?$/i, '$1 个提交'],
    [/^(\d+)\s+commits? ahead$/i, '领先远程 $1 个提交'],
    [/^(\d+)\s+commits? behind$/i, '落后远程 $1 个提交'],
    [/^Last fetched (.+)$/i, '上次获取：$1'],
    [/^Commit to (.+)$/, '提交到 $1'],
    [/^Push (\d+) commits? to (.+)$/i, '推送 $1 个提交到 $2'],
    [/^Pull (\d+) commits? from (.+)$/i, '从 $2 拉取 $1 个提交'],
    [/^Fetch (.+)$/, '获取 $1'],
    [/^Pull (.+)$/, '拉取 $1'],
    [/^Push (.+)$/, '推送 $1'],
    [/^Open in (.+)$/, '在 $1 中打开'],
    [/^Show in Explorer$/i, '在资源管理器中显示'],
    [/^View on GitHub$/i, '在 GitHub 上查看'],
    [/^Publish branch$/i, '发布分支'],
    [/^Publish repository$/i, '发布仓库'],
    [/^No local changes$/i, '当前没有本地更改'],
    [/^Install a text editor$/i, '安装代码编辑器'],
    [/^Create a branch$/i, '创建新分支'],
    [/^Edit a file$/i, '编辑一个文件'],
    [/^Make a commit$/i, '提交一次更改'],
    [/^Push to GitHub$/i, '推送到 GitHub'],
    [/^Open a pull request$/i, '发起拉取请求'],
  ];

  const SKIP_SELECTOR =
    '.CodeMirror, .diff-container, .diff-wrapper, pre, code, input, textarea, #ghcc-modal-backdrop, .commit-summary, .commit-title, .commit-message, .summary, .filename, .path, .branch-name, .repo-name, .pull-request-title, .ref-component, .sha, .markdown-body, .list-item .name';

  function translateDynamicSubtree(root) {
    if (!config.enableDynamicZh || !root) return;
    if (root.nodeType === Node.ELEMENT_NODE && root.closest && root.closest(SKIP_SELECTOR)) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP_SELECTOR)) continue;
      const raw = node.nodeValue;
      if (!raw || raw.length < 3 || raw.length > 90) continue;
      const trimmed = raw.trim();
      if (!trimmed || !/[A-Za-z]/.test(trimmed)) continue;

      for (const [re, rep] of DYNAMIC_ZH_RULES) {
        if (re.test(trimmed)) {
          const next = trimmed.replace(re, rep);
          if (next !== trimmed) {
            node.nodeValue = raw.replace(trimmed, next);
          }
          break;
        }
      }
    }
  }

  /* ---------- Exclusive Titlebar Entry Injection ---------- */
  function mountTitlebarTrigger() {
    const titleBar = document.getElementById('desktop-app-title-bar');
    if (!titleBar || document.getElementById('ghcc-trigger-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'ghcc-trigger-btn';
    btn.type = 'button';
    btn.title = 'GitHub Chinesechange 外观与个性化设置 (Ctrl+Shift+,)';
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 2a10 10 0 0 0 0 20 2.5 2.5 0 0 0 2.5-2.5c0-.6-.2-1.1-.6-1.5-.4-.4-.6-.9-.6-1.5a2 2 0 0 1 2-2h2.2A4.5 4.5 0 0 0 22 10c0-4.4-4.5-8-10-8Z"/>
        <circle cx="8.5" cy="9.5" r="1.2" fill="currentColor"/>
        <circle cx="12" cy="7.5" r="1.2" fill="currentColor"/>
        <circle cx="15.5" cy="9.5" r="1.2" fill="currentColor"/>
        <circle cx="7.5" cy="13.5" r="1.2" fill="currentColor"/>
      </svg>
      <span>个性化</span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openSettingsModal();
    });

    const controls = titleBar.querySelector('.window-controls');
    if (controls) titleBar.insertBefore(btn, controls);
    else titleBar.appendChild(btn);
  }

  /* ---------- 6-Tab Personalization Panel UI ---------- */
  function ensureModal() {
    let backdrop = document.getElementById('ghcc-modal-backdrop');
    if (backdrop) return backdrop;

    backdrop = document.createElement('div');
    backdrop.id = 'ghcc-modal-backdrop';
    backdrop.innerHTML = `
      <div id="ghcc-modal" role="dialog" aria-label="GitHub Chinesechange 个性化设置">
        <div class="ghcc-header">
          <div class="ghcc-header-title">
            <div class="ghcc-logo-badge">汉</div>
            <div>
              <h2>GitHub Chinesechange · 外观与个性化中心</h2>
              <div class="ghcc-header-sub">全中文静态汉化 + 高对比磨砂引擎 + 自由配色细调（所有改动实时生效）</div>
            </div>
          </div>
          <button class="ghcc-close-btn" id="ghcc-close-modal" title="关闭 (Esc)">✕</button>
        </div>
        <div class="ghcc-body">
          <nav class="ghcc-nav" id="ghcc-nav">
            <button class="ghcc-nav-btn" data-tab="themes">🎨 视觉预设</button>
            <button class="ghcc-nav-btn" data-tab="tuner">🎛️ 配色细调</button>
            <button class="ghcc-nav-btn" data-tab="material">🧊 磨砂材质</button>
            <button class="ghcc-nav-btn" data-tab="background">🖼️ 自定义背景</button>
            <button class="ghcc-nav-btn" data-tab="typography">🔤 字体排版</button>
            <button class="ghcc-nav-btn" data-tab="advanced">⚙️ 高级与导入</button>
          </nav>
          <div class="ghcc-content" id="ghcc-content"></div>
        </div>
        <div class="ghcc-footer">
          <span id="ghcc-env-badge">配置自动保存 · 快捷键 Ctrl+Shift+,</span>
          <div style="display:flex;gap:10px;align-items:center;">
            <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
              <input type="checkbox" id="ghcc-master-toggle" />
              <span>启用美化引擎</span>
            </label>
            <button class="ghcc-btn ghcc-btn-primary" id="ghcc-done-btn">完成</button>
          </div>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSettingsModal();
    });
    backdrop.querySelector('#ghcc-close-modal').addEventListener('click', closeSettingsModal);
    backdrop.querySelector('#ghcc-done-btn').addEventListener('click', closeSettingsModal);

    backdrop.querySelector('#ghcc-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('.ghcc-nav-btn');
      if (!btn) return;
      activeTab = btn.dataset.tab;
      renderModalContent();
    });

    const masterToggle = backdrop.querySelector('#ghcc-master-toggle');
    masterToggle.addEventListener('change', () => {
      config.enabled = masterToggle.checked;
      applyConfig();
      saveConfig(true);
      showToast(config.enabled ? '已启用磨砂美化引擎' : '已切换回官方原版样式（全中文汉化保留）');
    });

    document.body.appendChild(backdrop);
    return backdrop;
  }

  function openSettingsModal() {
    const backdrop = ensureModal();
    backdrop.classList.add('open');
    renderModalContent();
  }

  function closeSettingsModal() {
    const backdrop = document.getElementById('ghcc-modal-backdrop');
    if (backdrop) backdrop.classList.remove('open');
  }

  function renderModalContent() {
    const backdrop = document.getElementById('ghcc-modal-backdrop');
    if (!backdrop) return;

    backdrop.querySelector('#ghcc-master-toggle').checked = Boolean(config.enabled);
    const badge = backdrop.querySelector('#ghcc-env-badge');
    if (envInfo.winBuild) {
      badge.textContent = `Win11 Build ${envInfo.winBuild} · ${
        envInfo.supportsNativeMaterial ? '原生 DWM 磨砂已就绪' : 'Web 毛玻璃模式'
      } · 快捷键 Ctrl+Shift+,`;
    }

    backdrop.querySelectorAll('.ghcc-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });

    const host = backdrop.querySelector('#ghcc-content');

    if (activeTab === 'themes') {
      const cards = Object.values(presets.THEMES)
        .map(
          (t) => `
          <button class="ghcc-theme-card ${config.theme === t.id ? 'active' : ''}" data-theme="${t.id}">
            <div class="ghcc-theme-swatches">
              ${t.swatches.map((hex) => `<span class="ghcc-swatch" style="background:${hex}"></span>`).join('')}
            </div>
            <div class="ghcc-theme-name">
              <span>${t.name}</span>
              <span class="ghcc-theme-tag">${t.mode === 'dark' ? '深色' : '浅色'}</span>
            </div>
            <div class="ghcc-theme-desc">${t.desc}</div>
          </button>`
        )
        .join('');

      host.innerHTML = `
        <div>
          <h3 class="ghcc-section-title">高对比度精品视觉系统</h3>
          <p class="ghcc-hint">每套预设均完整适配全部界面控件并自动同步 Win11 深/浅色磨砂底板。选中后可前往左侧「配色细调」按个人喜好精调每个颜色。</p>
          <div class="ghcc-theme-grid">${cards}</div>
        </div>
      `;

      host.querySelectorAll('.ghcc-theme-card').forEach((card) => {
        card.addEventListener('click', () => {
          config.theme = card.dataset.theme;
          config.customColors = {};
          config.customMode = 'auto';
          applyConfig();
          saveConfig(true);
          renderModalContent();
          showToast(`已切换主题：${presets.THEMES[config.theme].name}`);
        });
      });
      return;
    }

    if (activeTab === 'tuner') {
      const { preset, palette, mode } = presets.resolveEffectivePalette(config);
      const ratio = presets.contrastRatio(palette.text, palette.surface);
      const ratioText = ratio.toFixed(2);
      const badgeCls = ratio >= 7 ? 'good' : ratio >= 4.5 ? 'good' : ratio >= 3 ? 'warn' : 'bad';
      const badgeLabel =
        ratio >= 7
          ? `对比度 ${ratioText}:1 · 极清晰 (AAA)`
          : ratio >= 4.5
          ? `对比度 ${ratioText}:1 · 清晰 (AA)`
          : ratio >= 3
          ? `对比度 ${ratioText}:1 · 偏低，建议加深文字或底色反差`
          : `对比度 ${ratioText}:1 · 过低！文字会看不清`;

      const colorFields = [
        { key: 'bg', label: '主窗口底色', sub: '整体窗口背景基调' },
        { key: 'surface', label: '侧栏 / 卡片 / 工具栏底色', sub: '文件列表、顶部栏、输入框与弹窗表面' },
        { key: 'text', label: '主正文文字色', sub: '菜单、列表、标题与正文颜色' },
        { key: 'textSecondary', label: '次要说明文字色', sub: '提示、时间、路径与辅助标签颜色' },
        { key: 'accent', label: '主题强调色', sub: '主按钮、选中态、链接与当前标签高亮（自动适配按钮文字色）' },
        { key: 'diffBg', label: '代码差异区底色', sub: '右侧代码对比面板的专属背景色' },
      ];

      host.innerHTML = `
        <div>
          <h3 class="ghcc-section-title">自由配色细调（基于：${preset.name}）</h3>
          <p class="ghcc-hint">支持任意颜色自由微调，右侧实时计算 WCAG 对比度，确保怎么调都不会再出现看不清文字的情况。</p>

          <div class="ghcc-contrast-banner" id="ghcc-contrast-banner">
            <div class="ghcc-contrast-sample" id="ghcc-contrast-sample" style="background:${palette.surface};color:${palette.text};">
              正文预览：提交 3 个文件更改 · <span style="color:${palette.accent}">强调高亮</span>
            </div>
            <span class="ghcc-contrast-badge ${badgeCls}" id="ghcc-contrast-badge">${badgeLabel}</span>
          </div>
        </div>

        <div class="ghcc-card">
          ${colorFields
            .map(
              (f) => `
            <div class="ghcc-row">
              <div>
                <label>${f.label}</label>
                <div class="ghcc-row-sub">${f.sub}</div>
              </div>
              <div class="ghcc-color-control">
                <input type="color" class="ghcc-color-picker" data-ckey="${f.key}" value="${palette[f.key]}" />
                <input type="text" class="ghcc-hex-input" data-hkey="${f.key}" value="${palette[f.key]}" maxlength="7" />
              </div>
            </div>`
            )
            .join('')}

          <div class="ghcc-row" style="border-top:1px solid var(--ghcc-glass-border);padding-top:10px;">
            <div>
              <label>基础深浅模式（联动 Win11 磨砂玻璃与 Diff 语法色）</label>
              <div class="ghcc-row-sub">当前生效：${mode === 'dark' ? '深色底板' : '浅色底板'}</div>
            </div>
            <select class="ghcc-select" id="ghcc-custom-mode" style="min-width:150px;">
              <option value="auto" ${config.customMode === 'auto' ? 'selected' : ''}>自动按底色判断</option>
              <option value="dark" ${config.customMode === 'dark' ? 'selected' : ''}>强制深色模式</option>
              <option value="light" ${config.customMode === 'light' ? 'selected' : ''}>强制浅色模式</option>
            </select>
          </div>

          <div class="ghcc-row">
            <div>
              <label>边框微光强度</label>
            </div>
            <div class="ghcc-slider-wrap">
              <input type="range" id="ghcc-border-str" min="0.04" max="0.32" step="0.02" value="${config.borderStrength ?? 0.14}" />
              <span class="ghcc-slider-val" id="ghcc-border-str-v">${Math.round((config.borderStrength ?? 0.14) * 100)}%</span>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;">
            <button class="ghcc-btn" id="ghcc-reset-palette">还原「${preset.name}」默认配色</button>
          </div>
        </div>
      `;

      const updateContrastPreview = () => {
        const cur = presets.resolveEffectivePalette(config);
        const r = presets.contrastRatio(cur.palette.text, cur.palette.surface);
        const sample = host.querySelector('#ghcc-contrast-sample');
        const pill = host.querySelector('#ghcc-contrast-badge');
        if (sample) {
          sample.style.background = cur.palette.surface;
          sample.style.color = cur.palette.text;
          sample.innerHTML = `正文预览：提交 3 个文件更改 · <span style="color:${cur.palette.accent}">强调高亮</span>`;
        }
        if (pill) {
          pill.className = `ghcc-contrast-badge ${r >= 4.5 ? 'good' : r >= 3 ? 'warn' : 'bad'}`;
          pill.textContent =
            r >= 7
              ? `对比度 ${r.toFixed(2)}:1 · 极清晰 (AAA)`
              : r >= 4.5
              ? `对比度 ${r.toFixed(2)}:1 · 清晰 (AA)`
              : r >= 3
              ? `对比度 ${r.toFixed(2)}:1 · 偏低，建议加大反差`
              : `对比度 ${r.toFixed(2)}:1 · 过低！文字会看不清`;
        }
      };

      host.querySelectorAll('.ghcc-color-picker').forEach((picker) => {
        picker.addEventListener('input', () => {
          const key = picker.dataset.ckey;
          config.customColors[key] = picker.value;
          const hexInput = host.querySelector(`[data-hkey="${key}"]`);
          if (hexInput) hexInput.value = picker.value;
          applyConfig();
          saveConfig();
          updateContrastPreview();
        });
      });

      host.querySelectorAll('.ghcc-hex-input').forEach((inp) => {
        inp.addEventListener('change', () => {
          const key = inp.dataset.hkey;
          const norm = presets.normalizeHex(inp.value, '');
          if (!norm) {
            const cur = presets.resolveEffectivePalette(config);
            inp.value = cur.palette[key];
            return;
          }
          config.customColors[key] = norm;
          const picker = host.querySelector(`[data-ckey="${key}"]`);
          if (picker) picker.value = norm;
          applyConfig();
          saveConfig(true);
          updateContrastPreview();
        });
      });

      host.querySelector('#ghcc-custom-mode').addEventListener('change', (e) => {
        config.customMode = e.target.value;
        applyConfig();
        saveConfig(true);
        renderModalContent();
      });

      bindSlider(
        host,
        '#ghcc-border-str',
        '#ghcc-border-str-v',
        (v) => `${Math.round(v * 100)}%`,
        (v) => (config.borderStrength = v)
      );

      host.querySelector('#ghcc-reset-palette').addEventListener('click', () => {
        config.customColors = {};
        config.customMode = 'auto';
        config.borderStrength = 0.14;
        applyConfig();
        saveConfig(true);
        renderModalContent();
        showToast('已还原当前预设默认配色');
      });
      return;
    }

    if (activeTab === 'material') {
      const materials = [
        { id: 'acrylic', label: 'Acrylic 亚克力（细腻磨砂）' },
        { id: 'mica', label: 'Mica 云母（柔和桌面透色）' },
        { id: 'tabbed', label: 'Mica Alt（深层云母）' },
        { id: 'none', label: '纯色（关闭透明，最高清晰度）' },
      ];

      host.innerHTML = `
        <div>
          <h3 class="ghcc-section-title">Windows 11 原生窗口材质</h3>
          <p class="ghcc-hint">
            已自动同步系统深/浅色磨砂底板：深色主题对应暗黑磨砂玻璃，浅色主题对应亮白霜雾玻璃，不再泛白糊字。
          </p>
          <div class="ghcc-card">
            <div class="ghcc-pill-group">
              ${materials
                .map(
                  (m) =>
                    `<button class="ghcc-pill ${config.material === m.id ? 'active' : ''}" data-mat="${m.id}">${m.label}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div>
          <h3 class="ghcc-section-title">透明度与质感参数</h3>
          <div class="ghcc-card">
            <div class="ghcc-row">
              <div>
                <label>界面表面不透明度</label>
                <div class="ghcc-row-sub">推荐 82% - 92%，既保留通透磨砂感又保证文字清晰锐利</div>
              </div>
              <div class="ghcc-slider-wrap">
                <input type="range" id="ghcc-op" min="0.5" max="1" step="0.02" value="${config.surfaceOpacity}" />
                <span class="ghcc-slider-val" id="ghcc-op-v">${Math.round(config.surfaceOpacity * 100)}%</span>
              </div>
            </div>

            <div class="ghcc-row">
              <div>
                <label>代码差异区可读性保护</label>
                <div class="ghcc-row-sub">独立提高代码对比面板的不透明度，避免花哨伤眼</div>
              </div>
              <div class="ghcc-slider-wrap">
                <input type="range" id="ghcc-diff-op" min="0.65" max="1" step="0.02" value="${config.diffOpacity}" />
                <span class="ghcc-slider-val" id="ghcc-diff-op-v">${Math.round(config.diffOpacity * 100)}%</span>
              </div>
            </div>

            <div class="ghcc-row">
              <div>
                <label>毛玻璃模糊半径</label>
              </div>
              <div class="ghcc-slider-wrap">
                <input type="range" id="ghcc-blur" min="0" max="36" step="1" value="${config.glassBlur}" />
                <span class="ghcc-slider-val" id="ghcc-blur-v">${config.glassBlur}px</span>
              </div>
            </div>

            <div class="ghcc-row">
              <div>
                <label>全局组件圆角</label>
              </div>
              <div class="ghcc-slider-wrap">
                <input type="range" id="ghcc-radius" min="0" max="14" step="1" value="${config.radius}" />
                <span class="ghcc-slider-val" id="ghcc-radius-v">${config.radius}px</span>
              </div>
            </div>
          </div>
        </div>
      `;

      host.querySelectorAll('[data-mat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          config.material = btn.dataset.mat;
          applyConfig();
          saveConfig(true);
          renderModalContent();
          showToast(`已切换材质：${btn.textContent}`);
        });
      });

      bindSlider(host, '#ghcc-op', '#ghcc-op-v', (v) => `${Math.round(v * 100)}%`, (v) => (config.surfaceOpacity = v));
      bindSlider(host, '#ghcc-diff-op', '#ghcc-diff-op-v', (v) => `${Math.round(v * 100)}%`, (v) => (config.diffOpacity = v));
      bindSlider(host, '#ghcc-blur', '#ghcc-blur-v', (v) => `${v}px`, (v) => (config.glassBlur = v));
      bindSlider(host, '#ghcc-radius', '#ghcc-radius-v', (v) => `${v}px`, (v) => (config.radius = v));
      return;
    }

    if (activeTab === 'background') {
      const hasBg = Boolean(config.bgImage && config.bgImage.trim());
      const previewStyle = hasBg ? `background-image:url("${toCssFileUrl(config.bgImage)}")` : '';

      host.innerHTML = `
        <div>
          <h3 class="ghcc-section-title">自定义本地背景图</h3>
          <p class="ghcc-hint">可导入本地高清壁纸，配合背景模糊与遮罩暗化，轻松兼顾个性壁纸与清晰阅读。</p>
          <div class="ghcc-card">
            <div class="ghcc-bg-preview" style='${previewStyle}'>
              ${hasBg ? '' : '<span>暂未设置背景图（当前使用原生磨砂材质或纯色）</span>'}
            </div>
            <div class="ghcc-row">
              <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:360px;font-size:11.5px;color:var(--ghcc-modal-subtext);">
                ${hasBg ? escapeHtml(config.bgImage) : '未选择文件'}
              </div>
              <div style="display:flex;gap:8px;flex-shrink:0;">
                <button class="ghcc-btn ghcc-btn-primary" id="ghcc-pick-bg">选择本地图片…</button>
                ${hasBg ? '<button class="ghcc-btn ghcc-btn-danger" id="ghcc-clear-bg">清除背景</button>' : ''}
              </div>
            </div>
          </div>
        </div>

        <div class="ghcc-card">
          <div class="ghcc-row">
            <div>
              <label>背景显示范围</label>
            </div>
            <select class="ghcc-select" id="ghcc-bg-scope">
              <option value="full" ${config.bgScope === 'full' ? 'selected' : ''}>全局界面透底</option>
              <option value="sidebar-blankslate" ${config.bgScope === 'sidebar-blankslate' ? 'selected' : ''}>仅侧边栏与空白页（代码区纯色）</option>
            </select>
          </div>

          <div class="ghcc-row">
            <div>
              <label>图片填充方式</label>
            </div>
            <select class="ghcc-select" id="ghcc-bg-fit">
              <option value="cover" ${config.bgFit === 'cover' ? 'selected' : ''}>等比铺满裁切 (Cover)</option>
              <option value="contain" ${config.bgFit === 'contain' ? 'selected' : ''}>完整适应居中 (Contain)</option>
              <option value="fill" ${config.bgFit === 'fill' ? 'selected' : ''}>拉伸填充 (Fill)</option>
            </select>
          </div>

          <div class="ghcc-row">
            <div>
              <label>背景图模糊度</label>
            </div>
            <div class="ghcc-slider-wrap">
              <input type="range" id="ghcc-bg-blur" min="0" max="32" step="1" value="${config.bgBlur}" />
              <span class="ghcc-slider-val" id="ghcc-bg-blur-v">${config.bgBlur}px</span>
            </div>
          </div>

          <div class="ghcc-row">
            <div>
              <label>遮罩暗化 / 雾化强度</label>
            </div>
            <div class="ghcc-slider-wrap">
              <input type="range" id="ghcc-bg-dim" min="0" max="0.92" step="0.02" value="${config.bgDim}" />
              <span class="ghcc-slider-val" id="ghcc-bg-dim-v">${Math.round(config.bgDim * 100)}%</span>
            </div>
          </div>
        </div>
      `;

      host.querySelector('#ghcc-pick-bg').addEventListener('click', async () => {
        if (!ipcRenderer) return;
        const picked = await ipcRenderer.invoke('ghcc-pick-background');
        if (picked) {
          config.bgImage = picked;
          applyConfig();
          saveConfig(true);
          renderModalContent();
          showToast('背景图片已应用');
        }
      });

      const clearBtn = host.querySelector('#ghcc-clear-bg');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          config.bgImage = '';
          applyConfig();
          saveConfig(true);
          renderModalContent();
          showToast('已清除自定义背景');
        });
      }

      host.querySelector('#ghcc-bg-scope').addEventListener('change', (e) => {
        config.bgScope = e.target.value;
        applyConfig();
        saveConfig(true);
      });

      host.querySelector('#ghcc-bg-fit').addEventListener('change', (e) => {
        config.bgFit = e.target.value;
        applyConfig();
        saveConfig(true);
      });

      bindSlider(host, '#ghcc-bg-blur', '#ghcc-bg-blur-v', (v) => `${v}px`, (v) => (config.bgBlur = v));
      bindSlider(host, '#ghcc-bg-dim', '#ghcc-bg-dim-v', (v) => `${Math.round(v * 100)}%`, (v) => (config.bgDim = v));
      return;
    }

    if (activeTab === 'typography') {
      const uiOptions = Object.entries(presets.UI_FONTS)
        .map(([k, f]) => `<option value="${k}" ${config.uiFont === k ? 'selected' : ''}>${f.label}</option>`)
        .join('');
      const codeOptions = Object.entries(presets.CODE_FONTS)
        .map(([k, f]) => `<option value="${k}" ${config.codeFont === k ? 'selected' : ''}>${f.label}</option>`)
        .join('');

      host.innerHTML = `
        <div>
          <h3 class="ghcc-section-title">界面与代码字体系统</h3>
          <p class="ghcc-hint">独立定制中文字体与代码等宽字体，优化 Windows 屏幕渲染清晰度。</p>
          <div class="ghcc-card">
            <div class="ghcc-row">
              <div>
                <label>界面字体</label>
                <div class="ghcc-row-sub">未安装时自动平滑回退至微软雅黑 UI</div>
              </div>
              <select class="ghcc-select" id="ghcc-ui-font">${uiOptions}</select>
            </div>

            ${
              config.uiFont === 'custom'
                ? `<div class="ghcc-row">
                    <label>自定义界面字体名称</label>
                    <input class="ghcc-input" id="ghcc-ui-font-custom" placeholder="例如：HarmonyOS Sans SC" value="${escapeHtml(config.uiFontCustom)}" />
                  </div>`
                : ''
            }

            <div class="ghcc-row">
              <div>
                <label>代码 / 差异对比等宽字体</label>
              </div>
              <select class="ghcc-select" id="ghcc-code-font">${codeOptions}</select>
            </div>

            ${
              config.codeFont === 'custom'
                ? `<div class="ghcc-row">
                    <label>自定义代码字体名称</label>
                    <input class="ghcc-input" id="ghcc-code-font-custom" placeholder="例如：Sarasa Mono SC" value="${escapeHtml(config.codeFontCustom)}" />
                  </div>`
                : ''
            }

            <div class="ghcc-row">
              <div>
                <label>全局基准字号</label>
              </div>
              <div class="ghcc-slider-wrap">
                <input type="range" id="ghcc-font-size" min="11" max="16" step="0.5" value="${config.fontSize}" />
                <span class="ghcc-slider-val" id="ghcc-font-size-v">${config.fontSize}px</span>
              </div>
            </div>

            <div class="ghcc-row">
              <div>
                <label>启用编程字体连字 (Ligatures)</label>
              </div>
              <input type="checkbox" id="ghcc-ligatures" ${config.codeLigatures ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--ghcc-accent);cursor:pointer;" />
            </div>
          </div>
        </div>
      `;

      host.querySelector('#ghcc-ui-font').addEventListener('change', (e) => {
        config.uiFont = e.target.value;
        applyConfig();
        saveConfig(true);
        renderModalContent();
      });

      host.querySelector('#ghcc-code-font').addEventListener('change', (e) => {
        config.codeFont = e.target.value;
        applyConfig();
        saveConfig(true);
        renderModalContent();
      });

      const uiCustom = host.querySelector('#ghcc-ui-font-custom');
      if (uiCustom) {
        uiCustom.addEventListener('input', (e) => {
          config.uiFontCustom = e.target.value;
          applyConfig();
          saveConfig();
        });
      }

      const codeCustom = host.querySelector('#ghcc-code-font-custom');
      if (codeCustom) {
        codeCustom.addEventListener('input', (e) => {
          config.codeFontCustom = e.target.value;
          applyConfig();
          saveConfig();
        });
      }

      bindSlider(host, '#ghcc-font-size', '#ghcc-font-size-v', (v) => `${v}px`, (v) => (config.fontSize = v));

      host.querySelector('#ghcc-ligatures').addEventListener('change', (e) => {
        config.codeLigatures = e.target.checked;
        applyConfig();
        saveConfig(true);
      });
      return;
    }

    if (activeTab === 'advanced') {
      host.innerHTML = `
        <div class="ghcc-card">
          <div class="ghcc-row">
            <div>
              <label>动态文案全中文兜底（相对时间、动态计数等）</label>
              <div class="ghcc-row-sub">自动将 “5 minutes ago”、“3 changed files” 等动态生成文案实时转为中文（绝不触碰代码区）</div>
            </div>
            <input type="checkbox" id="ghcc-dynamic-zh" ${config.enableDynamicZh ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--ghcc-accent);cursor:pointer;" />
          </div>
        </div>

        <div>
          <h3 class="ghcc-section-title">自定义 CSS 片段</h3>
          <textarea class="ghcc-textarea" id="ghcc-custom-css-input" placeholder="/* 可直接编写 CSS 覆写任意元素样式，实时生效 */">${escapeHtml(config.customCss)}</textarea>
        </div>

        <div class="ghcc-card">
          <div class="ghcc-row">
            <div>
              <label>配置分享与重置</label>
              <div class="ghcc-row-sub">可复制当前配色方案 JSON 分享，或粘贴他人方案一键导入</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="ghcc-btn" id="ghcc-export-btn">复制配置 JSON</button>
              <button class="ghcc-btn" id="ghcc-import-btn">导入 JSON</button>
              <button class="ghcc-btn ghcc-btn-danger" id="ghcc-reset-btn">恢复出厂默认</button>
            </div>
          </div>
        </div>
      `;

      host.querySelector('#ghcc-dynamic-zh').addEventListener('change', (e) => {
        config.enableDynamicZh = e.target.checked;
        saveConfig(true);
        if (config.enableDynamicZh) translateDynamicSubtree(document.body);
        showToast(config.enableDynamicZh ? '已开启全中文动态兜底' : '已关闭动态兜底');
      });

      host.querySelector('#ghcc-custom-css-input').addEventListener('input', (e) => {
        config.customCss = e.target.value;
        applyConfig();
        saveConfig();
      });

      host.querySelector('#ghcc-export-btn').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
          showToast('已复制个性化配置 JSON 到剪贴板');
        } catch {
          showToast('剪贴板写入失败');
        }
      });

      host.querySelector('#ghcc-import-btn').addEventListener('click', () => {
        const raw = window.prompt('请粘贴 GitHub Chinesechange 配置 JSON：');
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          config = { ...presets.DEFAULT_CONFIG, ...parsed, customColors: { ...(parsed.customColors || {}) } };
          applyConfig();
          saveConfig(true);
          renderModalContent();
          showToast('配置导入成功！');
        } catch (err) {
          showToast(`JSON 格式无效：${err.message}`);
        }
      });

      host.querySelector('#ghcc-reset-btn').addEventListener('click', () => {
        config = { ...presets.DEFAULT_CONFIG, customColors: {} };
        applyConfig();
        saveConfig(true);
        renderModalContent();
        showToast('已恢复默认高对比度磨砂配置');
      });
    }
  }

  function bindSlider(host, inputSel, valSel, formatFn, onChange) {
    const input = host.querySelector(inputSel);
    const val = host.querySelector(valSel);
    if (!input) return;
    input.addEventListener('input', () => {
      const num = Number(input.value);
      if (val) val.textContent = formatFn(num);
      onChange(num);
      applyConfig();
      saveConfig();
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bootstrap() {
    applyConfig();
    mountTitlebarTrigger();
    translateDynamicSubtree(document.body);
    syncLoadConfig();

    // 1. Lock body.theme-dark against React's native <AppTheme> overwrites (guarded & record-drained)
    let classEnforceTimer = null;
    bodyClassObserver = new MutationObserver(() => {
      if (!config.enabled) return;
      const cls = document.body.classList;
      const needFix =
        enforcedMode === 'dark'
          ? !cls.contains('theme-dark') || cls.contains('theme-light')
          : cls.contains('theme-dark') || !cls.contains('theme-light');
      if (!needFix) return;
      clearTimeout(classEnforceTimer);
      classEnforceTimer = setTimeout(() => enforceBodyThemeClass(enforcedMode), 0);
    });
    bodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    // 2. Keep titlebar trigger mounted + translate newly mounted dynamic UI text
    let dynTimer = null;
    const pendingRoots = new Set();
    const domObserver = new MutationObserver((mutations) => {
      if (!document.getElementById('ghcc-trigger-btn')) {
        mountTitlebarTrigger();
      }
      if (!config.enableDynamicZh) return;
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (n.nodeType === Node.ELEMENT_NODE) pendingRoots.add(n);
        }
      }
      if (pendingRoots.size > 0 && !dynTimer) {
        dynTimer = setTimeout(() => {
          dynTimer = null;
          for (const node of pendingRoots) {
            if (document.body.contains(node)) translateDynamicSubtree(node);
          }
          pendingRoots.clear();
        }, 60);
      }
    });
    domObserver.observe(document.body, { childList: true, subtree: true });

    if (ipcRenderer) {
      ipcRenderer.on('ghcc-open-settings', () => openSettingsModal());
    }

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === ',') {
        e.preventDefault();
        openSettingsModal();
      } else if (e.key === 'Escape') {
        closeSettingsModal();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();
