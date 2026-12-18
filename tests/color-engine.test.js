const test = require('node:test');
const assert = require('node:assert/strict');
const colorEngine = require('../src/shared/color-engine.js');

test('parseColor parses hex, rgb, hsl, oklch, oklab, and named colors', () => {
  assert.deepEqual(colorEngine.parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(colorEngine.parseColor('#11223380'), {
    r: 17,
    g: 34,
    b: 51,
    a: 128 / 255
  });
  assert.deepEqual(colorEngine.parseColor('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30, a: 1 });
  assert.deepEqual(colorEngine.parseColor('rgba(10 20 30 / 50%)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(colorEngine.parseColor('hsl(0, 100%, 50%)'), { r: 255, g: 0, b: 0, a: 1 });
  assert.deepEqual(colorEngine.parseColor('white'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(colorEngine.parseColor('transparent'), { r: 0, g: 0, b: 0, a: 0 });
  assert.equal(colorEngine.parseColor('var(--bg)'), null);

  const oklchWhite = colorEngine.parseColor('oklch(1 0 0)');
  assert.ok(oklchWhite && oklchWhite.r >= 253 && oklchWhite.g >= 253 && oklchWhite.b >= 253);

  const oklabDark = colorEngine.parseColor('oklab(0.2 0 0)');
  assert.ok(oklabDark && oklabDark.r < 35 && oklabDark.g < 35 && oklabDark.b < 35);
});

test('transformColor maps light backgrounds dark while preserving dark backgrounds', () => {
  const whiteBg = colorEngine.parseColor(
    colorEngine.transformColor('#ffffff', 'bg', { preset: 'obsidian' })
  );
  assert.ok(colorEngine.relativeLuminance(whiteBg.r, whiteBg.g, whiteBg.b) < 0.05);

  const grayCard = colorEngine.parseColor(
    colorEngine.transformColor('#e5e7eb', 'bg', { preset: 'obsidian' })
  );
  assert.ok(
    colorEngine.relativeLuminance(grayCard.r, grayCard.g, grayCard.b) >
      colorEngine.relativeLuminance(whiteBg.r, whiteBg.g, whiteBg.b),
    'off-white card should stay slightly elevated above pure white canvas'
  );

  // Already dark background should remain dark
  const alreadyDark = colorEngine.parseColor(
    colorEngine.transformColor('#111827', 'bg', { preset: 'obsidian' })
  );
  assert.ok(colorEngine.relativeLuminance(alreadyDark.r, alreadyDark.g, alreadyDark.b) < 0.05);
});

test('transformColor lightens dark text & links while keeping white text light', () => {
  const blackText = colorEngine.parseColor(
    colorEngine.transformColor('#000000', 'fg', { preset: 'obsidian' })
  );
  assert.ok(colorEngine.relativeLuminance(blackText.r, blackText.g, blackText.b) > 0.65);

  const blueLink = colorEngine.parseColor(
    colorEngine.transformColor('#0969da', 'fg', { preset: 'obsidian' })
  );
  const darkSurface = colorEngine.parseColor('#14161a');
  assert.ok(
    colorEngine.contrastRatio(blueLink, darkSurface) >= 4.5,
    'transformed blue link must maintain >= 4.5 WCAG contrast on dark surface'
  );

  const whiteText = colorEngine.parseColor(
    colorEngine.transformColor('#ffffff', 'fg', { preset: 'obsidian' })
  );
  assert.ok(colorEngine.relativeLuminance(whiteText.r, whiteText.g, whiteText.b) > 0.85);
});

test('ensureTextContrast repairs dark-on-dark contrast to target ratio', () => {
  const fixed = colorEngine.ensureTextContrast(
    { r: 25, g: 25, b: 25, a: 1 },
    { r: 20, g: 22, b: 26, a: 1 },
    4.5
  );
  assert.ok(colorEngine.contrastRatio(fixed, { r: 20, g: 22, b: 26, a: 1 }) >= 4.5);
});

test('transformColorsInCssValue transforms gradients/borders while protecting url() and var()', () => {
  const grad = colorEngine.transformColorsInCssValue(
    'linear-gradient(to bottom, #ffffff, #f0f0f0)',
    'bg',
    { preset: 'obsidian' }
  );
  assert.equal(grad.changed, true);
  assert.ok(!grad.value.includes('#ffffff'));
  assert.ok(grad.value.startsWith('linear-gradient(to bottom,'));

  const withUrl = colorEngine.transformColorsInCssValue(
    'white url("https://example.com/white/black/logo.png") no-repeat',
    'bg',
    { preset: 'obsidian' }
  );
  assert.equal(withUrl.changed, true);
  assert.ok(withUrl.value.includes('url("https://example.com/white/black/logo.png")'));

  const withVar = colorEngine.transformColorsInCssValue('var(--bg-white)', 'bg', {
    preset: 'obsidian'
  });
  assert.equal(withVar.changed, false);
  assert.equal(withVar.value, 'var(--bg-white)');
});
