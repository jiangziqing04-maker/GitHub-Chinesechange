(function () {
  'use strict';

  /* ---------- Color Utilities & WCAG 2.1 Contrast Calculator ---------- */
  function normalizeHex(hex, fallback = '#131926') {
    if (typeof hex !== 'string') return fallback;
    const clean = hex.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
      return (
        '#' +
        clean[1] + clean[1] +
        clean[2] + clean[2] +
        clean[3] + clean[3]
      ).toLowerCase();
    }
    return fallback;
  }

  function hexToRgb(hex) {
    const h = normalizeHex(hex);
    return {
      r: Number.parseInt(h.slice(1, 3), 16),
      g: Number.parseInt(h.slice(3, 5), 16),
      b: Number.parseInt(h.slice(5, 7), 16),
    };
  }

  function rgba(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function mixHex(hex1, hex2, weight2 = 0.5) {
    const a = hexToRgb(hex1);
    const b = hexToRgb(hex2);
    const w1 = 1 - weight2;
    const r = Math.round(a.r * w1 + b.r * weight2);
    const g = Math.round(a.g * w1 + b.g * weight2);
    const bl = Math.round(a.b * w1 + b.b * weight2);
    return '#' + [r, g, bl].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const toLin = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  }

  function contrastRatio(hex1, hex2) {
    const l1 = relativeLuminance(hex1);
    const l2 = relativeLuminance(hex2);
    const bright = Math.max(l1, l2);
    const dark = Math.min(l1, l2);
    return (bright + 0.05) / (dark + 0.05);
  }

  function bestTextOn(bgHex) {
    const onWhite = contrastRatio('#ffffff', bgHex);
    const onDark = contrastRatio('#0f172a', bgHex);
    return onWhite >= onDark ? '#ffffff' : '#0f172a';
  }

  /* ---------- 5 High-Contrast Curated Visual Systems ---------- */
  const THEMES = {
    'frosted-dark': {
      id: 'frosted-dark',
      name: '深邃磨砂 · 暗夜',
      enName: 'Frosted Midnight',
      mode: 'dark',
      swatches: ['#131926', '#1b2436', '#f1f5f9', '#38bdf8'],
      desc: '深石板蓝灰磨砂底色 + 锐利纯白正文，默认高对比护眼',
      palette: {
        bg: '#131926',
        surface: '#1a2233',
        text: '#f1f5f9',
        textSecondary: '#a3b3c9',
        accent: '#38bdf8',
        accent2: '#60a5fa',
        diffBg: '#101622',
      },
    },
    'frosted-light': {
      id: 'frosted-light',
      name: '清透霜雪 · 晴昼',
      enName: 'Frosted Daylight',
      mode: 'light',
      swatches: ['#f5f7fb', '#ffffff', '#0f172a', '#0284c7'],
      desc: '洁净霜白玻璃底色 + 墨黑高对比正文，白天办公清晰通透',
      palette: {
        bg: '#f4f7fb',
        surface: '#ffffff',
        text: '#0f172a',
        textSecondary: '#475569',
        accent: '#0284c7',
        accent2: '#2563eb',
        diffBg: '#ffffff',
      },
    },
    'nord-frost': {
      id: 'nord-frost',
      name: '北欧冰霜 · Nord',
      enName: 'Nord Frost',
      mode: 'dark',
      swatches: ['#252b37', '#2e3545', '#eceff4', '#7dc4d8'],
      desc: '经典极夜冷灰蓝 + 雪白正文与冰青点缀，质感柔和耐看',
      palette: {
        bg: '#252b37',
        surface: '#2d3444',
        text: '#eceff4',
        textSecondary: '#b8c4d8',
        accent: '#7dc4d8',
        accent2: '#81a1c1',
        diffBg: '#202631',
      },
    },
    'tokyo-night': {
      id: 'tokyo-night',
      name: '静谧夜蓝 · Tokyo',
      enName: 'Tokyo Night',
      mode: 'dark',
      swatches: ['#171925', '#1f2335', '#dce4fb', '#6f9cf8'],
      desc: '深邃夜蓝底色 + 高清柔白字色与电光蓝强调，代码对比度极佳',
      palette: {
        bg: '#171925',
        surface: '#1f2335',
        text: '#dce4fb',
        textSecondary: '#9aa7cf',
        accent: '#6f9cf8',
        accent2: '#7dcfff',
        diffBg: '#141621',
      },
    },
    'obsidian-oled': {
      id: 'obsidian-oled',
      name: '极简纯黑 · OLED',
      enName: 'Obsidian OLED',
      mode: 'dark',
      swatches: ['#0b0c10', '#14161c', '#f8fafc', '#10b981'],
      desc: '深黑高对比底色 + 纯白正文与翡翠绿强调，干净利落',
      palette: {
        bg: '#0b0c10',
        surface: '#14161c',
        text: '#f8fafc',
        textSecondary: '#a1a1aa',
        accent: '#10b981',
        accent2: '#22d3ee',
        diffBg: '#090a0e',
      },
    },
  };

  /**
   * Resolve effective palette by merging preset + user fine-tuned overrides.
   */
  function resolveEffectivePalette(config) {
    const preset = THEMES[config.theme] || THEMES['frosted-dark'];
    const custom = config.customColors || {};
    const p = {
      bg: normalizeHex(custom.bg || preset.palette.bg, preset.palette.bg),
      surface: normalizeHex(custom.surface || preset.palette.surface, preset.palette.surface),
      text: normalizeHex(custom.text || preset.palette.text, preset.palette.text),
      textSecondary: normalizeHex(custom.textSecondary || preset.palette.textSecondary, preset.palette.textSecondary),
      accent: normalizeHex(custom.accent || preset.palette.accent, preset.palette.accent),
      accent2: normalizeHex(custom.accent2 || preset.palette.accent2, preset.palette.accent2),
      diffBg: normalizeHex(custom.diffBg || preset.palette.diffBg, preset.palette.diffBg),
    };
    const autoMode = relativeLuminance(p.bg) > 0.42 ? 'light' : 'dark';
    const mode = config.customMode === 'light' || config.customMode === 'dark' ? config.customMode : autoMode;
    return { preset, palette: p, mode };
  }

  /**
   * Build the COMPLETE CSS variable map covering all ~180 GitHub Desktop UI controls
   * so there are ZERO light-mode white islands leaking into dark themes (or vice versa).
   */
  function buildCompleteCssVars(palette, mode, { translucent, surfaceOpacity, diffOpacity, borderStrength = 0.14 }) {
    const isDark = mode === 'dark';
    const op = translucent ? surfaceOpacity : 1;
    const diffOp = translucent ? diffOpacity : 1;
    const toolbarOp = translucent ? Math.min(0.96, op + 0.05) : 1;
    const panelOp = translucent ? Math.min(0.96, op + 0.08) : 0.99;

    const altBg = isDark ? mixHex(palette.surface, '#ffffff', 0.06) : mixHex(palette.bg, '#0f172a', 0.04);
    const hoverBg = isDark ? mixHex(palette.surface, '#ffffff', 0.1) : mixHex(palette.surface, '#0f172a', 0.06);
    const selectedBg = isDark ? mixHex(palette.surface, palette.accent, 0.24) : mixHex(palette.surface, palette.accent, 0.16);
    const buttonText = bestTextOn(palette.accent);
    const buttonHover = isDark ? mixHex(palette.accent, '#ffffff', 0.12) : mixHex(palette.accent, '#000000', 0.12);
    const mutedText = mixHex(palette.textSecondary, palette.bg, 0.35);
    const borderRgb = isDark ? '255, 255, 255' : '15, 23, 42';
    const borderCol = `rgba(${borderRgb}, ${borderStrength})`;
    const borderContrast = `rgba(${borderRgb}, ${Math.min(0.45, borderStrength + 0.16)})`;

    // Syntax colors guaranteed crisp on dark or light diffBg
    const syntax = isDark
      ? {
          variable: '#c4b5fd',
          altVariable: '#93c5fd',
          keyword: '#fb7185',
          atom: '#7dd3fc',
          string: '#86efac',
          qualifier: '#c4b5fd',
          type: '#fda4af',
          comment: '#94a3b8',
          tag: '#6ee7b7',
          attribute: '#d8b4fe',
          link: '#7dd3fc',
          header: '#93c5fd',
          quote: '#86efac',
        }
      : {
          variable: '#6d28d9',
          altVariable: '#1e293b',
          keyword: '#be123c',
          atom: '#0369a1',
          string: '#15803d',
          qualifier: '#6d28d9',
          type: '#b91c1c',
          comment: '#64748b',
          tag: '#047857',
          attribute: '#7e22ce',
          link: '#0369a1',
          header: '#1d4ed8',
          quote: '#15803d',
        };

    // Diff add/delete colors matched to dark/light mode
    const diffColors = isDark
      ? {
          addBg: 'rgba(22, 101, 52, 0.34)',
          addBorder: 'rgba(34, 197, 94, 0.28)',
          addGutterBg: 'rgba(20, 83, 45, 0.45)',
          addInnerBg: 'rgba(34, 197, 94, 0.38)',
          delBg: 'rgba(127, 29, 29, 0.38)',
          delBorder: 'rgba(244, 63, 94, 0.28)',
          delGutterBg: 'rgba(100, 20, 24, 0.48)',
          delInnerBg: 'rgba(244, 63, 94, 0.42)',
          hunkBg: mixHex(palette.diffBg, '#ffffff', 0.05),
          hunkGutterBg: mixHex(palette.diffBg, '#ffffff', 0.08),
          emptyBg: mixHex(palette.diffBg, '#ffffff', 0.03),
        }
      : {
          addBg: '#e6ffed',
          addBorder: '#85e89d',
          addGutterBg: '#cdffd8',
          addInnerBg: '#acf2bd',
          delBg: '#ffeef0',
          delBorder: '#fdaeb7',
          delGutterBg: '#ffdce0',
          delInnerBg: '#fdb8c0',
          hunkBg: '#eff6ff',
          hunkGutterBg: '#dbeafe',
          emptyBg: '#f8fafc',
        };

    return {
      // Custom GHCC surface variables
      '--ghcc-accent': palette.accent,
      '--ghcc-accent-2': palette.accent2,
      '--ghcc-glass-border': borderCol,
      '--ghcc-bg-surface': rgba(palette.bg, op),
      '--ghcc-box-surface': rgba(palette.surface, op),
      '--ghcc-alt-surface': rgba(altBg, op),
      '--ghcc-toolbar-surface': rgba(palette.surface, toolbarOp),
      '--ghcc-diff-surface': rgba(palette.diffBg, diffOp),
      '--ghcc-solid-diff': palette.diffBg,
      '--ghcc-panel-surface': rgba(palette.surface, panelOp),
      '--ghcc-modal-bg': isDark ? rgba(mixHex(palette.bg, '#0f172a', 0.25), 0.95) : rgba('#ffffff', 0.97),
      '--ghcc-modal-solid-bg': isDark ? mixHex(palette.bg, '#0f172a', 0.2) : '#ffffff',
      '--ghcc-modal-text': palette.text,
      '--ghcc-modal-subtext': palette.textSecondary,

      // Core GitHub Desktop variables (FULL coverage)
      '--background-color': rgba(palette.bg, op),
      '--text-color': palette.text,
      '--text-secondary-color': palette.textSecondary,
      '--text-secondary-color-muted': mutedText,
      '--box-background-color': rgba(palette.surface, op),
      '--box-alt-background-color': rgba(altBg, op),
      '--box-skeleton-background-color': hoverBg,
      '--box-border-color': borderCol,
      '--box-border-contrast-color': borderContrast,
      '--box-border-accent-color': palette.accent,
      '--box-hover-background-color': hoverBg,
      '--box-hover-text-color': palette.text,
      '--box-selected-background-color': selectedBg,
      '--box-selected-text-color': palette.text,
      '--box-selected-border-color': palette.accent,
      '--box-selected-active-background-color': palette.accent,
      '--box-selected-active-text-color': buttonText,
      '--box-selected-active-border-color': palette.accent,
      '--box-placeholder-color': palette.textSecondary,

      // Buttons & Links
      '--button-background': palette.accent,
      '--button-hover-background': buttonHover,
      '--button-text-color': buttonText,
      '--button-focus-border-color': palette.accent,
      '--secondary-button-background': altBg,
      '--secondary-button-hover-background': hoverBg,
      '--secondary-button-text-color': palette.text,
      '--secondary-button-border-color': borderContrast,
      '--secondary-button-hover-border-color': palette.accent,
      '--secondary-button-focus-border-color': palette.accent,
      '--link-button-color': isDark ? mixHex(palette.accent, '#ffffff', 0.2) : palette.accent,
      '--link-button-hover-color': isDark ? mixHex(palette.accent, '#ffffff', 0.35) : buttonHover,
      '--link-button-selected-hover-color': buttonText,
      '--focus-color': palette.accent,
      '--accent-color': palette.accent,

      // Titlebar, Toolbar & App Menus
      '--win32-title-bar-background-color': rgba(palette.surface, toolbarOp),
      '--toolbar-background-color': rgba(palette.surface, toolbarOp),
      '--toolbar-border-color': borderCol,
      '--toolbar-text-color': palette.text,
      '--toolbar-text-secondary-color': palette.textSecondary,
      '--toolbar-button-color': palette.text,
      '--toolbar-button-secondary-color': palette.textSecondary,
      '--toolbar-button-hover-color': palette.text,
      '--toolbar-button-hover-background-color': hoverBg,
      '--toolbar-button-focus-background-color': hoverBg,
      '--toolbar-button-active-color': palette.text,
      '--toolbar-button-active-background-color': palette.bg,
      '--toolbar-button-active-border-color': borderCol,
      '--toolbar-button-progress-color': hoverBg,
      '--toolbar-button-hover-progress-color': selectedBg,
      '--toolbar-button-focus-progress-color': selectedBg,
      '--toolbar-dropdown-text-hover-color': palette.text,
      '--toolbar-tooltip-background-color': palette.surface,
      '--toolbar-tooltip-shadow-color': 'rgba(0, 0, 0, 0.45)',
      '--toolbar-badge-background-color': hoverBg,
      '--toolbar-badge-active-background-color': selectedBg,

      '--app-menu-button-color': palette.text,
      '--app-menu-button-hover-color': palette.text,
      '--app-menu-button-hover-background-color': hoverBg,
      '--app-menu-button-active-color': palette.text,
      '--app-menu-button-active-background-color': selectedBg,
      '--app-menu-pane-color': palette.text,
      '--app-menu-pane-secondary-color': palette.textSecondary,
      '--app-menu-pane-background-color': rgba(palette.surface, panelOp),
      '--app-menu-divider-color': borderCol,

      // Tab bar & Lists
      '--tab-bar-active-color': palette.accent,
      '--tab-bar-background-color': rgba(palette.surface, op),
      '--tab-bar-hover-background-color': hoverBg,
      '--tab-bar-count-color': palette.text,
      '--tab-bar-count-background-color': hoverBg,
      '--list-item-hover-background-color': hoverBg,
      '--list-item-badge-color': palette.text,
      '--list-item-badge-background-color': hoverBg,
      '--list-item-selected-badge-color': palette.text,
      '--list-item-selected-badge-background-color': selectedBg,
      '--list-item-selected-active-badge-color': palette.accent,
      '--list-item-selected-active-badge-background-color': buttonText,

      // Cards, Tips, Badges & Tooltips
      '--primary-suggested-action-background': isDark ? rgba(palette.accent, 0.14) : rgba(palette.accent, 0.08),
      '--primary-suggested-action-border-color': rgba(palette.accent, 0.35),
      '--suggested-action-icon-color': palette.accent,
      '--tip-box-background-color': isDark ? rgba(palette.accent, 0.12) : rgba(palette.accent, 0.08),
      '--tip-box-border-color': rgba(palette.accent, 0.32),
      '--co-author-tag-background-color': isDark ? rgba(palette.accent, 0.18) : rgba(palette.accent, 0.1),
      '--co-author-tag-border-color': rgba(palette.accent, 0.38),
      '--commit-warning-badge-background-color': altBg,
      '--commit-warning-badge-border': borderContrast,
      '--tooltip-background-color': isDark ? mixHex(palette.surface, '#000000', 0.25) : '#1e293b',
      '--tooltip-color': '#f8fafc',
      '--tooltip-shadow-color': 'rgba(0, 0, 0, 0.45)',
      '--toast-notification-color': '#f8fafc',
      '--toast-notification-background-color': 'rgba(15, 23, 42, 0.88)',
      '--copilot-commit-accent-color': palette.accent,
      '--copilot-commit-glow-color': rgba(palette.accent, 0.22),

      // Diff & Syntax
      '--diff-text-color': palette.text,
      '--diff-alt-text-color': palette.textSecondary,
      '--diff-border-color': borderCol,
      '--diff-gutter-color': borderCol,
      '--diff-gutter-background-color': rgba(palette.diffBg, diffOp),
      '--diff-line-number-color': palette.textSecondary,
      '--diff-selected-background-color': palette.accent,
      '--diff-selected-border-color': palette.accent,
      '--diff-selected-gutter-color': palette.accent,
      '--diff-selected-text-color': buttonText,
      '--diff-add-background-color': diffColors.addBg,
      '--diff-add-border-color': diffColors.addBorder,
      '--diff-add-gutter-color': diffColors.addBorder,
      '--diff-add-gutter-background-color': diffColors.addGutterBg,
      '--diff-add-inner-background-color': diffColors.addInnerBg,
      '--diff-add-text-color': palette.text,
      '--diff-delete-background-color': diffColors.delBg,
      '--diff-delete-border-color': diffColors.delBorder,
      '--diff-delete-gutter-color': diffColors.delBorder,
      '--diff-delete-gutter-background-color': diffColors.delGutterBg,
      '--diff-delete-inner-background-color': diffColors.delInnerBg,
      '--diff-delete-text-color': palette.text,
      '--diff-hunk-background-color': diffColors.hunkBg,
      '--diff-hunk-border-color': borderCol,
      '--diff-hunk-gutter-color': borderCol,
      '--diff-hunk-gutter-background-color': diffColors.hunkGutterBg,
      '--diff-hunk-text-color': palette.textSecondary,
      '--diff-empty-row-background-color': diffColors.emptyBg,
      '--diff-empty-row-gutter-background-color': diffColors.emptyBg,
      '--syntax-variable-color': syntax.variable,
      '--syntax-alt-variable-color': syntax.altVariable,
      '--syntax-keyword-color': syntax.keyword,
      '--syntax-atom-color': syntax.atom,
      '--syntax-string-color': syntax.string,
      '--syntax-qualifier-color': syntax.qualifier,
      '--syntax-type-color': syntax.type,
      '--syntax-comment-color': syntax.comment,
      '--syntax-tag-color': syntax.tag,
      '--syntax-attribute-color': syntax.attribute,
      '--syntax-link-color': syntax.link,
      '--syntax-header-color': syntax.header,
      '--syntax-quote-color': syntax.quote,

      // Markdown canvas
      '--md-canvas-default-color': palette.bg,
      '--md-canvas-subtle-color': altBg,
      '--md-fg-default-color': palette.text,
      '--md-fg-muted-color': palette.textSecondary,
      '--md-border-default-color': borderCol,
      '--md-border-muted-color': borderCol,
      '--md-accent-emphasis-color': palette.accent,
      '--md-accent-fg-color': palette.accent,

      // Scrollbar
      '--scroll-bar-thumb-background-color': isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.22)',
      '--scroll-bar-thumb-background-color-active': isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(15, 23, 42, 0.45)',
    };
  }

  const UI_FONTS = {
    'system-zh': {
      label: 'Windows 现代中文优化（推荐）',
      stack: '"Segoe UI Variable Text", "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif',
    },
    harmony: {
      label: '鸿蒙黑体 (HarmonyOS Sans SC)',
      stack: '"HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, sans-serif',
    },
    'source-han': {
      label: '思源黑体 (Source Han / Noto CJK)',
      stack: '"Source Han Sans SC", "Noto Sans CJK SC", "Microsoft YaHei UI", sans-serif',
    },
    misans: {
      label: '小米 MiSans',
      stack: '"MiSans", "Microsoft YaHei UI", system-ui, sans-serif',
    },
    lxgw: {
      label: '霞鹜文楷 (LXGW WenKai)',
      stack: '"LXGW WenKai", "LXGW WenKai Screen", "Microsoft YaHei UI", serif',
    },
    original: {
      label: 'GitHub Desktop 原版默认',
      stack: 'system-ui, sans-serif, "Segoe UI"',
    },
    custom: {
      label: '自定义本机字体...',
      stack: '',
    },
  };

  const CODE_FONTS = {
    jetbrains: {
      label: 'JetBrains Mono（推荐）',
      stack: '"JetBrains Mono", "Cascadia Code", Consolas, "Microsoft YaHei UI", monospace',
    },
    maple: {
      label: 'Maple Mono（圆润中英等宽）',
      stack: '"Maple Mono NF CN", "Maple Mono", "JetBrains Mono", Consolas, monospace',
    },
    cascadia: {
      label: 'Cascadia Code (Win11 内置)',
      stack: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
    },
    fira: {
      label: 'Fira Code',
      stack: '"Fira Code", Consolas, monospace',
    },
    consolas: {
      label: 'Consolas 经典等宽',
      stack: 'Consolas, "Courier New", monospace',
    },
    custom: {
      label: '自定义等宽字体...',
      stack: '',
    },
  };

  const DEFAULT_CONFIG = {
    enabled: true,
    enableDynamicZh: true,
    theme: 'frosted-dark',
    customMode: 'auto', // 'auto' | 'dark' | 'light'
    customColors: {}, // { bg, surface, text, textSecondary, accent, diffBg }
    material: 'acrylic',
    glassBlur: 16,
    surfaceOpacity: 0.88,
    diffOpacity: 0.94,
    borderStrength: 0.14,
    radius: 8,
    uiFont: 'system-zh',
    uiFontCustom: '',
    codeFont: 'jetbrains',
    codeFontCustom: '',
    fontSize: 12,
    codeLigatures: true,
    bgImage: '',
    bgBlur: 10,
    bgDim: 0.58,
    bgScope: 'full',
    bgFit: 'cover',
    customCss: '',
  };

  window.__GHCC_PRESETS__ = {
    THEMES,
    UI_FONTS,
    CODE_FONTS,
    DEFAULT_CONFIG,
    resolveEffectivePalette,
    buildCompleteCssVars,
    contrastRatio,
    normalizeHex,
  };
})();
