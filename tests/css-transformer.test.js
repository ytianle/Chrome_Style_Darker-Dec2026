const test = require('node:test');
const assert = require('node:assert/strict');
const cssTransformer = require('../src/content/css-transformer.js');

function makeFakeStyle(entries, priorities = {}) {
  const props = Object.keys(entries);
  const style = {
    length: props.length,
    getPropertyValue: (p) => entries[p] || '',
    getPropertyPriority: (p) => priorities[p] || ''
  };
  props.forEach((p, i) => {
    style[i] = p;
  });
  return style;
}

test('inferVarRoles infers CSS variable roles from property usage and naming', () => {
  const fakeSheets = [
    {
      rules: [
        {
          selectorText: '.card',
          style: makeFakeStyle({
            'background-color': 'var(--surface-main)',
            color: 'var(--ink-primary)',
            'border-color': 'var(--line-subtle)'
          })
        }
      ]
    }
  ];
  const roles = cssTransformer.inferVarRoles(fakeSheets);
  assert.equal(roles.get('--surface-main'), 'bg');
  assert.equal(roles.get('--ink-primary'), 'fg');
  assert.equal(roles.get('--line-subtle'), 'border');
});

test('transformCustomPropValue transforms hex, rgb, and Tailwind HSL triplet variables', () => {
  const varRoles = new Map([
    ['--surface-main', 'bg'],
    ['--ink-primary', 'fg'],
    ['--background', 'bg']
  ]);

  const bgOut = cssTransformer.transformCustomPropValue('--surface-main', '#ffffff', varRoles, {
    preset: 'obsidian'
  });
  assert.ok(bgOut && bgOut.startsWith('#') && bgOut !== '#ffffff');

  const fgOut = cssTransformer.transformCustomPropValue('--ink-primary', '#111111', varRoles, {
    preset: 'obsidian'
  });
  assert.ok(fgOut && fgOut.startsWith('#') && fgOut !== '#111111');

  const hslTripletOut = cssTransformer.transformCustomPropValue(
    '--background',
    '0 0% 100%',
    varRoles,
    { preset: 'obsidian' }
  );
  assert.ok(hslTripletOut && hslTripletOut.includes('%'));
  // L% should drop dramatically from 100% into dark range
  const lMatch = hslTripletOut.match(/\s([\d.]+)%$/);
  assert.ok(lMatch && parseFloat(lMatch[1]) < 20);
});

test('transformCssRules preserves @layer, @media, !important, and skips print & url() images', () => {
  const varRoles = new Map([['--page-bg', 'bg']]);
  const fakeRules = [
    {
      media: { mediaText: 'print' },
      cssRules: [
        { selectorText: 'body', style: makeFakeStyle({ 'background-color': '#ffffff' }) }
      ]
    },
    {
      name: 'components',
      cssRules: [
        {
          selectorText: '.panel',
          style: makeFakeStyle(
            {
              'background-color': '#ffffff',
              'background-image': 'url(/hero.jpg)',
              color: '#222222'
            },
            { color: 'important' }
          )
        }
      ]
    }
  ];

  const css = cssTransformer.transformCssRules(
    fakeRules,
    varRoles,
    'https://example.com/assets/app.css',
    { preset: 'obsidian' }
  );

  assert.ok(!css.includes('print'), 'print media rules should be skipped');
  assert.ok(css.includes('@layer components'), '@layer cascade wrapper must be preserved');
  assert.ok(!css.includes('background-image'), 'photo url() background-image should not be overwritten');
  assert.ok(css.includes('!important'), '!important priority should be preserved');
});

test('buildOptimizedStylesheet outputs base dark defaults and transformed stylesheet rules', () => {
  const sheets = [
    {
      href: 'https://example.com/style.css',
      isCrossOrigin: false,
      rules: [
        {
          selectorText: ':root',
          style: makeFakeStyle({ '--card-bg': '#f8fafc' })
        },
        {
          selectorText: '.card',
          style: makeFakeStyle({ 'background-color': 'var(--card-bg)', color: '#1e293b' })
        }
      ]
    }
  ];

  const output = cssTransformer.buildOptimizedStylesheet(sheets, {
    preset: 'midnight',
    brightness: 100,
    contrast: 100,
    warmth: 0,
    dimImages: 90
  });

  assert.ok(output.includes('color-scheme: dark;'));
  assert.ok(output.includes('--card-bg:'));
  assert.ok(output.includes('.card {'));
  assert.ok(output.includes('brightness(0.90)'));
});
