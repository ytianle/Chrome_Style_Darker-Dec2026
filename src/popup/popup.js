(function () {
  const {
    MODES,
    ENGINES,
    SITE_STATUS,
    DEFAULT_SETTINGS,
    MSG,
    resolveEffectiveSettings
  } = globalThis.__CSD__;

  const isZh = (navigator.language || '').toLowerCase().startsWith('zh');

  const I18N = {
    en: {
      subtitle: 'Smart Adaptive Dark Mode',
      resetSite: 'Reset Site',
      modeAuto: 'Smart Auto',
      modeAutoDesc: 'Native first',
      modeNative: 'Native Only',
      modeNativeDesc: 'Built-in dark',
      modeForce: 'Optimize',
      modeForceDesc: 'Custom theme',
      modeOff: 'Off',
      modeOffDesc: 'Original light',
      optimizerTitle: 'Auto-Optimizer Tuning',
      scopeSite: 'This Site',
      scopeGlobal: 'Global',
      engineLabel: 'Engine',
      engineAdaptive: 'Adaptive CSS',
      engineFilter: 'Smart Filter',
      presetLabel: 'Theme Preset',
      presetObsidian: 'Obsidian',
      presetMidnight: 'Midnight',
      presetCharcoal: 'Charcoal',
      presetOled: 'OLED',
      brightness: 'Brightness',
      contrast: 'Contrast',
      warmth: 'Eye Care Warmth',
      dimImages: 'Image Brightness',
      resetDefaults: 'Reset Defaults',
      statusNativeActivated: 'Native Dark Mode Active',
      statusNativeAlready: 'Already Dark (Native)',
      statusAutoOptimized: 'Auto-Optimized Dark Mode',
      statusNativeMissing: 'No Native Dark Mode',
      statusDisabled: 'Disabled',
      statusGlobalOff: 'Paused Globally',
      statusProtected: 'Protected Browser Page',
      statusChecking: 'Analyzing page...',
      rulesCount: (n) => `${n} custom site ${n === 1 ? 'rule' : 'rules'}`,
      noRules: 'No per-site overrides yet',
      remove: 'Remove'
    },
    zh: {
      subtitle: '原生优先 · 智能暗黑模式',
      resetSite: '恢复默认',
      modeAuto: '智能自动',
      modeAutoDesc: '原生优先',
      modeNative: '仅原生',
      modeNativeDesc: '站点自带',
      modeForce: '强制优化',
      modeForceDesc: '自定义暗黑',
      modeOff: '关闭',
      modeOffDesc: '保持亮色',
      optimizerTitle: '自动优化调色',
      scopeSite: '当前网站',
      scopeGlobal: '全局默认',
      engineLabel: '渲染引擎',
      engineAdaptive: '智能 CSS 重绘',
      engineFilter: '平衡滤镜',
      presetLabel: '暗色主题预设',
      presetObsidian: '黑曜石',
      presetMidnight: '午夜蓝',
      presetCharcoal: '暖炭护眼',
      presetOled: '纯粹黑',
      brightness: '画面亮度',
      contrast: '对比度',
      warmth: '护眼暖色',
      dimImages: '图片亮度',
      resetDefaults: '恢复预设参数',
      statusNativeActivated: '已启用网站原生暗黑模式',
      statusNativeAlready: '网站本身已是暗黑模式',
      statusAutoOptimized: '已自动优化生成暗黑模式',
      statusNativeMissing: '该站点无原生暗黑模式',
      statusDisabled: '当前站点已关闭',
      statusGlobalOff: '扩展已全局暂停',
      statusProtected: '浏览器受保护页面',
      statusChecking: '正在检测页面...',
      rulesCount: (n) => `${n} 条站点独立规则`,
      noRules: '暂无站点独立规则',
      remove: '删除'
    }
  };

  const t = I18N[isZh ? 'zh' : 'en'];

  function applyLocalization() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (typeof t[key] === 'string') {
        el.textContent = t[key];
      }
    });
  }

  let activeTab = null;
  let activeHostname = '';
  let isProtectedPage = false;
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let tabStatus = SITE_STATUS.PENDING;
  let tuningScope = 'site';
  let sliderSaveTimer = null;

  const els = {
    globalToggle: document.getElementById('globalToggle'),
    siteCard: document.getElementById('siteCard'),
    siteHost: document.getElementById('siteHost'),
    statusPill: document.getElementById('statusPill'),
    statusText: document.getElementById('statusText'),
    resetSiteBtn: document.getElementById('resetSiteBtn'),
    modeButtons: Array.from(document.querySelectorAll('.mode-btn')),
    scopeTabs: Array.from(document.querySelectorAll('.scope-tab')),
    engineButtons: Array.from(document.querySelectorAll('.seg-btn')),
    presetGroup: document.getElementById('presetGroup'),
    presetButtons: Array.from(document.querySelectorAll('.preset-chip')),
    brightnessSlider: document.getElementById('brightnessSlider'),
    contrastSlider: document.getElementById('contrastSlider'),
    warmthSlider: document.getElementById('warmthSlider'),
    dimImagesSlider: document.getElementById('dimImagesSlider'),
    brightnessVal: document.getElementById('brightnessVal'),
    contrastVal: document.getElementById('contrastVal'),
    warmthVal: document.getElementById('warmthVal'),
    dimImagesVal: document.getElementById('dimImagesVal'),
    resetTuningBtn: document.getElementById('resetTuningBtn'),
    rulesToggleBtn: document.getElementById('rulesToggleBtn'),
    rulesSummary: document.getElementById('rulesSummary'),
    rulesChevron: document.getElementById('rulesChevron'),
    rulesList: document.getElementById('rulesList')
  };

  function getHostname(url) {
    try {
      const u = new URL(url);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return u.hostname;
      }
      if (u.protocol === 'file:') return 'file:';
      return '';
    } catch {
      return '';
    }
  }

  function renderStatusBadge() {
    els.statusPill.className = 'status-pill';

    if (!settings.globalEnabled) {
      els.statusText.textContent = t.statusGlobalOff;
      return;
    }
    if (isProtectedPage) {
      els.statusText.textContent = t.statusProtected;
      return;
    }

    switch (tabStatus) {
      case SITE_STATUS.NATIVE_ACTIVATED:
        els.statusPill.classList.add('native');
        els.statusText.textContent = t.statusNativeActivated;
        break;
      case SITE_STATUS.NATIVE_ALREADY_DARK:
        els.statusPill.classList.add('native');
        els.statusText.textContent = t.statusNativeAlready;
        break;
      case SITE_STATUS.AUTO_OPTIMIZED:
        els.statusPill.classList.add('optimized');
        els.statusText.textContent = t.statusAutoOptimized;
        break;
      case SITE_STATUS.NATIVE_MISSING:
        els.statusPill.classList.add('warning');
        els.statusText.textContent = t.statusNativeMissing;
        break;
      case SITE_STATUS.DISABLED:
        els.statusText.textContent = t.statusDisabled;
        break;
      default:
        els.statusText.textContent = t.statusChecking;
    }
  }

  function renderRulesList() {
    const overrides = settings.siteOverrides || {};
    const hosts = Object.keys(overrides);
    els.rulesSummary.textContent = t.rulesCount(hosts.length);

    if (hosts.length === 0) {
      els.rulesList.innerHTML = `<div class="rule-item"><span class="muted">${t.noRules}</span></div>`;
      return;
    }

    els.rulesList.innerHTML = '';
    for (const host of hosts.sort()) {
      const ov = overrides[host] || {};
      const item = document.createElement('div');
      item.className = 'rule-item';

      const meta = document.createElement('div');
      meta.className = 'rule-meta';

      const hostSpan = document.createElement('span');
      hostSpan.className = 'rule-host';
      hostSpan.textContent = host;

      const tagSpan = document.createElement('span');
      tagSpan.className = 'rule-tag';
      tagSpan.textContent = ov.mode || ov.preset || 'custom';

      meta.appendChild(hostSpan);
      meta.appendChild(tagSpan);

      const rmBtn = document.createElement('button');
      rmBtn.className = 'btn-ghost btn-xs';
      rmBtn.textContent = t.remove;
      rmBtn.addEventListener('click', async () => {
        const resp = await chrome.runtime.sendMessage({
          type: MSG.RESET_SITE_OVERRIDE,
          hostname: host,
          tabId: host === activeHostname && activeTab ? activeTab.id : undefined
        });
        if (resp && resp.settings) {
          settings = resp.settings;
          await refreshTabStatus();
          render();
        }
      });

      item.appendChild(meta);
      item.appendChild(rmBtn);
      els.rulesList.appendChild(item);
    }
  }

  function render() {
    els.globalToggle.checked = Boolean(settings.globalEnabled);

    if (isProtectedPage || !activeHostname) {
      let label = 'Chrome';
      if (activeTab && activeTab.url) {
        try {
          label = new URL(activeTab.url).protocol.replace(':', '') || 'Chrome';
        } catch {
          label = 'Chrome';
        }
      }
      els.siteHost.textContent = label;
      els.siteCard.classList.add('is-disabled');
      els.modeButtons.forEach((b) => {
        b.disabled = true;
        b.classList.remove('active');
      });
      els.resetSiteBtn.classList.add('hidden');
      tuningScope = 'global';
    } else {
      els.siteHost.textContent = activeHostname;
      els.siteCard.classList.toggle('is-disabled', !settings.globalEnabled);
      els.modeButtons.forEach((b) => (b.disabled = !settings.globalEnabled));
    }

    const effective = resolveEffectiveSettings(settings, activeHostname);
    const hasOverride = Boolean(activeHostname && settings.siteOverrides && settings.siteOverrides[activeHostname]);
    els.resetSiteBtn.classList.toggle('hidden', !hasOverride || isProtectedPage);

    const displayedMode = !settings.globalEnabled
      ? MODES.OFF
      : (hasOverride && settings.siteOverrides[activeHostname].mode) || settings.defaultMode;

    els.modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === displayedMode);
    });

    els.scopeTabs.forEach((tab) => {
      const disabled = tab.dataset.scope === 'site' && (isProtectedPage || !activeHostname);
      tab.disabled = disabled;
      tab.classList.toggle('active', tab.dataset.scope === tuningScope);
    });

    const source = tuningScope === 'site' && activeHostname ? effective : settings;

    els.engineButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.engine === source.engine);
    });

    const isAdaptive = source.engine !== ENGINES.FILTER;
    els.presetGroup.classList.toggle('hidden', !isAdaptive);
    els.presetButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === source.preset);
    });

    els.brightnessSlider.value = source.brightness;
    els.contrastSlider.value = source.contrast;
    els.warmthSlider.value = source.warmth;
    els.dimImagesSlider.value = source.dimImages;

    els.brightnessVal.textContent = `${source.brightness}%`;
    els.contrastVal.textContent = `${source.contrast}%`;
    els.warmthVal.textContent = `${source.warmth}%`;
    els.dimImagesVal.textContent = `${source.dimImages}%`;

    renderStatusBadge();
    renderRulesList();
  }

  async function refreshTabStatus() {
    if (!activeTab || isProtectedPage) return;
    try {
      const resp = await chrome.runtime.sendMessage({
        type: MSG.GET_TAB_STATUS,
        tabId: activeTab.id
      });
      if (resp && resp.status) {
        tabStatus = resp.status;
      }
    } catch {
      // Ignore
    }
  }

  async function updatePatch(patch) {
    if (tuningScope === 'site' && activeHostname && !isProtectedPage) {
      const resp = await chrome.runtime.sendMessage({
        type: MSG.SET_SITE_OVERRIDE,
        hostname: activeHostname,
        override: patch,
        tabId: activeTab ? activeTab.id : undefined
      });
      if (resp && resp.settings) {
        settings = resp.settings;
      }
    } else {
      const resp = await chrome.runtime.sendMessage({
        type: MSG.UPDATE_SETTINGS,
        patch,
        tabId: activeTab ? activeTab.id : undefined,
        hostname: activeHostname
      });
      if (resp && resp.settings) {
        settings = resp.settings;
      }
    }
    await refreshTabStatus();
    render();
  }

  function scheduleSliderSave() {
    clearTimeout(sliderSaveTimer);
    const patch = {
      brightness: Number(els.brightnessSlider.value),
      contrast: Number(els.contrastSlider.value),
      warmth: Number(els.warmthSlider.value),
      dimImages: Number(els.dimImagesSlider.value)
    };
    sliderSaveTimer = setTimeout(() => {
      updatePatch(patch);
    }, 80);
  }

  function bindEvents() {
    els.globalToggle.addEventListener('change', async () => {
      const resp = await chrome.runtime.sendMessage({
        type: MSG.UPDATE_SETTINGS,
        patch: { globalEnabled: els.globalToggle.checked },
        tabId: activeTab ? activeTab.id : undefined,
        hostname: activeHostname
      });
      if (resp && resp.settings) settings = resp.settings;
      await refreshTabStatus();
      render();
    });

    els.modeButtons.forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!activeHostname || isProtectedPage) return;
        const mode = btn.dataset.mode;
        const resp = await chrome.runtime.sendMessage({
          type: MSG.SET_SITE_OVERRIDE,
          hostname: activeHostname,
          override: { mode },
          tabId: activeTab ? activeTab.id : undefined
        });
        if (resp && resp.settings) settings = resp.settings;
        await refreshTabStatus();
        render();
      });
    });

    els.resetSiteBtn.addEventListener('click', async () => {
      if (!activeHostname) return;
      const resp = await chrome.runtime.sendMessage({
        type: MSG.RESET_SITE_OVERRIDE,
        hostname: activeHostname,
        tabId: activeTab ? activeTab.id : undefined
      });
      if (resp && resp.settings) settings = resp.settings;
      await refreshTabStatus();
      render();
    });

    els.scopeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        if (tab.disabled) return;
        tuningScope = tab.dataset.scope;
        render();
      });
    });

    els.engineButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        updatePatch({ engine: btn.dataset.engine });
      });
    });

    els.presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        updatePatch({ preset: btn.dataset.preset });
      });
    });

    const sliderPairs = [
      [els.brightnessSlider, els.brightnessVal],
      [els.contrastSlider, els.contrastVal],
      [els.warmthSlider, els.warmthVal],
      [els.dimImagesSlider, els.dimImagesVal]
    ];
    for (const [input, label] of sliderPairs) {
      input.addEventListener('input', () => {
        label.textContent = `${input.value}%`;
        scheduleSliderSave();
      });
    }

    els.resetTuningBtn.addEventListener('click', () => {
      updatePatch({
        engine: DEFAULT_SETTINGS.engine,
        preset: DEFAULT_SETTINGS.preset,
        brightness: DEFAULT_SETTINGS.brightness,
        contrast: DEFAULT_SETTINGS.contrast,
        warmth: DEFAULT_SETTINGS.warmth,
        dimImages: DEFAULT_SETTINGS.dimImages
      });
    });

    els.rulesToggleBtn.addEventListener('click', () => {
      const hidden = els.rulesList.classList.toggle('hidden');
      els.rulesChevron.textContent = hidden ? '▾' : '▴';
    });
  }

  async function init() {
    applyLocalization();
    bindEvents();

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs && tabs[0] ? tabs[0] : null;
    activeHostname = activeTab && activeTab.url ? getHostname(activeTab.url) : '';
    isProtectedPage = !activeHostname;
    if (isProtectedPage) tuningScope = 'global';

    const settingsResp = await chrome.runtime.sendMessage({ type: MSG.GET_SETTINGS });
    if (settingsResp && settingsResp.settings) {
      settings = settingsResp.settings;
    }

    await refreshTabStatus();
    render();
  }

  init();
})();
