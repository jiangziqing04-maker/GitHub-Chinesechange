const START_MARKER = '<!-- GHCC:START -->';
const END_MARKER = '<!-- GHCC:END -->';

const INJECT_BLOCK = `${START_MARKER}<link rel="stylesheet" href="ghcc/ghcc-base.css"><script defer src="ghcc/ghcc-themes.js"></script><script defer src="ghcc/ghcc-runtime.js"></script>${END_MARKER}`;

export function injectIndexHtml(html) {
  // Strip existing block if present
  const stripped = html.replace(
    new RegExp(`${START_MARKER}[\\s\\S]*?${END_MARKER}`, 'g'),
    ''
  );

  if (stripped.includes('</head>')) {
    return stripped.replace('</head>', `${INJECT_BLOCK}</head>`);
  }
  return stripped + INJECT_BLOCK;
}
