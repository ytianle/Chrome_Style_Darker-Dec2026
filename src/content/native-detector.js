(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const constants = require('../shared/constants.js');
    const colorEngine = require('../shared/color-engine.js');
    module.exports = factory(Object.assign({}, constants, colorEngine));
  } else {
    root.__CSD__ = Object.assign(root.__CSD__ || {}, factory(root.__CSD__ || {}));
  }
})(typeof globalThis !== 'undefined' ? globalThis : self, function (deps) {
  const NATIVE_DARK_HOOKS = deps.NATIVE_DARK_HOOKS || [];
  const parseColor = deps.parseColor;
  const relativeLuminance = deps.relativeLuminance;

  function isPrefersDarkMedia(mediaText) {
    if (!mediaText || typeof mediaText !== 'string') return false;
    return /\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i.test(mediaText);
  }

  function isPrefersLightMedia(mediaText) {
    if (!mediaText || typeof mediaText !== 'string') return false;
    return /\(\s*prefers-color-scheme\s*:\s*light\s*\)/i.test(mediaText);
  }

  /**
   * Rewrites a media query containing `(prefers-color-scheme: dark)` so it applies unconditionally
   * when forced dark, while keeping other query conditions like `(min-width: 768px)`.
   */
  function rewriteDarkMediaCondition(mediaText) {
    if (!mediaText) return 'all';
    // Split comma-separated media query list and transform each branch that matches dark
    const branches = mediaText
      .split(',')
      .map((branch) => branch.trim())
      .filter(Boolean);

    const rewritten = [];
    for (const branch of branches) {
      if (isPrefersLightMedia(branch)) continue;
      if (isPrefersDarkMedia(branch)) {
        let next = branch
          .replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s+and\s+/gi, '')
          .replace(/\s+and\s+\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, '')
          .replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, 'all')
          .trim();
        if (!next) next = 'all';
        rewritten.push(next);
      } else {
        rewritten.push(branch);
      }
    }
    return rewritten.length > 0 ? rewritten.join(', ') : 'not all';
  }

  function resolveCssUrls(cssText, baseUrl) {
    if (!cssText || !baseUrl) return cssText;
    return cssText.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl) => {
      const trimmed = (rawUrl || '').trim();
      if (
        !trimmed ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('blob:') ||
        trimmed.startsWith('#') ||
        /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
      ) {
        return full;
      }
      try {
        const resolved = new URL(trimmed, baseUrl).href;
        return `url("${resolved}")`;
      } catch {
        return full;
      }
    });
  }

  function stripAtImports(cssText) {
    if (!cssText) return { cleaned: '', imports: [] };
    const imports = [];
    const cleaned = cssText.replace(/@import\s+(?:url\()?['"]?([^'")\s;]+)['"]?\)?[^;]*;/gi, (_, url) => {
      if (url) imports.push(url);
      return '';
    });
    return { cleaned, imports };
  }

  function extractDarkMediaCssFromRules(rules, baseUrl, wrappers) {
    const chunks = [];
    const activeWrappers = wrappers || [];
    if (!rules) return chunks;

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      const ctorName = rule && rule.constructor ? rule.constructor.name : '';

      if (ctorName === 'CSSImportRule' || (rule.href && rule.styleSheet)) {
        try {
          const importedRules = rule.styleSheet && rule.styleSheet.cssRules;
          const importMedia = rule.media && rule.media.mediaText;
          if (importedRules) {
            if (isPrefersDarkMedia(importMedia)) {
              const rewritten = rewriteDarkMediaCondition(importMedia);
              let innerCss = serializeRules(importedRules, rule.styleSheet.href || baseUrl);
              if (innerCss) {
                if (rewritten !== 'all') {
                  innerCss = `@media ${rewritten} {\n${innerCss}\n}`;
                }
                chunks.push(wrapWithAncestors(innerCss, activeWrappers));
              }
            } else {
              const nested = extractDarkMediaCssFromRules(
                importedRules,
                rule.styleSheet.href || baseUrl,
                activeWrappers
              );
              chunks.push(...nested);
            }
          }
        } catch {
          // Cross-origin @import handled separately if needed
        }
        continue;
      }

      if (rule.media && typeof rule.media.mediaText === 'string') {
        const mediaText = rule.media.mediaText;
        if (isPrefersDarkMedia(mediaText)) {
          const rewritten = rewriteDarkMediaCondition(mediaText);
          let innerCss = serializeRules(rule.cssRules, baseUrl);
          if (innerCss) {
            if (rewritten !== 'all') {
              innerCss = `@media ${rewritten} {\n${innerCss}\n}`;
            }
            chunks.push(wrapWithAncestors(innerCss, activeWrappers));
          }
          continue;
        }
        // Recurse into non-prefers-color-scheme media rule (e.g. @media screen { @media (prefers-color-scheme: dark) ... })
        const nested = extractDarkMediaCssFromRules(
          rule.cssRules,
          baseUrl,
          activeWrappers.concat([`@media ${mediaText}`])
        );
        chunks.push(...nested);
      } else if (ctorName === 'CSSLayerBlockRule' || (typeof rule.name === 'string' && rule.cssRules)) {
        const header = rule.name ? `@layer ${rule.name}` : '@layer';
        const nested = extractDarkMediaCssFromRules(
          rule.cssRules,
          baseUrl,
          activeWrappers.concat([header])
        );
        chunks.push(...nested);
      } else if (ctorName === 'CSSSupportsRule' || (rule.conditionText && !rule.media && rule.cssRules)) {
        const header = `@supports ${rule.conditionText}`;
        const nested = extractDarkMediaCssFromRules(
          rule.cssRules,
          baseUrl,
          activeWrappers.concat([header])
        );
        chunks.push(...nested);
      } else if (rule.selectorText && rule.cssRules && rule.cssRules.length > 0) {
        // CSS Nesting inside CSSStyleRule
        const nested = extractDarkMediaCssFromRules(
          rule.cssRules,
          baseUrl,
          activeWrappers.concat([rule.selectorText])
        );
        chunks.push(...nested);
      }
    }
    return chunks;
  }

  function wrapWithAncestors(cssBody, wrappers) {
    let out = cssBody;
    for (let i = wrappers.length - 1; i >= 0; i--) {
      out = `${wrappers[i]} {\n${out}\n}`;
    }
    return out;
  }

  function serializeRules(rules, baseUrl) {
    if (!rules) return '';
    const parts = [];
    for (let i = 0; i < rules.length; i++) {
      const text = rules[i].cssText;
      if (text) {
        parts.push(baseUrl ? resolveCssUrls(text, baseUrl) : text);
      }
    }
    return parts.join('\n');
  }

  function collectSelectorsAndSignalsFromRules(rules, state) {
    if (!rules) return;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (rule.href && rule.styleSheet) {
        if (rule.media && isPrefersDarkMedia(rule.media.mediaText)) {
          state.hasPrefersDarkMedia = true;
        }
        try {
          if (rule.styleSheet.cssRules) {
            collectSelectorsAndSignalsFromRules(rule.styleSheet.cssRules, state);
          }
        } catch {
          // Cross-origin @import skipped
        }
        continue;
      }
      if (rule.media && typeof rule.media.mediaText === 'string') {
        if (isPrefersDarkMedia(rule.media.mediaText)) {
          state.hasPrefersDarkMedia = true;
        }
        if (isPrefersLightMedia(rule.media.mediaText)) {
          state.hasPrefersLightMedia = true;
        }
      }
      if (rule.selectorText) {
        const sel = rule.selectorText;
        const text = rule.cssText || '';
        if (/light-dark\s*\(/i.test(text)) {
          state.hasLightDarkFn = true;
        }
        if (/color-scheme\s*:/i.test(text) && /dark/i.test(text)) {
          state.hasColorSchemeDark = true;
        }
        // Only register hook matches on rules that affect styling/variables
        if (
          text.includes('--') ||
          /(?:^|[{;\s])(?:color|background|background-color|fill|border)/i.test(text)
        ) {
          for (const hook of NATIVE_DARK_HOOKS) {
            if (!state.matchedHooks.has(hook.id)) {
              for (const pat of hook.selectorPatterns) {
                if (pat.test(sel)) {
                  state.matchedHooks.set(hook.id, hook);
                  break;
                }
              }
            }
          }
        }
      }
      if (rule.cssRules && rule.cssRules.length > 0) {
        collectSelectorsAndSignalsFromRules(rule.cssRules, state);
      }
    }
  }

  function findMatchingNativeHooksFromSelectors(selectors) {
    const matched = [];
    const seen = new Set();
    for (const sel of selectors) {
      for (const hook of NATIVE_DARK_HOOKS) {
        if (seen.has(hook.id)) continue;
        if (hook.selectorPatterns.some((pat) => pat.test(sel))) {
          seen.add(hook.id);
          matched.push(hook);
        }
      }
    }
    return matched;
  }

  function compositeRgba(fg, bg) {
    const a = fg.a == null ? 1 : fg.a;
    if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
    if (a <= 0.001) return bg;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1
    };
  }

  function getEffectiveBackground(el, win) {
    const chain = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const style = win.getComputedStyle(cur);
      const bg = parseColor(style.backgroundColor);
      if (bg && bg.a > 0.01) {
        chain.push(bg);
        if (bg.a >= 0.98) break;
      }
      cur = cur.parentElement;
    }
    // Browser default canvas is white unless styled otherwise
    let result = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = chain.length - 1; i >= 0; i--) {
      result = compositeRgba(chain[i], result);
    }
    return result;
  }

  function evaluateDarknessMetrics(samples) {
    if (!samples || samples.length === 0) {
      return { isDark: false, bgLuminance: 1, fgLuminance: 0, darkRatio: 0 };
    }
    let bgSum = 0;
    let fgSum = 0;
    let fgCount = 0;
    let darkCount = 0;

    for (const s of samples) {
      const bgL = relativeLuminance(s.bg.r, s.bg.g, s.bg.b);
      bgSum += bgL;
      if (bgL < 0.25) darkCount++;
      if (s.fg) {
        fgSum += relativeLuminance(s.fg.r, s.fg.g, s.fg.b);
        fgCount++;
      }
    }

    const avgBg = bgSum / samples.length;
    const avgFg = fgCount > 0 ? fgSum / fgCount : 1 - avgBg;
    const darkRatio = darkCount / samples.length;

    const isDark = avgBg < 0.24 && darkRatio >= 0.6 && (fgCount === 0 || avgFg > avgBg + 0.08);
    return {
      isDark,
      bgLuminance: avgBg,
      fgLuminance: avgFg,
      darkRatio
    };
  }

  function measurePageLuminance(doc, win) {
    const view = win || window;
    const d = doc || document;
    const samples = [];

    const candidates = [];
    if (d.documentElement) candidates.push(d.documentElement);
    if (d.body) candidates.push(d.body);

    const semantic = d.querySelectorAll('main, article, [role="main"], #content, #main, .main');
    for (let i = 0; i < Math.min(semantic.length, 4); i++) {
      candidates.push(semantic[i]);
    }

    // Viewport grid sampling (3 x 3) avoiding media elements
    const w = Math.max(view.innerWidth || 0, 300);
    const h = Math.max(view.innerHeight || 0, 300);
    const xs = [0.2, 0.5, 0.8];
    const ys = [0.22, 0.5, 0.78];

    if (typeof d.elementsFromPoint === 'function') {
      for (const xr of xs) {
        for (const yr of ys) {
          const stack = d.elementsFromPoint(Math.floor(w * xr), Math.floor(h * yr));
          for (const el of stack) {
            const tag = el.tagName;
            if (
              tag === 'IMG' ||
              tag === 'VIDEO' ||
              tag === 'CANVAS' ||
              tag === 'SVG' ||
              tag === 'IFRAME'
            ) {
              continue;
            }
            candidates.push(el);
            break;
          }
        }
      }
    }

    const seen = new Set();
    for (const el of candidates) {
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const bg = getEffectiveBackground(el, view);
      const cs = view.getComputedStyle(el);
      const fg = parseColor(cs.color);
      samples.push({ bg, fg });
    }

    return evaluateDarknessMetrics(samples);
  }

  function pageHasMetaColorSchemeDark(doc) {
    const metas = (doc || document).querySelectorAll('meta[name="color-scheme"], meta[name="supported-color-schemes"]');
    for (const meta of metas) {
      const content = (meta.getAttribute('content') || '').toLowerCase();
      if (content.includes('dark')) return true;
    }
    return false;
  }

  async function collectAccessibleStylesheets(doc, fetchCssBatchFn) {
    const d = doc || document;
    const records = [];
    const crossOriginQueue = [];

    const allSheets = Array.from(d.styleSheets || []);
    if (Array.isArray(d.adoptedStyleSheets)) {
      for (const s of d.adoptedStyleSheets) {
        allSheets.push(s);
      }
    }

    for (const sheet of allSheets) {
      if (!sheet || sheet.disabled) continue;
      const ownerId = sheet.ownerNode && sheet.ownerNode.id;
      if (ownerId && ownerId.startsWith('__csd_')) continue;

      try {
        const rules = sheet.cssRules;
        records.push({
          href: sheet.href || d.location?.href || '',
          rules,
          isCrossOrigin: false,
          ownerNode: sheet.ownerNode || null
        });
      } catch {
        if (sheet.href && /^https?:\/\//i.test(sheet.href)) {
          crossOriginQueue.push({
            href: sheet.href,
            ownerNode: sheet.ownerNode || null
          });
        }
      }
    }

    if (crossOriginQueue.length > 0 && typeof fetchCssBatchFn === 'function') {
      try {
        const urls = crossOriginQueue.map((item) => item.href);
        const fetchedMap = await fetchCssBatchFn(urls);
        if (fetchedMap && typeof fetchedMap === 'object') {
          for (const item of crossOriginQueue) {
            const rawCss = fetchedMap[item.href];
            if (!rawCss) continue;
            const { cleaned } = stripAtImports(rawCss);
            try {
              const parsedSheet = new CSSStyleSheet();
              parsedSheet.replaceSync(cleaned);
              records.push({
                href: item.href,
                rules: parsedSheet.cssRules,
                isCrossOrigin: true,
                ownerNode: item.ownerNode
              });
            } catch {
              // Ignore unparseable external CSS gracefully
            }
          }
        }
      } catch {
        // Ignore network/SW errors gracefully
      }
    }

    return records;
  }

  function analyzeStylesheets(sheetRecords) {
    const state = {
      hasPrefersDarkMedia: false,
      hasPrefersLightMedia: false,
      hasLightDarkFn: false,
      hasColorSchemeDark: false,
      matchedHooks: new Map(),
      darkMediaChunks: []
    };

    for (const rec of sheetRecords) {
      if (!rec || !rec.rules) continue;
      collectSelectorsAndSignalsFromRules(rec.rules, state);
      const chunks = extractDarkMediaCssFromRules(rec.rules, rec.isCrossOrigin ? rec.href : '', []);
      state.darkMediaChunks.push(...chunks);
    }

    return {
      hasPrefersDarkMedia: state.hasPrefersDarkMedia,
      hasPrefersLightMedia: state.hasPrefersLightMedia,
      hasLightDarkFn: state.hasLightDarkFn,
      hasColorSchemeDark: state.hasColorSchemeDark,
      matchedHooks: Array.from(state.matchedHooks.values()),
      darkMediaCss: state.darkMediaChunks.join('\n')
    };
  }

  function applyHook(hook, doc) {
    const d = doc || document;
    const target = hook.target === 'body' ? d.body : d.documentElement;
    if (!target) return null;

    if (hook.type === 'attr') {
      const hadAttr = target.hasAttribute(hook.name);
      const prevVal = hadAttr ? target.getAttribute(hook.name) : null;
      target.setAttribute(hook.name, hook.value);
      return () => {
        if (hadAttr) {
          target.setAttribute(hook.name, prevVal);
        } else {
          target.removeAttribute(hook.name);
        }
      };
    }

    if (hook.type === 'class') {
      const wasPresent = target.classList.contains(hook.value);
      const removed = [];
      if (Array.isArray(hook.removeClasses)) {
        for (const cls of hook.removeClasses) {
          if (target.classList.contains(cls)) {
            target.classList.remove(cls);
            removed.push(cls);
          }
        }
      }
      target.classList.add(hook.value);
      return () => {
        if (!wasPresent) target.classList.remove(hook.value);
        for (const cls of removed) target.classList.add(cls);
      };
    }

    return null;
  }

  return {
    isPrefersDarkMedia,
    isPrefersLightMedia,
    rewriteDarkMediaCondition,
    resolveCssUrls,
    stripAtImports,
    extractDarkMediaCssFromRules,
    findMatchingNativeHooksFromSelectors,
    compositeRgba,
    getEffectiveBackground,
    evaluateDarknessMetrics,
    measurePageLuminance,
    pageHasMetaColorSchemeDark,
    collectAccessibleStylesheets,
    analyzeStylesheets,
    applyHook
  };
});
