(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.__CSD__ = Object.assign(root.__CSD__ || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
  const MODES = {
    AUTO: 'auto',
    NATIVE_ONLY: 'native-only',
    FORCE_OPTIMIZE: 'force-optimize',
    OFF: 'off'
  };

  const ENGINES = {
    ADAPTIVE: 'adaptive',
    FILTER: 'filter'
  };

  const SITE_STATUS = {
    PENDING: 'pending',
    DISABLED: 'disabled',
    NATIVE_ALREADY_DARK: 'native_already_dark',
    NATIVE_ACTIVATED: 'native_activated',
    AUTO_OPTIMIZED: 'auto_optimized',
    NATIVE_MISSING: 'native_missing'
  };

  const THEME_PRESETS = {
    obsidian: {
      id: 'obsidian',
      name: 'Obsidian',
      labelZh: '黑曜石',
      baseBg: '#14161a',
      surfaceBg: '#1c1f26',
      elevatedBg: '#242830',
      textPrimary: '#e6e9ef',
      textMuted: '#9aa4b2',
      linkColor: '#6cb4ff',
      borderColor: '#2d333d',
      tintHue: 220,
      tintSat: 0.14,
      baseLightness: 0.088
    },
    midnight: {
      id: 'midnight',
      name: 'Midnight',
      labelZh: '午夜蓝',
      baseBg: '#0e141d',
      surfaceBg: '#151e2b',
      elevatedBg: '#1d2838',
      textPrimary: '#e2e8f0',
      textMuted: '#94a3b8',
      linkColor: '#60a5fa',
      borderColor: '#273549',
      tintHue: 216,
      tintSat: 0.34,
      baseLightness: 0.084
    },
    charcoal: {
      id: 'charcoal',
      name: 'Warm Charcoal',
      labelZh: '暖炭护眼',
      baseBg: '#1a1816',
      surfaceBg: '#23201d',
      elevatedBg: '#2c2824',
      textPrimary: '#ebe5dc',
      textMuted: '#a89f93',
      linkColor: '#7eb6ff',
      borderColor: '#3a342e',
      tintHue: 32,
      tintSat: 0.14,
      baseLightness: 0.098
    },
    oled: {
      id: 'oled',
      name: 'OLED Pure',
      labelZh: '纯粹黑',
      baseBg: '#000000',
      surfaceBg: '#0e1013',
      elevatedBg: '#17191e',
      textPrimary: '#eceef2',
      textMuted: '#9ca3af',
      linkColor: '#6cb4ff',
      borderColor: '#252830',
      tintHue: 220,
      tintSat: 0.08,
      baseLightness: 0.03
    }
  };

  const DEFAULT_SETTINGS = {
    globalEnabled: true,
    defaultMode: MODES.AUTO,
    engine: ENGINES.ADAPTIVE,
    preset: 'obsidian',
    brightness: 100,
    contrast: 100,
    warmth: 0,
    dimImages: 92,
    siteOverrides: {},
    siteStatusCache: {}
  };

  const STYLE_IDS = {
    PREFLIGHT: '__csd_preflight__',
    NATIVE_MEDIA: '__csd_native_media_dark__',
    OPTIMIZED: '__csd_optimized_dark__',
    FILTER: '__csd_filter_dark__',
    CONTRAST_GUARD: '__csd_contrast_guard__'
  };

  const EVENTS = {
    MEDIA_CONFIG: '__csd_media_config__'
  };

  const MSG = {
    GET_SETTINGS: 'CSD_GET_SETTINGS',
    UPDATE_SETTINGS: 'CSD_UPDATE_SETTINGS',
    SET_SITE_OVERRIDE: 'CSD_SET_SITE_OVERRIDE',
    RESET_SITE_OVERRIDE: 'CSD_RESET_SITE_OVERRIDE',
    GET_TAB_STATUS: 'CSD_GET_TAB_STATUS',
    STATUS_REPORT: 'CSD_STATUS_REPORT',
    APPLY_SETTINGS_NOW: 'CSD_APPLY_SETTINGS_NOW',
    FETCH_CSS_BATCH: 'CSD_FETCH_CSS_BATCH',
    TOGGLE_SITE_QUICK: 'CSD_TOGGLE_SITE_QUICK'
  };

  // Native dark-mode selectors defined by common CSS frameworks & real websites.
  // We ONLY activate one of these when the page's own CSS rules explicitly define it.
  const NATIVE_DARK_HOOKS = [
    {
      id: 'attr-data-theme-dark',
      target: 'html',
      type: 'attr',
      name: 'data-theme',
      value: 'dark',
      selectorPatterns: [/\[data-theme\s*=\s*["']?dark["']?\]/i]
    },
    {
      id: 'attr-data-bs-theme-dark',
      target: 'html',
      type: 'attr',
      name: 'data-bs-theme',
      value: 'dark',
      selectorPatterns: [/\[data-bs-theme\s*=\s*["']?dark["']?\]/i]
    },
    {
      id: 'attr-data-color-mode-dark',
      target: 'html',
      type: 'attr',
      name: 'data-color-mode',
      value: 'dark',
      selectorPatterns: [/\[data-color-mode\s*=\s*["']?dark["']?\]/i]
    },
    {
      id: 'attr-data-color-scheme-dark',
      target: 'html',
      type: 'attr',
      name: 'data-color-scheme',
      value: 'dark',
      selectorPatterns: [/\[data-color-scheme\s*=\s*["']?dark["']?\]/i]
    },
    {
      id: 'attr-data-mode-dark',
      target: 'html',
      type: 'attr',
      name: 'data-mode',
      value: 'dark',
      selectorPatterns: [/\[data-mode\s*=\s*["']?dark["']?\]/i]
    },
    {
      id: 'attr-data-md-color-scheme-slate',
      target: 'body',
      type: 'attr',
      name: 'data-md-color-scheme',
      value: 'slate',
      selectorPatterns: [/\[data-md-color-scheme\s*=\s*["']?slate["']?\]/i]
    },
    {
      id: 'attr-html-dark',
      target: 'html',
      type: 'attr',
      name: 'dark',
      value: '',
      selectorPatterns: [/html\[dark\]/i, /:root\[dark\]/i]
    },
    {
      id: 'class-html-dark',
      target: 'html',
      type: 'class',
      value: 'dark',
      selectorPatterns: [/(?:^|[\s,])(?:html|:root)\.dark(?![\w-])/i, /\.dark(?:\s|$|>|\.|\[)/]
    },
    {
      id: 'class-html-dark-mode',
      target: 'html',
      type: 'class',
      value: 'dark-mode',
      selectorPatterns: [/(?:html|:root)\.dark-mode(?![\w-])/i]
    },
    {
      id: 'class-html-theme-dark',
      target: 'html',
      type: 'class',
      value: 'theme-dark',
      selectorPatterns: [/(?:html|:root)\.theme-dark(?![\w-])/i]
    },
    {
      id: 'class-body-dark-theme',
      target: 'body',
      type: 'class',
      value: 'dark-theme',
      selectorPatterns: [/body\.dark-theme(?![\w-])/i]
    },
    {
      id: 'class-body-dark-mode',
      target: 'body',
      type: 'class',
      value: 'dark-mode',
      selectorPatterns: [/body\.dark-mode(?![\w-])/i]
    },
    {
      id: 'class-wiki-night',
      target: 'html',
      type: 'class',
      value: 'skin-theme-clientpref-night',
      removeClasses: ['skin-theme-clientpref-day', 'skin-theme-clientpref-os'],
      selectorPatterns: [/\.skin-theme-clientpref-night(?![\w-])/i]
    }
  ];

  function resolveEffectiveSettings(settings, hostname) {
    const merged = Object.assign({}, DEFAULT_SETTINGS, settings || {});
    const override =
      hostname && merged.siteOverrides && merged.siteOverrides[hostname]
        ? merged.siteOverrides[hostname]
        : null;

    const effectiveMode = !merged.globalEnabled
      ? MODES.OFF
      : override && override.mode
        ? override.mode
        : merged.defaultMode;

    return {
      globalEnabled: Boolean(merged.globalEnabled),
      mode: effectiveMode,
      hasSiteOverride: Boolean(override),
      siteOverride: override || null,
      engine: (override && override.engine) || merged.engine || ENGINES.ADAPTIVE,
      preset: (override && override.preset) || merged.preset || 'obsidian',
      brightness:
        override && typeof override.brightness === 'number'
          ? override.brightness
          : merged.brightness,
      contrast:
        override && typeof override.contrast === 'number'
          ? override.contrast
          : merged.contrast,
      warmth:
        override && typeof override.warmth === 'number'
          ? override.warmth
          : merged.warmth,
      dimImages:
        override && typeof override.dimImages === 'number'
          ? override.dimImages
          : merged.dimImages
    };
  }

  return {
    MODES,
    ENGINES,
    SITE_STATUS,
    THEME_PRESETS,
    DEFAULT_SETTINGS,
    STYLE_IDS,
    EVENTS,
    MSG,
    NATIVE_DARK_HOOKS,
    resolveEffectiveSettings
  };
});
