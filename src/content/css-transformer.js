(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const constants = require('../shared/constants.js');
    const colorEngine = require('../shared/color-engine.js');
    const nativeDetector = require('./native-detector.js');
    module.exports = factory(Object.assign({}, constants, colorEngine, nativeDetector));
  } else {
    root.__CSD__ = Object.assign(root.__CSD__ || {}, factory(root.__CSD__ || {}));
  }
})(typeof globalThis !== 'undefined' ? globalThis : self, function (deps) {
  const THEME_PRESETS = deps.THEME_PRESETS || {};
  const parseColor = deps.parseColor;
  const relativeLuminance = deps.relativeLuminance;
  const contrastRatio = deps.contrastRatio;
  const formatColor = deps.formatColor;
  const transformRgb = deps.transformRgb;
  const transformColor = deps.transformColor;
  const ensureTextContrast = deps.ensureTextContrast;
  const transformColorsInCssValue = deps.transformColorsInCssValue;
  const resolveCssUrls = deps.resolveCssUrls;
  const isPrefersDarkMedia = deps.isPrefersDarkMedia;
  const getEffectiveBackground = deps.getEffectiveBackground;

  const PROP_ROLE_MAP = {
    'background-color': 'bg',
    background: 'bg',
    'background-image': 'bg',
    'scrollbar-color': 'bg',
    color: 'fg',
    'caret-color': 'fg',
    'text-decoration-color': 'fg',
    '-webkit-text-fill-color': 'fg',
    'border-color': 'border',
    'border-top-color': 'border',
    'border-right-color': 'border',
    'border-bottom-color': 'border',
    'border-left-color': 'border',
    border: 'border',
    'border-top': 'border',
    'border-right': 'border',
    'border-bottom': 'border',
    'border-left': 'border',
    'outline-color': 'border',
    outline: 'border',
    'column-rule-color': 'border',
    'column-rule': 'border',
    'box-shadow': 'shadow',
    'text-shadow': 'shadow',
    fill: 'svg',
    stroke: 'svg',
    'stop-color': 'svg'
  };

  function inferRoleFromVarName(varName) {
    const lower = varName.toLowerCase();
    if (/(?:bg|background|surface|canvas|card|panel|popover|modal|backdrop|fill-surface)/.test(lower)) {
      return 'bg';
    }
    if (/(?:text|fg|foreground|ink|title|heading|muted|label|link|accent)/.test(lower)) {
      return 'fg';
    }
    if (/(?:border|divider|outline|stroke|line|ring|separator)/.test(lower)) {
      return 'border';
    }
    if (/shadow/.test(lower)) {
      return 'shadow';
    }
    return null;
  }

  function recordVarRolesFromRules(rules, varUsageMap) {
    if (!rules) return;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (rule.href && rule.styleSheet) {
        try {
          if (rule.styleSheet.cssRules) {
            recordVarRolesFromRules(rule.styleSheet.cssRules, varUsageMap);
          }
        } catch {
          // Cross-origin @import skipped
        }
        continue;
      }
      if (rule.style) {
        const style = rule.style;
        for (let j = 0; j < style.length; j++) {
          const prop = style[j];
          const role = PROP_ROLE_MAP[prop];
          if (!role) continue;
          const val = style.getPropertyValue(prop);
          if (!val || !val.includes('var(')) continue;
          const matches = val.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g);
          for (const m of matches) {
            const name = m[1];
            if (!varUsageMap.has(name)) {
              varUsageMap.set(name, new Set());
            }
            varUsageMap.get(name).add(role);
          }
        }
      }
      if (rule.cssRules && rule.cssRules.length > 0) {
        recordVarRolesFromRules(rule.cssRules, varUsageMap);
      }
    }
  }

  function inferVarRoles(sheetRecords) {
    const usageMap = new Map();
    for (const rec of sheetRecords) {
      if (rec && rec.rules) {
        recordVarRolesFromRules(rec.rules, usageMap);
      }
    }

    const resolved = new Map();
    for (const [name, roles] of usageMap.entries()) {
      if (roles.size === 1) {
        resolved.set(name, Array.from(roles)[0]);
      } else {
        // Mixed usage (e.g. bg + fg): use explicit name hint if unambiguous, otherwise skip
        const hinted = inferRoleFromVarName(name);
        if (hinted) {
          resolved.set(name, hinted);
        }
      }
    }
    return resolved;
  }

  function transformCustomPropValue(varName, val, varRoles, options) {
    const trimmed = (val || '').trim();
    if (!trimmed || trimmed.includes('var(')) return null;

    const role = varRoles.get(varName) || inferRoleFromVarName(varName);
    if (!role) return null;

    // Support Tailwind/Shadcn bare HSL triplet custom properties like "0 0% 100%"
    const hslTriplet = trimmed.match(
      /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%(?:\s*\/\s*([\d.%]+))?$/
    );
    if (hslTriplet) {
      const h = parseFloat(hslTriplet[1]);
      const s = parseFloat(hslTriplet[2]);
      const l = parseFloat(hslTriplet[3]);
      const rgb = deps.hslToRgb(h, s / 100, l / 100);
      const outRgb = transformRgb({ ...rgb, a: 1 }, role, options);
      const outHsl = deps.rgbToHsl(outRgb.r, outRgb.g, outRgb.b);
      const hOut = Math.round(outHsl.h * 10) / 10;
      const sOut = Math.round(outHsl.s * 1000) / 10;
      const lOut = Math.round(outHsl.l * 1000) / 10;
      return hslTriplet[4]
        ? `${hOut} ${sOut}% ${lOut}% / ${hslTriplet[4]}`
        : `${hOut} ${sOut}% ${lOut}%`;
    }

    // Only transform if the value is a single color, gradient, or shadow
    const isGradient = /gradient\(/i.test(trimmed);
    const isSingleColor = Boolean(parseColor(trimmed));
    if (!isGradient && !isSingleColor && role !== 'shadow' && role !== 'border') {
      return null;
    }

    const res = transformColorsInCssValue(trimmed, role, options);
    return res.changed ? res.value : null;
  }

  function transformStyleDeclaration(style, varRoles, baseUrl, options) {
    if (!style || style.length === 0) return '';
    const outDecls = [];
    const seenProps = new Set();

    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (!prop || seenProps.has(prop)) continue;
      seenProps.add(prop);

      const rawVal = style.getPropertyValue(prop);
      if (!rawVal) continue;
      const trimmed = rawVal.trim();
      if (
        trimmed === 'initial' ||
        trimmed === 'inherit' ||
        trimmed === 'unset' ||
        trimmed === 'revert' ||
        trimmed === 'none' ||
        trimmed === 'transparent'
      ) {
        continue;
      }

      const priority = style.getPropertyPriority(prop);
      const importantSuffix = priority ? ` !${priority}` : '';

      if (prop.startsWith('--')) {
        const transformedVar = transformCustomPropValue(prop, trimmed, varRoles, options);
        if (transformedVar) {
          outDecls.push(`${prop}: ${transformedVar}${importantSuffix};`);
        }
        continue;
      }

      const role = PROP_ROLE_MAP[prop];
      if (!role) continue;

      if (prop === 'background-image' && !/gradient\(/i.test(trimmed)) {
        // Never overwrite photo/SVG url(...) background images
        continue;
      }

      // If `background` shorthand contains both url(...) and color, CSSOM splits into
      // `background-image` and `background-color`, so handle `background-color` cleanly
      if (prop === 'background' && /url\(/i.test(trimmed) && !/gradient\(/i.test(trimmed)) {
        const res = transformColorsInCssValue(trimmed, 'bg', options);
        if (res.changed) {
          const finalVal = baseUrl ? resolveCssUrls(res.value, baseUrl) : res.value;
          outDecls.push(`${prop}: ${finalVal}${importantSuffix};`);
        }
        continue;
      }

      const res = transformColorsInCssValue(trimmed, role, options);
      if (res.changed) {
        const finalVal = baseUrl ? resolveCssUrls(res.value, baseUrl) : res.value;
        outDecls.push(`${prop}: ${finalVal}${importantSuffix};`);
      }
    }

    return outDecls.join(' ');
  }

  function transformCssRules(rules, varRoles, baseUrl, options) {
    if (!rules) return '';
    const chunks = [];

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const ctorName = rule && rule.constructor ? rule.constructor.name : '';

      if (ctorName === 'CSSImportRule' || (rule.href && rule.styleSheet)) {
        const importMedia = rule.media && rule.media.mediaText;
        if (importMedia && (/\bprint\b/i.test(importMedia) || isPrefersDarkMedia(importMedia))) {
          continue;
        }
        try {
          if (rule.styleSheet && rule.styleSheet.cssRules) {
            const inner = transformCssRules(
              rule.styleSheet.cssRules,
              varRoles,
              rule.styleSheet.href || baseUrl,
              options
            );
            if (inner) chunks.push(inner);
          }
        } catch {
          // Cross-origin @import skipped
        }
        continue;
      }

      if (rule.media && typeof rule.media.mediaText === 'string') {
        const mediaText = rule.media.mediaText;
        if (/\bprint\b/i.test(mediaText) || isPrefersDarkMedia(mediaText)) {
          continue;
        }
        const inner = transformCssRules(rule.cssRules, varRoles, baseUrl, options);
        if (inner) {
          chunks.push(`@media ${mediaText} {\n${inner}\n}`);
        }
        continue;
      }

      if (ctorName === 'CSSLayerBlockRule' || (typeof rule.name === 'string' && rule.cssRules)) {
        const header = rule.name ? `@layer ${rule.name}` : '@layer';
        const inner = transformCssRules(rule.cssRules, varRoles, baseUrl, options);
        if (inner) {
          chunks.push(`${header} {\n${inner}\n}`);
        }
        continue;
      }

      if (ctorName === 'CSSSupportsRule' || (rule.conditionText && !rule.media && rule.cssRules)) {
        const inner = transformCssRules(rule.cssRules, varRoles, baseUrl, options);
        if (inner) {
          chunks.push(`@supports ${rule.conditionText} {\n${inner}\n}`);
        }
        continue;
      }

      if (rule.selectorText) {
        const decls = transformStyleDeclaration(rule.style, varRoles, baseUrl, options);
        let nestedCss = '';
        if (rule.cssRules && rule.cssRules.length > 0) {
          nestedCss = transformCssRules(rule.cssRules, varRoles, baseUrl, options);
        }
        if (decls || nestedCss) {
          chunks.push(`${rule.selectorText} { ${decls}${nestedCss ? '\n' + nestedCss : ''} }`);
        }
      }
    }

    return chunks.join('\n');
  }

  function getAdjustedPresetPalette(options) {
    const presetId = (options && options.preset) || 'obsidian';
    const preset = THEME_PRESETS[presetId] || THEME_PRESETS.obsidian;
    const adjust = (hex, role) => {
      const rgb = parseColor(hex);
      if (!rgb) return hex;
      // Apply global brightness/contrast/warmth to preset base tokens
      const brightness = ((options && options.brightness) || 100) / 100;
      const contrast = ((options && options.contrast) || 100) / 100;
      const warmth = Math.min(0.5, Math.max(0, ((options && options.warmth) || 0) / 100));
      let r = (rgb.r - 128) * contrast + 128;
      let g = (rgb.g - 128) * contrast + 128;
      let b = (rgb.b - 128) * contrast + 128;
      r *= brightness;
      g *= brightness;
      b *= brightness;
      if (warmth > 0) {
        r *= 1 + warmth * 0.06;
        g *= 1 - warmth * 0.03;
        b *= 1 - warmth * 0.24;
      }
      if (role === 'bg') {
        r = Math.min(60, Math.max(0, r));
        g = Math.min(60, Math.max(0, g));
        b = Math.min(65, Math.max(0, b));
      }
      return formatColor({ r, g, b, a: 1 });
    };

    return {
      baseBg: adjust(preset.baseBg, 'bg'),
      surfaceBg: adjust(preset.surfaceBg, 'bg'),
      elevatedBg: adjust(preset.elevatedBg, 'bg'),
      textPrimary: adjust(preset.textPrimary, 'fg'),
      textMuted: adjust(preset.textMuted, 'fg'),
      linkColor: preset.linkColor,
      borderColor: adjust(preset.borderColor, 'border')
    };
  }

  function buildBaseThemeCss(options) {
    const pal = getAdjustedPresetPalette(options);
    const dimImages = options && typeof options.dimImages === 'number' ? options.dimImages : 92;
    const dimFilter = dimImages < 99 ? `brightness(${(dimImages / 100).toFixed(2)})` : '';

    return `
:where(:root, html) {
  color-scheme: dark;
  background-color: ${pal.baseBg};
  color: ${pal.textPrimary};
}
:where(body) {
  background-color: ${pal.baseBg};
  color: ${pal.textPrimary};
}
:where(a:link) {
  color: ${pal.linkColor};
}
:where(a:visited) {
  color: #b392f0;
}
:where(input, textarea, select, button) {
  background-color: ${pal.surfaceBg};
  color: ${pal.textPrimary};
  border-color: ${pal.borderColor};
}
:where(table, th, td, blockquote, pre, code) {
  border-color: ${pal.borderColor};
}
:where(pre, code) {
  background-color: ${pal.surfaceBg};
}
:where(hr) {
  border-color: ${pal.borderColor};
}
:where([bgcolor]) {
  background-color: ${pal.baseBg};
}
:where([text]) {
  color: ${pal.textPrimary};
}
::selection {
  background-color: #2b4c7e;
  color: #f8fafc;
}
${dimFilter ? `:where(img:not([src$=".svg"]), video, picture > img) { filter: ${dimFilter}; }` : ''}
`.trim();
  }

  function buildOptimizedStylesheet(sheetRecords, options) {
    const varRoles = inferVarRoles(sheetRecords);
    const baseCss = buildBaseThemeCss(options);
    const ruleChunks = [baseCss];

    for (const rec of sheetRecords) {
      if (!rec || !rec.rules) continue;
      const transformed = transformCssRules(
        rec.rules,
        varRoles,
        rec.isCrossOrigin ? rec.href : '',
        options
      );
      if (transformed) {
        ruleChunks.push(transformed);
      }
    }

    return ruleChunks.join('\n\n');
  }

  function buildFilterModeCss(options) {
    const brightness = ((options && options.brightness) || 100) / 100;
    const contrast = ((options && options.contrast) || 100) / 100;
    const warmth = Math.min(0.5, Math.max(0, ((options && options.warmth) || 0) / 100));
    const dimImages = ((options && options.dimImages) || 92) / 100;

    return `
html {
  background-color: #ffffff !important;
  color-scheme: dark !important;
  filter: invert(0.92) hue-rotate(180deg) brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(2)}) sepia(${warmth.toFixed(2)}) !important;
}
img,
video,
picture,
canvas,
iframe,
svg image,
[style*="background-image"]:not([style*="gradient"]) {
  filter: invert(1) hue-rotate(180deg) brightness(${dimImages.toFixed(2)}) !important;
}
`.trim();
  }

  // Tracks original inline style values so disabling or re-theming restores cleanly
  class InlineStyleManager {
    constructor() {
      this.originals = new WeakMap();
      this.legacyOriginals = new WeakMap();
      this.contrastOriginals = new WeakMap();
    }

    saveInlineProp(el, prop) {
      let map = this.originals.get(el);
      if (!map) {
        map = new Map();
        this.originals.set(el, map);
      }
      if (!map.has(prop)) {
        map.set(prop, {
          value: el.style.getPropertyValue(prop),
          priority: el.style.getPropertyPriority(prop)
        });
      }
    }

    transformElementInlineStyles(el, options) {
      if (!el || el.nodeType !== 1 || !el.style) return;

      // Legacy HTML color attributes (<body bgcolor>, <font color>)
      if (el.hasAttribute('bgcolor') || el.hasAttribute('text')) {
        if (!this.legacyOriginals.has(el)) {
          this.legacyOriginals.set(el, {
            bgcolor: el.getAttribute('bgcolor'),
            text: el.getAttribute('text')
          });
        }
        const bgAttr = el.getAttribute('bgcolor');
        if (bgAttr) {
          const mapped = transformColor(bgAttr, 'bg', options);
          if (mapped) {
            this.saveInlineProp(el, 'background-color');
            el.style.setProperty('background-color', mapped);
          }
        }
        const textAttr = el.getAttribute('text');
        if (textAttr) {
          const mapped = transformColor(textAttr, 'fg', options);
          if (mapped) {
            this.saveInlineProp(el, 'color');
            el.style.setProperty('color', mapped);
          }
        }
      }

      if (el.style.length === 0) return;

      const propsToCheck = [];
      for (let i = 0; i < el.style.length; i++) {
        propsToCheck.push(el.style[i]);
      }

      for (const prop of propsToCheck) {
        const role = PROP_ROLE_MAP[prop];
        if (!role && !prop.startsWith('--')) continue;
        const val = el.style.getPropertyValue(prop);
        if (!val) continue;
        if (prop === 'background-image' && !/gradient\(/i.test(val)) continue;

        const targetRole = role || inferRoleFromVarName(prop);
        if (!targetRole) continue;

        const res = transformColorsInCssValue(val, targetRole, options);
        if (res.changed) {
          this.saveInlineProp(el, prop);
          const priority = el.style.getPropertyPriority(prop);
          el.style.setProperty(prop, res.value, priority);
        }
      }
    }

    transformSubtree(rootEl, options) {
      if (!rootEl) return;
      if (rootEl.nodeType === 1) {
        this.transformElementInlineStyles(rootEl, options);
      }
      const styled = rootEl.querySelectorAll
        ? rootEl.querySelectorAll('[style], [bgcolor], [text]')
        : [];
      for (let i = 0; i < styled.length; i++) {
        this.transformElementInlineStyles(styled[i], options);
      }
    }

    applyContrastGuard(doc, win, options) {
      const d = doc || document;
      const view = win || window;
      if (!d.body) return;

      const pal = getAdjustedPresetPalette(options);
      const candidates = d.body.querySelectorAll(
        'body, main, article, section, aside, header, footer, nav, div, p, span, a, li, td, th, h1, h2, h3, h4, h5, h6, label, button'
      );
      const limit = Math.min(candidates.length, 450);

      for (let i = 0; i < limit; i++) {
        const el = candidates[i];
        if (!el || el.id?.startsWith('__csd_')) continue;
        const cs = view.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;

        const hasBgImage = cs.backgroundImage && cs.backgroundImage !== 'none' && !/gradient\(/i.test(cs.backgroundImage);
        const ownBg = parseColor(cs.backgroundColor);

        // Fix bright unstyled container boxes missed by stylesheets
        if (ownBg && ownBg.a > 0.4 && !hasBgImage) {
          const ownLum = relativeLuminance(ownBg.r, ownBg.g, ownBg.b);
          if (ownLum > 0.72) {
            const mappedBg = formatColor(transformRgb(ownBg, 'bg', options));
            if (mappedBg) {
              this.saveContrastProp(el, 'background-color');
              el.style.setProperty('background-color', mappedBg, 'important');
            }
          }
        }

        // Only verify text contrast on elements that directly contain non-empty text
        let hasDirectText = false;
        for (let c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3 && c.nodeValue && c.nodeValue.trim().length > 0) {
            hasDirectText = true;
            break;
          }
        }
        if (!hasDirectText) continue;

        const fg = parseColor(cs.color);
        if (!fg || fg.a < 0.1) continue;
        const effBg = getEffectiveBackground(el, view);
        const bgLum = relativeLuminance(effBg.r, effBg.g, effBg.b);
        const fgLum = relativeLuminance(fg.r, fg.g, fg.b);

        if (bgLum < 0.25 && fgLum < 0.25 && contrastRatio(fg, effBg) < 3.8) {
          const fixed = ensureTextContrast(fg, effBg, 4.8);
          this.saveContrastProp(el, 'color');
          el.style.setProperty('color', formatColor(fixed) || pal.textPrimary, 'important');
        } else if (bgLum > 0.72 && fgLum > 0.70 && contrastRatio(fg, effBg) < 3.8) {
          const fixed = ensureTextContrast(fg, effBg, 4.8);
          this.saveContrastProp(el, 'color');
          el.style.setProperty('color', formatColor(fixed), 'important');
        }
      }
    }

    saveContrastProp(el, prop) {
      let map = this.contrastOriginals.get(el);
      if (!map) {
        map = new Map();
        this.contrastOriginals.set(el, map);
      }
      if (!map.has(prop)) {
        map.set(prop, {
          value: el.style.getPropertyValue(prop),
          priority: el.style.getPropertyPriority(prop)
        });
      }
    }

    restoreElement(el, store) {
      const map = store.get(el);
      if (!map) return;
      for (const [prop, orig] of map.entries()) {
        if (orig.value) {
          el.style.setProperty(prop, orig.value, orig.priority);
        } else {
          el.style.removeProperty(prop);
        }
      }
      store.delete(el);
    }

    restoreAll(rootEl) {
      const d = rootEl || document;
      const all = d.querySelectorAll ? d.querySelectorAll('*') : [];
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        this.restoreElement(el, this.contrastOriginals);
        this.restoreElement(el, this.originals);
      }
      if (d.documentElement) {
        this.restoreElement(d.documentElement, this.contrastOriginals);
        this.restoreElement(d.documentElement, this.originals);
      }
      if (d.body) {
        this.restoreElement(d.body, this.contrastOriginals);
        this.restoreElement(d.body, this.originals);
      }
    }
  }

  return {
    PROP_ROLE_MAP,
    inferRoleFromVarName,
    inferVarRoles,
    transformCustomPropValue,
    transformStyleDeclaration,
    transformCssRules,
    getAdjustedPresetPalette,
    buildBaseThemeCss,
    buildOptimizedStylesheet,
    buildFilterModeCss,
    InlineStyleManager
  };
});
