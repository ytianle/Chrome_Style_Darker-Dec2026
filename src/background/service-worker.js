importScripts('../shared/constants.js');

const {
  MODES,
  SITE_STATUS,
  DEFAULT_SETTINGS,
  MSG,
  resolveEffectiveSettings
} = globalThis.__CSD__;

const EARLY_SCRIPT_ID = 'csd-early-inject';
const MAX_CSS_CACHE_ENTRIES = 120;
const CSS_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CSS_BYTES = 2 * 1024 * 1024;
const MAX_STATUS_CACHE_SITES = 250;

const cssCache = new Map();
const tabStatusMap = new Map();
let storageMutex = Promise.resolve();

function withStorageLock(task) {
  const next = storageMutex.then(task, task);
  storageMutex = next.catch(() => {});
  return next;
}

function sanitizeSettings(raw) {
  const base = Object.assign({}, DEFAULT_SETTINGS, raw || {});
  base.siteOverrides = Object.assign({}, (raw && raw.siteOverrides) || {});
  base.siteStatusCache = Object.assign({}, (raw && raw.siteStatusCache) || {});
  return base;
}

async function loadSettings() {
  const data = await chrome.storage.local.get('settings');
  return sanitizeSettings(data && data.settings);
}

async function saveSettings(nextSettings) {
  const clean = sanitizeSettings(nextSettings);
  // Trim siteStatusCache if it grows too large
  const keys = Object.keys(clean.siteStatusCache);
  if (keys.length > MAX_STATUS_CACHE_SITES) {
    for (let i = 0; i < keys.length - MAX_STATUS_CACHE_SITES; i++) {
      delete clean.siteStatusCache[keys[i]];
    }
  }
  await chrome.storage.local.set({ settings: clean });
  await syncEarlyInjectRegistration(clean);
  return clean;
}

function isValidMatchHostname(hostname) {
  return (
    typeof hostname === 'string' &&
    hostname.length > 0 &&
    !hostname.includes('*') &&
    !hostname.includes('/') &&
    !hostname.includes(' ')
  );
}

async function syncEarlyInjectRegistration(settings) {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;

  const overrides = settings.siteOverrides || {};
  const baseWantsSpoof =
    settings.globalEnabled &&
    (settings.defaultMode === MODES.AUTO || settings.defaultMode === MODES.NATIVE_ONLY);

  let matches = [];
  let excludeMatches = [];

  if (!settings.globalEnabled) {
    matches = [];
  } else if (baseWantsSpoof) {
    matches = ['<all_urls>'];
    for (const [host, ov] of Object.entries(overrides)) {
      if (!isValidMatchHostname(host)) continue;
      if (ov && (ov.mode === MODES.OFF || ov.mode === MODES.FORCE_OPTIMIZE)) {
        excludeMatches.push(`*://${host}/*`);
      }
    }
  } else {
    for (const [host, ov] of Object.entries(overrides)) {
      if (!isValidMatchHostname(host)) continue;
      if (ov && (ov.mode === MODES.AUTO || ov.mode === MODES.NATIVE_ONLY)) {
        matches.push(`*://${host}/*`);
      }
    }
  }

  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({
      ids: [EARLY_SCRIPT_ID]
    });

    if (matches.length === 0) {
      if (existing.length > 0) {
        await chrome.scripting.unregisterContentScripts({ ids: [EARLY_SCRIPT_ID] });
      }
      return;
    }

    const scriptDef = {
      id: EARLY_SCRIPT_ID,
      matches,
      excludeMatches,
      js: ['src/content/early-inject.js'],
      runAt: 'document_start',
      world: 'MAIN',
      allFrames: true,
      persistAcrossSessions: true
    };

    if (existing.length > 0) {
      await chrome.scripting.updateContentScripts([scriptDef]);
    } else {
      await chrome.scripting.registerContentScripts([scriptDef]);
    }
  } catch (err) {
    console.warn('[Style Darker] Failed syncing early inject script:', err);
  }
}

function updateBadgeForTab(tabId, status) {
  if (typeof tabId !== 'number' || tabId < 0) return;

  let text = '';
  let color = '#4f46e5';

  if (status === SITE_STATUS.NATIVE_ACTIVATED || status === SITE_STATUS.NATIVE_ALREADY_DARK) {
    text = 'NAT';
    color = '#0d9488';
  } else if (status === SITE_STATUS.AUTO_OPTIMIZED) {
    text = 'OPT';
    color = '#4f46e5';
  }

  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  if (text) {
    chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
    chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' }).catch(() => {});
  }
}

async function fetchSingleCss(url) {
  const now = Date.now();
  const cached = cssCache.get(url);
  if (cached && now - cached.ts < CSS_CACHE_TTL_MS) {
    // Refresh LRU position
    cssCache.delete(url);
    cssCache.set(url, cached);
    return cached.cssText;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal
    });
    if (!res.ok) return '';
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype && !ctype.includes('css') && !ctype.includes('text/plain')) {
      return '';
    }
    const text = await res.text();
    if (!text || text.length > MAX_CSS_BYTES) return '';

    if (cssCache.size >= MAX_CSS_CACHE_ENTRIES) {
      const oldestKey = cssCache.keys().next().value;
      if (oldestKey) cssCache.delete(oldestKey);
    }
    cssCache.set(url, { cssText: text, ts: now });
    return text;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCssBatch(urls) {
  const unique = Array.from(new Set(urls || [])).filter((u) => /^https?:\/\//i.test(u));
  const cssMap = {};
  const results = await Promise.allSettled(
    unique.map(async (u) => ({ url: u, css: await fetchSingleCss(u) }))
  );
  for (const item of results) {
    if (item.status === 'fulfilled' && item.value.css) {
      cssMap[item.value.url] = item.value.css;
    }
  }
  return cssMap;
}

function getHostnameFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'file:') {
      return u.hostname || u.protocol;
    }
    return '';
  } catch {
    return '';
  }
}

async function ensureEarlyInjectOnTab(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: 'MAIN',
      files: ['src/content/early-inject.js']
    });
  } catch {
    // Protected or closed tab
  }
}

async function notifyTabApply(tabId, settings, hostname) {
  try {
    const eff = resolveEffectiveSettings(settings, hostname);
    if (eff.mode === MODES.AUTO || eff.mode === MODES.NATIVE_ONLY) {
      await ensureEarlyInjectOnTab(tabId);
    }
    await chrome.tabs.sendMessage(tabId, {
      type: MSG.APPLY_SETTINGS_NOW,
      settings,
      hostname
    });
  } catch {
    // Tab may not have content script (e.g. chrome://)
  }
}

function ensureContextMenu() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'csd-toggle-site',
      title: 'Style Darker: Toggle Dark Mode on This Site',
      contexts: ['page']
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  withStorageLock(async () => {
    const settings = await loadSettings();
    await saveSettings(settings);
    ensureContextMenu();
  });
});

chrome.runtime.onStartup.addListener(() => {
  withStorageLock(async () => {
    const settings = await loadSettings();
    await syncEarlyInjectRegistration(settings);
    ensureContextMenu();
  });
});

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== 'csd-toggle-site' || !tab || !tab.url) return;
    const hostname = getHostnameFromUrl(tab.url);
    if (!hostname) return;

    withStorageLock(async () => {
      const settings = await loadSettings();
      const effective = resolveEffectiveSettings(settings, hostname);

      if (!settings.globalEnabled) {
        settings.globalEnabled = true;
      } else if (effective.mode === MODES.OFF) {
        delete settings.siteOverrides[hostname];
      } else {
        settings.siteOverrides[hostname] = Object.assign(
          {},
          settings.siteOverrides[hostname] || {},
          { mode: MODES.OFF }
        );
      }

      const updated = await saveSettings(settings);
      await notifyTabApply(tab.id, updated, hostname);
    });
  });
}

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStatusMap.delete(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === MSG.GET_SETTINGS) {
    loadSettings().then((settings) => {
      const tabUrl = sender && sender.tab && sender.tab.url;
      const hostname = tabUrl ? getHostnameFromUrl(tabUrl) : '';
      sendResponse({ settings, hostname });
    });
    return true;
  }

  if (message.type === MSG.UPDATE_SETTINGS) {
    withStorageLock(async () => {
      const current = await loadSettings();
      const next = Object.assign({}, current, message.patch || {});
      const saved = await saveSettings(next);
      if (typeof message.tabId === 'number') {
        await notifyTabApply(message.tabId, saved, message.hostname || '');
      }
      sendResponse({ ok: true, settings: saved });
    });
    return true;
  }

  if (message.type === MSG.SET_SITE_OVERRIDE) {
    withStorageLock(async () => {
      const current = await loadSettings();
      const hostname = message.hostname;
      if (hostname) {
        current.siteOverrides[hostname] = Object.assign(
          {},
          current.siteOverrides[hostname] || {},
          message.override || {}
        );
      }
      const saved = await saveSettings(current);
      if (typeof message.tabId === 'number') {
        await notifyTabApply(message.tabId, saved, hostname);
      }
      sendResponse({ ok: true, settings: saved });
    });
    return true;
  }

  if (message.type === MSG.RESET_SITE_OVERRIDE) {
    withStorageLock(async () => {
      const current = await loadSettings();
      if (message.hostname && current.siteOverrides[message.hostname]) {
        delete current.siteOverrides[message.hostname];
      }
      const saved = await saveSettings(current);
      if (typeof message.tabId === 'number') {
        await notifyTabApply(message.tabId, saved, message.hostname);
      }
      sendResponse({ ok: true, settings: saved });
    });
    return true;
  }

  if (message.type === MSG.STATUS_REPORT) {
    const tabId = sender && sender.tab && sender.tab.id;
    if (typeof tabId === 'number') {
      tabStatusMap.set(tabId, {
        hostname: message.hostname || '',
        status: message.status,
        details: message.details || {}
      });
      updateBadgeForTab(tabId, message.status);
    }
    if (message.hostname && message.status) {
      withStorageLock(async () => {
        const settings = await loadSettings();
        if (settings.siteStatusCache[message.hostname] !== message.status) {
          settings.siteStatusCache[message.hostname] = message.status;
          await chrome.storage.local.set({ settings });
        }
      }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === MSG.GET_TAB_STATUS) {
    (async () => {
      const tabId = message.tabId;
      let statusInfo = typeof tabId === 'number' ? tabStatusMap.get(tabId) : null;
      if (!statusInfo && typeof tabId === 'number') {
        try {
          statusInfo = await chrome.tabs.sendMessage(tabId, { type: MSG.GET_TAB_STATUS });
        } catch {
          statusInfo = null;
        }
      }
      sendResponse(statusInfo || { status: SITE_STATUS.PENDING, hostname: '' });
    })();
    return true;
  }

  if (message.type === MSG.FETCH_CSS_BATCH) {
    fetchCssBatch(message.urls).then((cssMap) => {
      sendResponse({ cssMap });
    });
    return true;
  }

  return false;
});
