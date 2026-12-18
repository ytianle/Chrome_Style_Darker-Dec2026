const test = require('node:test');
const assert = require('node:assert/strict');
const nativeDetector = require('../src/content/native-detector.js');

test('rewriteDarkMediaCondition transforms simple and compound prefers-color-scheme queries', () => {
  assert.equal(nativeDetector.rewriteDarkMediaCondition('(prefers-color-scheme: dark)'), 'all');
  assert.equal(
    nativeDetector.rewriteDarkMediaCondition('(prefers-color-scheme: dark) and (min-width: 768px)'),
    '(min-width: 768px)'
  );
  assert.equal(
    nativeDetector.rewriteDarkMediaCondition('screen and (prefers-color-scheme: dark)'),
    'screen'
  );
  assert.equal(
    nativeDetector.rewriteDarkMediaCondition('(prefers-color-scheme: light), (prefers-color-scheme: dark)'),
    'all'
  );
});

test('resolveCssUrls resolves relative urls while leaving data:, http:, and hash urls untouched', () => {
  const base = 'https://cdn.example.com/styles/theme/dark.css';
  assert.equal(
    nativeDetector.resolveCssUrls('background: url("../img/bg.png") no-repeat;', base),
    'background: url("https://cdn.example.com/styles/img/bg.png") no-repeat;'
  );
  assert.equal(
    nativeDetector.resolveCssUrls('background: url("data:image/svg+xml;utf8,<svg></svg>");', base),
    'background: url("data:image/svg+xml;utf8,<svg></svg>");'
  );
  assert.equal(
    nativeDetector.resolveCssUrls('fill: url(#grad);', base),
    'fill: url(#grad);'
  );
});

test('findMatchingNativeHooksFromSelectors detects framework & site native dark hooks', () => {
  const matched = nativeDetector.findMatchingNativeHooksFromSelectors([
    'body',
    '.btn-primary',
    'html.dark .card',
    '[data-bs-theme="dark"] .navbar',
    '[data-theme="dark"]'
  ]);
  const ids = matched.map((h) => h.id);
  assert.ok(ids.includes('class-html-dark'));
  assert.ok(ids.includes('attr-data-bs-theme-dark'));
  assert.ok(ids.includes('attr-data-theme-dark'));
});

test('evaluateDarknessMetrics distinguishes dark pages from light pages accurately', () => {
  const darkRes = nativeDetector.evaluateDarknessMetrics([
    { bg: { r: 18, g: 20, b: 24, a: 1 }, fg: { r: 230, g: 235, b: 240, a: 1 } },
    { bg: { r: 26, g: 28, b: 34, a: 1 }, fg: { r: 210, g: 215, b: 225, a: 1 } },
    { bg: { r: 18, g: 20, b: 24, a: 1 }, fg: { r: 225, g: 225, b: 225, a: 1 } }
  ]);
  assert.equal(darkRes.isDark, true);

  const lightRes = nativeDetector.evaluateDarknessMetrics([
    { bg: { r: 255, g: 255, b: 255, a: 1 }, fg: { r: 20, g: 20, b: 20, a: 1 } },
    { bg: { r: 245, g: 247, b: 250, a: 1 }, fg: { r: 30, g: 30, b: 30, a: 1 } },
    { bg: { r: 25, g: 25, b: 25, a: 1 }, fg: { r: 255, g: 255, b: 255, a: 1 } } // dark header only
  ]);
  assert.equal(lightRes.isDark, false);
});

test('extractDarkMediaCssFromRules extracts nested and compound prefers-color-scheme: dark rules', () => {
  const fakeRules = [
    {
      media: { mediaText: '(prefers-color-scheme: dark)' },
      cssRules: [
        { cssText: ':root { --bg: #0d1117; color: #f0f6fc; }' }
      ]
    },
    {
      conditionText: '(display: grid)',
      cssRules: [
        {
          media: { mediaText: '(prefers-color-scheme: dark) and (min-width: 768px)' },
          cssRules: [{ cssText: '.sidebar { background: #161b22; }' }]
        }
      ]
    }
  ];

  const chunks = nativeDetector.extractDarkMediaCssFromRules(fakeRules, '', []);
  assert.equal(chunks.length, 2);
  assert.ok(chunks[0].includes('--bg: #0d1117'));
  assert.ok(chunks[1].includes('@supports (display: grid)'));
  assert.ok(chunks[1].includes('@media (min-width: 768px)'));
});
