import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

/**
 * Zero-dependency JS Lexer + Context-Aware Static String Patcher (Hardened v2).
 *
 * Safety architecture:
 * - Tracks exact `createElement(tag, props, ...children)` call scopes via a paren stack.
 * - Single-word or short ambiguous strings (e.g. "Type", "Path", "Other", "Error", "Merge",
 *   "Delete", "Edit", "Open", "Close") are ONLY replaced in guaranteed UI slots:
 *     1. Direct React `createElement` child arguments (arg index >= 2)
 *     2. Explicit UI property keys (`label:`, `title:`, `placeholder:`, `okButtonText:`, etc.)
 *     3. Dialog `buttons: [...]` arrays
 * - Multi-word UI sentences (>= 2 words) are also allowed in safe expression positions
 *   (ternaries, returns, variable assignments) while ALWAYS excluding comparisons (`===`/`!==`),
 *   `case` labels, object keys, member access, `Error`/`log`/`console` calls, and forbidden props.
 * - Runs V8 `new vm.Script(...)` syntax verification before writing to disk.
 */

const UI_PROP_KEYS = new Set([
  'label',
  'title',
  'description',
  'placeholder',
  'tooltip',
  'tooltipText',
  'ariaLabel',
  'aria-label',
  'okButtonText',
  'cancelButtonText',
  'confirmButtonText',
  'dismissButtonText',
  'actionTitle',
  'header',
  'subTitle',
  'subtitle',
  'message',
  'detail',
  'buttonText',
  'emptyText',
  'heading',
  'caption',
  'alt',
  'note',
  'hint',
  'summary',
  'primaryActionText',
  'secondaryActionText',
  'text',
  'submitButtonText',
  'cancelText',
  'confirmText',
  'titleText',
  'headerText',
  'bodyText',
  'linkText',
  'labelText',
  'submitButtonTitle',
  'cancelButtonTitle',
  'confirmButtonTitle',
  'buttonTitle',
  'headerTitle',
  'defaultLabel',
  'emptyLabel',
  'loadingText',
  'linkLabel',
  'checkboxLabel',
  'errorMessage',
  'warningMessage',
  'infoMessage',
  'statusText',
  'subtext',
]);

const FORBIDDEN_PROP_KEYS = new Set([
  'id',
  'key',
  'className',
  'class',
  'type',
  'kind',
  'value',
  'role',
  'href',
  'uri',
  'url',
  'src',
  'path',
  'event',
  'mode',
  'method',
  'endpoint',
  'action',
  'protocol',
  'encoding',
  'command',
  'symbol',
  'direction',
  'htmlFor',
  'name',
  'accelerator',
  'inputMode',
  'autoComplete',
  'rel',
  'target',
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-live',
]);

const FORBIDDEN_CALL_NAMES = new Set([
  'createElement',
  'require',
  'getElementById',
  'querySelector',
  'querySelectorAll',
  'addEventListener',
  'removeEventListener',
  'on',
  'once',
  'off',
  'emit',
  'send',
  'invoke',
  'handle',
  'getItem',
  'setItem',
  'removeItem',
  'getAttribute',
  'setAttribute',
  'incrementMetric',
  'increment',
  'postError',
  'Error',
  'TypeError',
  'RangeError',
  'SyntaxError',
  'log',
  'info',
  'warn',
  'error',
  'debug',
  'trace',
  'exec',
  'spawn',
  'RegExp',
  'indexOf',
  'includes',
  'startsWith',
  'endsWith',
  'has',
  'get',
  'set',
  'delete',
]);

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'typeof',
  'void',
  'delete',
  'in',
  'instanceof',
  'of',
  'new',
  'else',
  'do',
  'yield',
  'await',
]);

const REGEX_PRECEDING_PUNCT = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '?',
  '=',
  '===',
  '!==',
  '==',
  '!=',
  '&&',
  '||',
  '??',
  '!',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '&',
  '|',
  '^',
  '<',
  '>',
  '<=',
  '>=',
  '=>',
]);

function isIdentStart(ch) {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    ch === '_' ||
    ch === '$' ||
    ch.charCodeAt(0) > 127
  );
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function unescapeJsString(raw) {
  if (raw.startsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {}
  }
  const inner = raw.slice(1, -1);
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = inner[++i];
    if (next === undefined) break;
    switch (next) {
      case 'n': out += '\n'; break;
      case 'r': out += '\r'; break;
      case 't': out += '\t'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'v': out += '\v'; break;
      case '0': out += '\0'; break;
      case '\\': out += '\\'; break;
      case "'": out += "'"; break;
      case '"': out += '"'; break;
      case '\n': break;
      case '\r':
        if (inner[i + 1] === '\n') i++;
        break;
      case 'x': {
        const hex = inner.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 2;
        } else {
          out += 'x';
        }
        break;
      }
      case 'u': {
        if (inner[i + 1] === '{') {
          const end = inner.indexOf('}', i + 2);
          if (end !== -1) {
            out += String.fromCodePoint(Number.parseInt(inner.slice(i + 2, end), 16));
            i = end;
            break;
          }
        }
        const hex = inner.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += 'u';
        }
        break;
      }
      default:
        out += next;
    }
  }
  return out;
}

export function tokenizeJs(src) {
  const tokens = [];
  const len = src.length;
  let i = 0;
  const templateBraceStack = [];

  const lastToken = () => (tokens.length > 0 ? tokens[tokens.length - 1] : null);

  const canStartRegex = () => {
    const prev = lastToken();
    if (!prev) return true;
    if (prev.type === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
    if (prev.type === 'punct') return REGEX_PRECEDING_PUNCT.has(prev.value);
    return false;
  };

  while (i < len) {
    const ch = src[i];

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v') {
      i++;
      continue;
    }

    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const start = i;
      const quote = ch;
      i++;
      while (i < len) {
        const c = src[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      tokens.push({ type: 'string', start, end: i, raw: src.slice(start, i) });
      continue;
    }

    if (ch === '`') {
      const start = i;
      i++;
      while (i < len) {
        const c = src[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === '$' && src[i + 1] === '{') {
          tokens.push({ type: 'template_head', start, end: i + 2, raw: src.slice(start, i + 2) });
          i += 2;
          templateBraceStack.push(0);
          break;
        }
        if (c === '`') {
          i++;
          tokens.push({ type: 'template_no_sub', start, end: i, raw: src.slice(start, i) });
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '}' && templateBraceStack.length > 0) {
      const depth = templateBraceStack[templateBraceStack.length - 1];
      if (depth === 0) {
        templateBraceStack.pop();
        const start = i;
        i++;
        while (i < len) {
          const c = src[i];
          if (c === '\\') {
            i += 2;
            continue;
          }
          if (c === '$' && src[i + 1] === '{') {
            tokens.push({ type: 'template_mid', start, end: i + 2, raw: src.slice(start, i + 2) });
            i += 2;
            templateBraceStack.push(0);
            break;
          }
          if (c === '`') {
            i++;
            tokens.push({ type: 'template_tail', start, end: i, raw: src.slice(start, i) });
            break;
          }
          i++;
        }
        continue;
      } else {
        templateBraceStack[templateBraceStack.length - 1] = depth - 1;
        tokens.push({ type: 'punct', start: i, end: i + 1, value: '}' });
        i++;
        continue;
      }
    }

    if (ch === '{' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1]++;
      tokens.push({ type: 'punct', start: i, end: i + 1, value: '{' });
      i++;
      continue;
    }

    if (ch === '/' && canStartRegex()) {
      const start = i;
      i++;
      let inClass = false;
      while (i < len) {
        const c = src[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === '[') {
          inClass = true;
          i++;
          continue;
        }
        if (c === ']') {
          inClass = false;
          i++;
          continue;
        }
        if (c === '/' && !inClass) {
          i++;
          while (i < len && /[a-zA-Z]/.test(src[i])) i++;
          break;
        }
        if (c === '\n' || c === '\r') break;
        i++;
      }
      tokens.push({ type: 'regex', start, end: i });
      continue;
    }

    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(src[i])) i++;
      tokens.push({ type: 'ident', start, end: i, value: src.slice(start, i) });
      continue;
    }

    if ((ch >= '0' && ch <= '9') || (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      const start = i;
      i++;
      while (i < len && /[0-9a-zA-Z_.]/.test(src[i])) {
        if ((src[i] === 'e' || src[i] === 'E') && (src[i + 1] === '+' || src[i + 1] === '-')) {
          i += 2;
          continue;
        }
        i++;
      }
      tokens.push({ type: 'number', start, end: i });
      continue;
    }

    const three = src.slice(i, i + 3);
    if (three === '===' || three === '!==' || three === '...' || three === '>>>') {
      tokens.push({ type: 'punct', start: i, end: i + 3, value: three });
      i += 3;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (
      two === '==' ||
      two === '!=' ||
      two === '&&' ||
      two === '||' ||
      two === '??' ||
      two === '=>' ||
      two === '<=' ||
      two === '>=' ||
      two === '?.' ||
      two === '++' ||
      two === '--'
    ) {
      tokens.push({ type: 'punct', start: i, end: i + 2, value: two });
      i += 2;
      continue;
    }

    tokens.push({ type: 'punct', start: i, end: i + 1, value: ch });
    i++;
  }

  return tokens;
}

/**
 * Determine whether a string token at `idx` is in a safe UI display context.
 * Uses enclosing scope stack so single-word/ambiguous strings ONLY translate
 * inside confirmed UI contexts (createElement children, UI props, dialog buttons).
 */
function classifyStringContext(tokens, idx, val, scopeStack) {
  const prev = idx > 0 ? tokens[idx - 1] : null;
  const prev2 = idx > 1 ? tokens[idx - 2] : null;
  const next = idx + 1 < tokens.length ? tokens[idx + 1] : null;

  // 1. Never touch object property keys: `{ "foo": ... }`
  if (next && next.type === 'punct' && next.value === ':') {
    if (!prev || (prev.type === 'punct' && (prev.value === '{' || prev.value === ','))) {
      return { safe: false, reason: 'object-key' };
    }
  }

  // 2. Never touch comparisons (`===`, `!==`, `==`, `!=`)
  if (
    (prev && prev.type === 'punct' && (prev.value === '===' || prev.value === '!==' || prev.value === '==' || prev.value === '!=')) ||
    (next && next.type === 'punct' && (next.value === '===' || next.value === '!==' || next.value === '==' || next.value === '!='))
  ) {
    return { safe: false, reason: 'comparison' };
  }

  // 3. Never touch switch cases (`case "foo":`) or `import`/`from`/`typeof`
  if (prev && prev.type === 'ident' && (prev.value === 'case' || prev.value === 'from' || prev.value === 'import' || prev.value === 'typeof')) {
    return { safe: false, reason: 'keyword-operand' };
  }

  // 4. Never touch computed member access `obj["foo"]`
  if (prev && prev.type === 'punct' && prev.value === '[' && next && next.type === 'punct' && next.value === ']') {
    const beforeBracket = idx > 1 ? tokens[idx - 2] : null;
    if (beforeBracket && (beforeBracket.type === 'ident' || (beforeBracket.type === 'punct' && (beforeBracket.value === ')' || beforeBracket.value === ']')))) {
      return { safe: false, reason: 'member-access' };
    }
  }

  // 5. Never touch arguments to forbidden calls (require, Error, log, ipc, DOM queries, indexOf, etc.)
  const topScope = scopeStack.length > 0 ? scopeStack[scopeStack.length - 1] : null;
  if (topScope && topScope.type === 'call' && topScope.forbiddenCall) {
    return { safe: false, reason: `forbidden-call:${topScope.callName}` };
  }

  // 6. Explicit object property value `{ propKey: "String" }`
  if (prev && prev.type === 'punct' && prev.value === ':' && prev2) {
    const prev3 = idx > 2 ? tokens[idx - 3] : null;
    const isObjectProp = prev3 && prev3.type === 'punct' && (prev3.value === '{' || prev3.value === ',');

    let keyName = null;
    if (prev2.type === 'ident') keyName = prev2.value;
    else if (prev2.type === 'string') keyName = unescapeJsString(prev2.raw);

    if (isObjectProp && keyName) {
      if (FORBIDDEN_PROP_KEYS.has(keyName)) {
        return { safe: false, reason: `forbidden-prop:${keyName}` };
      }
      if (UI_PROP_KEYS.has(keyName)) {
        return { safe: true, reason: `ui-prop:${keyName}` };
      }
      return { safe: false, reason: `non-ui-prop:${keyName}` };
    }
  }

  // 7. Guaranteed React createElement child (arg index >= 2 inside createElement(...))
  //    or inside `buttons: [...]` dialog array
  const inCreateElementChild =
    topScope && topScope.type === 'call' && topScope.isCreateElement && topScope.argIndex >= 2;
  const inUiArray = topScope && topScope.type === 'array' && topScope.isUiArray;

  // Also check if wrapped in a ternary/logical inside a createElement child or UI prop value
  // e.g. `createElement("div", null, cond ? "Save" : "Cancel")` or `{ label: cond ? "Remove…" : "Remove" }`
  const parentScope = scopeStack.length > 1 ? scopeStack[scopeStack.length - 2] : null;
  const inGroupedCreateElementChild =
    topScope &&
    topScope.type === 'paren' &&
    parentScope &&
    parentScope.type === 'call' &&
    parentScope.isCreateElement &&
    parentScope.argIndex >= 2;

  const isTernaryInUiProp =
    prev &&
    (prev.value === '?' || prev.value === ':') &&
    topScope &&
    topScope.type === 'object' &&
    topScope.activeUiProp;

  if (inCreateElementChild || inGroupedCreateElementChild || inUiArray || isTernaryInUiProp) {
    return { safe: true, reason: 'confirmed-ui-slot' };
  }

  // 8. For strings OUTSIDE confirmed JSX/UI-prop slots (e.g. helper functions returning text,
  //    ternary assignments like `const t = e ? "Edit custom provider" : "Add custom provider"`):
  //    Require multi-word human phrase (>= 2 words OR ends with `…` / `.` / `?` / `!` / `:`)
  //    so single ambiguous words like "Type", "Path", "Other", "Merge", "Rebase", "Deleted",
  //    "Error", "unassigned", "options" are NEVER falsely replaced in business logic!
  const trimmed = val.trim();
  const isClearUiPhrase =
    (trimmed.includes(' ') && trimmed.length >= 6) ||
    trimmed.endsWith('…') ||
    trimmed.endsWith('?') ||
    trimmed.endsWith('!') ||
    trimmed.includes('&'); // Electron menu mnemonic like "&File", "Cu&t"

  if (!isClearUiPhrase) {
    return { safe: false, reason: 'ambiguous-short-non-ui' };
  }

  // Still block plain array literals like ["Syntax", "Type", "Range"] unless it's a UI array
  if (topScope && topScope.type === 'array' && !topScope.isUiArray) {
    return { safe: false, reason: 'non-ui-array' };
  }

  if (
    (prev &&
      prev.type === 'punct' &&
      (prev.value === '?' ||
        prev.value === ':' ||
        prev.value === '=' ||
        prev.value === ',' ||
        prev.value === '&&' ||
        prev.value === '||' ||
        prev.value === '??')) ||
    (prev && prev.type === 'ident' && prev.value === 'return')
  ) {
    return { safe: true, reason: 'multiword-ui-expr' };
  }

  return { safe: false, reason: 'other' };
}

export function loadDictionaries(localesDir) {
  const exactMain = new Map();
  const exactRenderer = new Map();
  const patternsMain = [];
  const patternsRenderer = [];
  const stats = { files: [], totalExactMain: 0, totalExactRenderer: 0, totalPatterns: 0 };

  if (!fs.existsSync(localesDir)) {
    return { exactMain, exactRenderer, patternsMain, patternsRenderer, stats };
  }

  const files = fs.readdirSync(localesDir).filter((f) => f.endsWith('.json')).sort();
  for (const file of files) {
    const fullPath = path.join(localesDir, file);
    const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const target = data.target || 'renderer';
    stats.files.push(file);

    const entries = data.entries || {};
    for (const [en, zh] of Object.entries(entries)) {
      if (!en || typeof zh !== 'string' || !zh) continue;
      if (target === 'main' || target === 'both') exactMain.set(en, zh);
      if (target === 'renderer' || target === 'both') exactRenderer.set(en, zh);
    }

    const patterns = Array.isArray(data.patterns) ? data.patterns : [];
    for (const p of patterns) {
      if (!p || !p.regex || typeof p.replace !== 'string') continue;
      const compiled = {
        regex: new RegExp(p.regex, p.flags || 'g'),
        replace: p.replace,
        note: p.note || '',
      };
      if (target === 'main' || target === 'both') patternsMain.push(compiled);
      if (target === 'renderer' || target === 'both') patternsRenderer.push(compiled);
      stats.totalPatterns++;
    }
  }

  stats.totalExactMain = exactMain.size;
  stats.totalExactRenderer = exactRenderer.size;

  return { exactMain, exactRenderer, patternsMain, patternsRenderer, stats };
}

export function localizeJsBundle(code, exactMap, patterns = [], { verifySyntax = true, fileLabel = 'bundle.js' } = {}) {
  const tokens = tokenizeJs(code);
  const edits = [];
  const matchedKeys = new Set();

  // Lightweight scope stack tracking (), {}, [] so we know exact createElement argIndex & UI props
  const scopeStack = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    const prev2 = i > 1 ? tokens[i - 2] : null;

    if (tok.type === 'punct') {
      if (tok.value === '(') {
        const isCall = prev && (prev.type === 'ident' || (prev.type === 'punct' && (prev.value === ')' || prev.value === ']')));
        const callName = prev && prev.type === 'ident' ? prev.value : '';
        scopeStack.push({
          type: isCall ? 'call' : 'paren',
          callName,
          isCreateElement: callName === 'createElement',
          forbiddenCall: isCall && FORBIDDEN_CALL_NAMES.has(callName) && callName !== 'createElement',
          argIndex: 0,
        });
        continue;
      }
      if (tok.value === ')') {
        if (scopeStack.length > 0) scopeStack.pop();
        continue;
      }
      if (tok.value === '{') {
        scopeStack.push({ type: 'object', activeUiProp: false });
        continue;
      }
      if (tok.value === '}') {
        if (scopeStack.length > 0) scopeStack.pop();
        continue;
      }
      if (tok.value === '[') {
        // Detect `buttons: [...]`
        const isUiArray = prev?.value === ':' && prev2?.type === 'ident' && (prev2.value === 'buttons' || prev2.value === 'options');
        scopeStack.push({ type: 'array', isUiArray });
        continue;
      }
      if (tok.value === ']') {
        if (scopeStack.length > 0) scopeStack.pop();
        continue;
      }
      if (tok.value === ',') {
        const top = scopeStack.length > 0 ? scopeStack[scopeStack.length - 1] : null;
        if (top && top.type === 'call') top.argIndex++;
        if (top && top.type === 'object') top.activeUiProp = false;
        continue;
      }
      if (tok.value === ':') {
        const top = scopeStack.length > 0 ? scopeStack[scopeStack.length - 1] : null;
        if (top && top.type === 'object' && prev && prev.type === 'ident') {
          const prevBefore = i > 1 ? tokens[i - 2] : null;
          if (prevBefore && (prevBefore.value === '{' || prevBefore.value === ',')) {
            top.activeUiProp = UI_PROP_KEYS.has(prev.value);
          }
        }
        continue;
      }
    }

    if (tok.type !== 'string') continue;
    if (tok.end - tok.start > 420) continue;

    const val = unescapeJsString(tok.raw);
    if (!exactMap.has(val)) continue;

    const ctx = classifyStringContext(tokens, i, val, scopeStack);
    if (!ctx.safe) continue;

    const translated = exactMap.get(val);
    if (translated === val) continue;

    edits.push({
      start: tok.start,
      end: tok.end,
      replacement: JSON.stringify(translated),
      key: val,
    });
    matchedKeys.add(val);
  }

  let out = code;
  if (edits.length > 0) {
    const parts = [];
    let cursor = 0;
    for (const edit of edits) {
      parts.push(code.slice(cursor, edit.start));
      parts.push(edit.replacement);
      cursor = edit.end;
    }
    parts.push(code.slice(cursor));
    out = parts.join('');
  }

  let patternHits = 0;
  for (const p of patterns) {
    const before = out;
    out = out.replace(p.regex, (...args) => {
      patternHits++;
      const groups = args.slice(1, -2);
      return p.replace.replace(/\$(\d+)/g, (_, idx) => groups[Number(idx) - 1] ?? '');
    });
    if (out === before) continue;
  }

  if (verifySyntax) {
    try {
      new vm.Script(out, { filename: fileLabel });
    } catch (err) {
      throw new Error(`语法校验失败 (${fileLabel}): ${err.message}`);
    }
  }

  return {
    code: out,
    replacedCount: edits.length,
    uniqueMatched: matchedKeys.size,
    patternHits,
  };
}
