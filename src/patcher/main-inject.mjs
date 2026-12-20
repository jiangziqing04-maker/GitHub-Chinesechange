/**
 * Surgical, variable-name-agnostic main.js injector for GitHub Chinesechange.
 * Hooks:
 *   1. Loads ./ghcc/main-bridge.cjs once at bootstrap
 *   2. Wraps main BrowserWindow options + attaches frosted material bridge
 *   3. Guards update-window-background-color so opaque colors don't overwrite Mica/Acrylic
 *   4. Adds "外观与个性化(&P)…" entry into the top View/Help menu
 */

const BOOTSTRAP_SNIPPET =
  'try{globalThis.__ghccBridge=require("./ghcc/main-bridge.cjs")}catch(e){console.error("[GHCC] main-bridge load failed:",e)}';

export function injectMainJs(code, { enableTheme = true } = {}) {
  if (!enableTheme) {
    return { code, hooksApplied: [] };
  }

  let out = code;
  const hooksApplied = [];

  // 1. Bootstrap require right after IIFE opening `(()=>{`
  if (!out.includes('__ghccBridge')) {
    const iifeRegex = /(\(\(\)=>\{)/;
    if (iifeRegex.test(out)) {
      out = out.replace(iifeRegex, `$1${BOOTSTRAP_SNIPPET};`);
      hooksApplied.push('bootstrap');
    } else {
      out = `${BOOTSTRAP_SNIPPET};\n${out}`;
      hooksApplied.push('bootstrap-prepend');
    }
  }

  // 2. Hook main BrowserWindow creation (identified by minWidth:this.minWidth,minHeight:this.minHeight)
  // Original 4.0.1 snippet:
  //   this.window=new(le().BrowserWindow)(t)
  const winCreateRegex =
    /(minWidth:this\.minWidth,minHeight:this\.minHeight,[\s\S]{0,400}?frame:!1\};this\.window=new\(([a-zA-Z0-9_$]+\(\))\.BrowserWindow\)\(([a-zA-Z0-9_$]+)\))/;

  if (winCreateRegex.test(out)) {
    out = out.replace(
      winCreateRegex,
      (full, _group, electronExpr, optsVar) => {
        const replaced = full.replace(
          `this.window=new(${electronExpr}.BrowserWindow)(${optsVar})`,
          `this.window=new(${electronExpr}.BrowserWindow)(globalThis.__ghccBridge?globalThis.__ghccBridge.patchWindowOptions(${optsVar}):${optsVar}),globalThis.__ghccBridge&&globalThis.__ghccBridge.attachWindow(this.window,${electronExpr})`
        );
        return replaced;
      }
    );
    hooksApplied.push('browser-window-material');
  }

  // 3. Guard update-window-background-color IPC so Mica/Acrylic stays transparent
  // Original 4.0.1 snippet:
  //   yt("update-window-background-color",(e,t)=>{this.window.setBackgroundColor(t)})
  const bgColorRegex =
    /("update-window-background-color",\(([a-zA-Z0-9_$]+),([a-zA-Z0-9_$]+)\)=>\{)this\.window\.setBackgroundColor\(\3\)(\})/;

  if (bgColorRegex.test(out)) {
    out = out.replace(
      bgColorRegex,
      `$1globalThis.__ghccBridge?globalThis.__ghccBridge.handleBgColor(this.window,$3):this.window.setBackgroundColor($3)$4`
    );
    hooksApplied.push('guard-background-color');
  }

  // 4. Add "外观与个性化(&P)…" to the Help/Options area (right before About GitHub Desktop)
  // Works whether About is still English or already localized!
  const aboutAnchorRegex =
    /(\{label:"(?:&About GitHub Desktop|关于 GitHub Desktop\(&A\))",click:[a-zA-Z0-9_$]+\("show-about"\),id:"about"\})/;

  if (aboutAnchorRegex.test(out)) {
    const menuItem =
      '{label:"外观与个性化(&P)…",id:"ghcc-open-settings",accelerator:"CmdOrCtrl+Shift+,",click(e,t){const w=t||globalThis.__ghccBridge?.getWindow?.();w&&!w.isDestroyed()&&w.webContents.send("ghcc-open-settings")}},';
    out = out.replace(aboutAnchorRegex, `${menuItem}$1`);
    hooksApplied.push('menu-personalization-entry');
  }

  return { code: out, hooksApplied };
}
