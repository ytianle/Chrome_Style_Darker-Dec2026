(function () {
  if (window.__csdEarlyInjectLoaded) return;
  window.__csdEarlyInjectLoaded = true;

  const nativeMatchMedia = window.matchMedia.bind(window);
  let forceDark = true;
  const trackedEntries = new Set();

  function hasPrefersColorScheme(query) {
    return typeof query === 'string' && /prefers-color-scheme\s*:/i.test(query);
  }

  function rewriteQueryForDark(query) {
    const branches = String(query)
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);

    const out = [];
    for (const branch of branches) {
      if (/\(\s*prefers-color-scheme\s*:\s*light\s*\)/i.test(branch)) {
        out.push('not all');
        continue;
      }
      if (/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i.test(branch)) {
        let next = branch
          .replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s+and\s+/gi, '')
          .replace(/\s+and\s+\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, '')
          .replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, 'all')
          .trim();
        out.push(next || 'all');
        continue;
      }
      out.push(branch);
    }
    return out.length > 0 ? out.join(', ') : 'all';
  }

  function createWrappedMql(query) {
    const realMql = nativeMatchMedia(query);
    const rewritten = rewriteQueryForDark(query);
    const changeListeners = new Set();
    const legacyListeners = new Set();
    let onchangeHandler = null;

    function computeMatches() {
      if (!forceDark) return realMql.matches;
      try {
        return nativeMatchMedia(rewritten).matches;
      } catch {
        return true;
      }
    }

    let lastMatches = computeMatches();

    function notifyIfChanged() {
      const nextMatches = computeMatches();
      if (nextMatches === lastMatches) return;
      lastMatches = nextMatches;
      const evt = new MediaQueryListEvent('change', {
        media: realMql.media,
        matches: nextMatches
      });
      if (typeof onchangeHandler === 'function') {
        try {
          onchangeHandler.call(wrapper, evt);
        } catch {
          // Ignore page listener errors
        }
      }
      for (const fn of changeListeners) {
        try {
          if (typeof fn === 'function') fn.call(wrapper, evt);
          else if (fn && typeof fn.handleEvent === 'function') fn.handleEvent(evt);
        } catch {
          // Ignore page listener errors
        }
      }
      for (const fn of legacyListeners) {
        try {
          if (typeof fn === 'function') fn.call(wrapper, evt);
        } catch {
          // Ignore page listener errors
        }
      }
    }

    realMql.addEventListener('change', () => {
      if (!forceDark) notifyIfChanged();
    });

    const wrapper = {
      get media() {
        return realMql.media;
      },
      get matches() {
        return computeMatches();
      },
      get onchange() {
        return onchangeHandler;
      },
      set onchange(fn) {
        onchangeHandler = typeof fn === 'function' ? fn : null;
      },
      addEventListener(type, listener) {
        if (type === 'change' && listener) {
          changeListeners.add(listener);
        } else {
          realMql.addEventListener.apply(realMql, arguments);
        }
      },
      removeEventListener(type, listener) {
        if (type === 'change' && listener) {
          changeListeners.delete(listener);
        } else {
          realMql.removeEventListener.apply(realMql, arguments);
        }
      },
      addListener(listener) {
        if (listener) legacyListeners.add(listener);
      },
      removeListener(listener) {
        if (listener) legacyListeners.delete(listener);
      },
      dispatchEvent(evt) {
        return realMql.dispatchEvent(evt);
      }
    };

    const ref = new WeakRef({ notifyIfChanged });
    trackedEntries.add(ref);
    return wrapper;
  }

  window.matchMedia = function (query) {
    if (!hasPrefersColorScheme(query)) {
      return nativeMatchMedia(query);
    }
    return createWrappedMql(query);
  };

  window.addEventListener('__csd_media_config__', (evt) => {
    const nextForce = Boolean(evt && evt.detail && evt.detail.forceDark);
    if (nextForce === forceDark) return;
    forceDark = nextForce;
    for (const ref of trackedEntries) {
      const entry = ref.deref();
      if (!entry) {
        trackedEntries.delete(ref);
      } else {
        entry.notifyIfChanged();
      }
    }
  });
})();
