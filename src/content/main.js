(function () {
  const CSD = globalThis.__CSD__;
  if (!CSD || globalThis.__csdMainInitialized) return;
  globalThis.__csdMainInitialized = true;

  const {
    MODES,
    ENGINES,
    SITE_STATUS,
    STYLE_IDS,
    EVENTS,
    MSG,
    DEFAULT_SETTINGS,
    resolveEffectiveSettings,
    collectAccessibleStylesheets,
    analyzeStylesheets,
    measurePageLuminance,
    pageHasMetaColorSchemeDark,
    applyHook,
    buildOptimizedStylesheet,
    buildFilterModeCss,
    InlineStyleManager
  } = CSD;

  const isTopFrame = window === window.top;
  const inlineManager = new InlineStyleManager();

  let currentSettings = Object.assign({}, DEFAULT_SETTINGS);
  let tabHostname = location.hostname || '';
  let currentStatus = SITE_STATUS.PENDING;
  let activeHookUndo = null;
  let activeHookId = null;
  let originalMetaColorScheme = null;
  let hasSavedMeta = false;
  let observer = null;
  let isMutatingInternally = false;
  let reevalTimer = null;
  let contrastTimer = null;
  let lastStylesheetSignature = '';
  let isEvaluating = false;
  let pendingReeval = false;

  function isTinyFrame() {
    return !isTopFrame && (window.innerWidth < 8 || window.innerHeight < 8);
  }

  function getStyleEl(id) {
    return document.getElementById(id);
  }

  function upsertStyleEl(id, cssText) {
    const parent = document.head || document.documentElement;
    if (!parent) return null;
    let el = getStyleEl(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      el.setAttribute('data-csd-managed', 'true');
      parent.appendChild(el);
    } else if (el.parentNode !== parent) {
      parent.appendChild(el);
    }
    if (el.textContent !== cssText) {
      el.textContent = cssText;
    }
    return el;
  }

  function removeStyleEl(id) {
    const el = getStyleEl(id);
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }

  function setMetaColorSchemeDark(enable) {
    if (!document.head) return;
    let meta = document.querySelector('meta[name="color-scheme"]');
    if (enable) {
      if (!hasSavedMeta) {
        hasSavedMeta = true;
        originalMetaColorScheme = meta ? meta.getAttribute('content') : null;
      }
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'color-scheme';
        meta.setAttribute('data-csd-created', 'true');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', 'dark');
    } else if (hasSavedMeta) {
      if (meta && meta.getAttribute('data-csd-created') === 'true') {
        meta.remove();
      } else if (meta && originalMetaColorScheme !== null) {
        meta.setAttribute('content', originalMetaColorScheme);
      }
      hasSavedMeta = false;
      originalMetaColorScheme = null;
    }
  }

  function syncEarlyInjectForceDark(forceDark) {
    try {
      window.dispatchEvent(
        new CustomEvent(EVENTS.MEDIA_CONFIG, {
          detail: { forceDark: Boolean(forceDark) }
        })
      );
    } catch {
      // Ignore event dispatch failure
    }
  }

  function revertActiveHook() {
    if (typeof activeHookUndo === 'function') {
      try {
        activeHookUndo();
      } catch {
        // Ignore
      }
    }
    activeHookUndo = null;
    activeHookId = null;
  }

  function teardownAllDarkStyles() {
    isMutatingInternally = true;
    try {
      removeStyleEl(STYLE_IDS.PREFLIGHT);
      removeStyleEl(STYLE_IDS.NATIVE_MEDIA);
      removeStyleEl(STYLE_IDS.OPTIMIZED);
      removeStyleEl(STYLE_IDS.FILTER);
      revertActiveHook();
      setMetaColorSchemeDark(false);
      inlineManager.restoreAll(document);
    } finally {
      isMutatingInternally = false;
    }
  }

  function injectPreflight(effective) {
    if (effective.mode === MODES.OFF || effective.mode === MODES.NATIVE_ONLY) return;
    if (getStyleEl(STYLE_IDS.OPTIMIZED) || getStyleEl(STYLE_IDS.FILTER)) return;

    const cachedStatus =
      currentSettings.siteStatusCache && currentSettings.siteStatusCache[tabHostname];
    if (cachedStatus === SITE_STATUS.NATIVE_ALREADY_DARK) return;

    const preset = (CSD.THEME_PRESETS && CSD.THEME_PRESETS[effective.preset]) || {
      baseBg: '#14161a',
      textPrimary: '#e6e9ef'
    };
    upsertStyleEl(
      STYLE_IDS.PREFLIGHT,
      `:root, html { background-color: ${preset.baseBg} !important; color: ${preset.textPrimary} !important; color-scheme: dark !important; }`
    );
  }

  async function fetchCssBatch(urls) {
    if (!urls || urls.length === 0) return {};
    try {
      const resp = await chrome.runtime.sendMessage({
        type: MSG.FETCH_CSS_BATCH,
        urls
      });
      return (resp && resp.cssMap) || {};
    } catch {
      return {};
    }
  }

  function reportStatus(status, details) {
    currentStatus = status;
    if (!isTopFrame) return;
    try {
      chrome.runtime.sendMessage({
        type: MSG.STATUS_REPORT,
        hostname: tabHostname,
        status,
        details: details || {}
      });
    } catch {
      // Ignore if popup/SW closed
    }
  }

  function buildStylesheetSignature(sheetRecords) {
    return sheetRecords
      .map((r) => `${r.href || 'inline'}:${r.rules ? r.rules.length : 0}`)
      .join('|');
  }

  function applyOpenShadowRoots(cssText) {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    let count = 0;
    while (node && count < 120) {
      if (node.shadowRoot && node.shadowRoot.mode === 'open') {
        let styleEl = node.shadowRoot.getElementById
          ? node.shadowRoot.getElementById(STYLE_IDS.OPTIMIZED)
          : node.shadowRoot.querySelector(`#${STYLE_IDS.OPTIMIZED}`);
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.id = STYLE_IDS.OPTIMIZED;
          node.shadowRoot.appendChild(styleEl);
        }
        if (styleEl.textContent !== cssText) {
          styleEl.textContent = cssText;
        }
      }
      node = walker.nextNode();
      count++;
    }
  }

  function applySyntheticOptimizer(sheetRecords, effective) {
    isMutatingInternally = true;
    try {
      removeStyleEl(STYLE_IDS.PREFLIGHT);
      if (effective.engine === ENGINES.FILTER) {
        removeStyleEl(STYLE_IDS.OPTIMIZED);
        inlineManager.restoreAll(document);
        upsertStyleEl(STYLE_IDS.FILTER, buildFilterModeCss(effective));
      } else {
        removeStyleEl(STYLE_IDS.FILTER);
        inlineManager.restoreAll(document);
        const cssText = buildOptimizedStylesheet(sheetRecords, effective);
        upsertStyleEl(STYLE_IDS.OPTIMIZED, cssText);
        if (document.documentElement) {
          inlineManager.transformSubtree(document.documentElement, effective);
        }
        applyOpenShadowRoots(cssText);
        inlineManager.applyContrastGuard(document, window, effective);
      }
      setMetaColorSchemeDark(true);
    } finally {
      isMutatingInternally = false;
    }
  }

  async function evaluateAndApply() {
    if (isTinyFrame()) return;
    if (isEvaluating) {
      pendingReeval = true;
      return;
    }
    isEvaluating = true;

    try {
      const effective = resolveEffectiveSettings(currentSettings, tabHostname);
      const shouldSpoofMedia =
        effective.mode === MODES.AUTO || effective.mode === MODES.NATIVE_ONLY;
      syncEarlyInjectForceDark(shouldSpoofMedia);

      if (effective.mode === MODES.OFF) {
        teardownAllDarkStyles();
        stopObserver();
        reportStatus(SITE_STATUS.DISABLED);
        return;
      }

      if (document.readyState === 'loading') {
        injectPreflight(effective);
        return;
      }

      const sheetRecords = await collectAccessibleStylesheets(document, fetchCssBatch);
      lastStylesheetSignature = buildStylesheetSignature(sheetRecords);
      const analysis = analyzeStylesheets(sheetRecords);
      const realOsDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

      // Mode: AUTO or NATIVE_ONLY -> try native dark mode detection/activation first
      if (effective.mode !== MODES.FORCE_OPTIMIZE) {
        // Synchronously reset all managed overrides in this single JS turn so
        // luminance measurement inspects the page's true baseline without flicker.
        teardownAllDarkStyles();

        const baseMetrics = measurePageLuminance(document, window);
        const siteDeclaresColorSchemeDark =
          analysis.hasPrefersDarkMedia ||
          analysis.hasLightDarkFn ||
          analysis.hasColorSchemeDark ||
          pageHasMetaColorSchemeDark(document);

        if (baseMetrics.isDark) {
          if (realOsDark && siteDeclaresColorSchemeDark) {
            reportStatus(SITE_STATUS.NATIVE_ALREADY_DARK, { reason: 'os_prefers_dark' });
          } else {
            reportStatus(SITE_STATUS.NATIVE_ALREADY_DARK, { reason: 'inherently_dark' });
          }
          startObserver();
          return;
        }

        // Try activating native prefers-color-scheme: dark / color-scheme: dark
        const nativeParts = [];
        if (siteDeclaresColorSchemeDark) {
          nativeParts.push(':root, html { color-scheme: dark !important; }');
          setMetaColorSchemeDark(true);
        }
        if (!realOsDark && analysis.darkMediaCss) {
          nativeParts.push(analysis.darkMediaCss);
        }

        if (nativeParts.length > 0) {
          upsertStyleEl(STYLE_IDS.NATIVE_MEDIA, nativeParts.join('\n'));
          const afterMedia = measurePageLuminance(document, window);
          if (afterMedia.isDark) {
            reportStatus(SITE_STATUS.NATIVE_ACTIVATED, { reason: 'prefers_color_scheme' });
            startObserver();
            return;
          }
          // Clean up if native media alone did not darken the page
          removeStyleEl(STYLE_IDS.NATIVE_MEDIA);
          setMetaColorSchemeDark(false);
        }

        // Try explicit native dark hooks detected in the site's own CSS
        for (const hook of analysis.matchedHooks) {
          const undo = applyHook(hook, document);
          if (!undo) continue;
          const afterHook = measurePageLuminance(document, window);
          if (afterHook.isDark) {
            activeHookUndo = undo;
            activeHookId = hook.id;
            setMetaColorSchemeDark(true);
            upsertStyleEl(STYLE_IDS.NATIVE_MEDIA, ':root, html { color-scheme: dark !important; }');
            reportStatus(SITE_STATUS.NATIVE_ACTIVATED, { hook: hook.id });
            startObserver();
            return;
          }
          undo();
        }

        // Site has no working native dark mode
        if (effective.mode === MODES.NATIVE_ONLY) {
          reportStatus(SITE_STATUS.NATIVE_MISSING);
          stopObserver();
          return;
        }
      } else {
        // FORCE_OPTIMIZE: undo any native hook/media overrides so user's custom preset takes full control
        removeStyleEl(STYLE_IDS.NATIVE_MEDIA);
        revertActiveHook();
      }

      // Auto-optimize dark mode for sites without native dark mode (or Force Optimize)
      applySyntheticOptimizer(sheetRecords, effective);
      reportStatus(SITE_STATUS.AUTO_OPTIMIZED, { engine: effective.engine });
      startObserver();
    } finally {
      isEvaluating = false;
      if (pendingReeval) {
        pendingReeval = false;
        scheduleReevaluate(60);
      }
    }
  }

  function scheduleReevaluate(delayMs) {
    clearTimeout(reevalTimer);
    reevalTimer = setTimeout(() => {
      evaluateAndApply();
    }, delayMs || 80);
  }

  function scheduleContrastGuard(effective) {
    clearTimeout(contrastTimer);
    contrastTimer = setTimeout(() => {
      if (currentStatus !== SITE_STATUS.AUTO_OPTIMIZED) return;
      if (effective.engine !== ENGINES.ADAPTIVE) return;
      isMutatingInternally = true;
      try {
        inlineManager.applyContrastGuard(document, window, effective);
      } finally {
        isMutatingInternally = false;
      }
    }, 150);
  }

  function handleMutations(mutations) {
    if (isMutatingInternally) return;

    const effective = resolveEffectiveSettings(currentSettings, tabHostname);
    if (effective.mode === MODES.OFF) return;

    let stylesheetChanged = false;
    const styledNodes = [];

    for (const m of mutations) {
      if (m.type === 'childList') {
        for (const node of m.addedNodes) {
          if (!node || node.nodeType !== 1) continue;
          if (node.id && node.id.startsWith('__csd_')) continue;
          if (node.tagName === 'STYLE' || (node.tagName === 'LINK' && /stylesheet/i.test(node.rel || ''))) {
            stylesheetChanged = true;
          } else {
            if (node.querySelector && node.querySelector('style:not([data-csd-managed]), link[rel~="stylesheet"]')) {
              stylesheetChanged = true;
            }
            if (currentStatus === SITE_STATUS.AUTO_OPTIMIZED && effective.engine === ENGINES.ADAPTIVE) {
              styledNodes.push(node);
            }
          }
        }
      } else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
        const target = m.target;
        if (target.id && target.id.startsWith('__csd_')) continue;
        if (m.attributeName === 'style' && currentStatus === SITE_STATUS.AUTO_OPTIMIZED && effective.engine === ENGINES.ADAPTIVE) {
          styledNodes.push(target);
        }
      }
    }

    if (stylesheetChanged) {
      scheduleReevaluate(90);
      return;
    }

    if (styledNodes.length > 0) {
      isMutatingInternally = true;
      try {
        for (const node of styledNodes) {
          inlineManager.transformSubtree(node, effective);
        }
      } finally {
        isMutatingInternally = false;
      }
      scheduleContrastGuard(effective);
    }
  }

  function startObserver() {
    if (observer || !document.documentElement) return;
    observer = new MutationObserver(handleMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style']
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  async function init() {
    try {
      const resp = await chrome.runtime.sendMessage({ type: MSG.GET_SETTINGS });
      if (resp && resp.settings) {
        currentSettings = resp.settings;
      }
      if (resp && resp.hostname) {
        tabHostname = resp.hostname;
      }
    } catch {
      // Fallback to storage directly if SW asleep/unavailable
      try {
        const stored = await chrome.storage.local.get('settings');
        if (stored && stored.settings) {
          currentSettings = Object.assign({}, DEFAULT_SETTINGS, stored.settings);
        }
      } catch {
        // Ignore
      }
    }

    const effective = resolveEffectiveSettings(currentSettings, tabHostname);
    syncEarlyInjectForceDark(
      effective.mode === MODES.AUTO || effective.mode === MODES.NATIVE_ONLY
    );

    if (document.readyState === 'loading') {
      injectPreflight(effective);
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          evaluateAndApply();
        },
        { once: true }
      );
    } else {
      evaluateAndApply();
    }

    window.addEventListener(
      'load',
      () => {
        // Re-check in case late stylesheets or hydration changed page appearance
        scheduleReevaluate(50);
      },
      { once: true }
    );
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === MSG.APPLY_SETTINGS_NOW) {
      if (message.settings) {
        currentSettings = message.settings;
      }
      if (message.hostname) {
        tabHostname = message.hostname;
      }
      evaluateAndApply().then(() => {
        sendResponse({ ok: true, status: currentStatus });
      });
      return true;
    }

    if (message.type === MSG.GET_TAB_STATUS) {
      sendResponse({
        hostname: tabHostname,
        status: currentStatus
      });
      return false;
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes.settings) return;
    currentSettings = Object.assign({}, DEFAULT_SETTINGS, changes.settings.newValue || {});
    scheduleReevaluate(20);
  });

  init();
})();
