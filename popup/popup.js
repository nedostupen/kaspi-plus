/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  const KRP_POPUP_AUTHOR = Object.freeze({
    author: String.fromCharCode(110, 101, 100, 111, 115, 116, 117, 112, 101, 110),
    threads: String.fromCharCode(64, 116, 104, 101, 95, 110, 101, 100, 111, 115, 116, 117, 112),
    repo: 'https://github.com/nedostupen/kaspi-plus',
  });

  const PRICE_HISTORY_KEY = 'krp_price_history_v1';
  const BG_IMAGE_STORAGE_KEY = 'krp_custom_bg_image_v1';
  const MAX_UPLOAD_FILE_BYTES = 15 * 1024 * 1024; // 15 MB source file guard
  const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

  const DEFAULT_THEME_CUSTOM = {
    preset: 'midnight',
    baseColor: '#0f1217',
    accentColor: '#3fa9f5',
    bgStyle: 'solid',
    abstractPattern: 'orbs',
    gradColor1: '#2563eb',
    gradColor2: '#7c3aed',
    gradColor3: '#06b6d4',
    cardOpacity: 92,
    bgDim: 45,
    bgBlur: 4,
  };

  const THEME_PRESETS = {
    midnight: {
      preset: 'midnight',
      baseColor: '#0f1217',
      accentColor: '#3fa9f5',
      bgStyle: 'solid',
      abstractPattern: 'orbs',
      gradColor1: '#1e3a8a',
      gradColor2: '#334155',
      gradColor3: '#0ea5e9',
      cardOpacity: 100,
      bgDim: 40,
      bgBlur: 0,
    },
    aurora: {
      preset: 'aurora',
      baseColor: '#090f1a',
      accentColor: '#38bdf8',
      bgStyle: 'mesh',
      abstractPattern: 'orbs',
      gradColor1: '#06b6d4',
      gradColor2: '#7c3aed',
      gradColor3: '#2563eb',
      cardOpacity: 86,
      bgDim: 38,
      bgBlur: 0,
    },
    sunset: {
      preset: 'sunset',
      baseColor: '#140b16',
      accentColor: '#ff6b6b',
      bgStyle: 'mesh',
      abstractPattern: 'waves',
      gradColor1: '#f14635',
      gradColor2: '#9333ea',
      gradColor3: '#f59e0b',
      cardOpacity: 88,
      bgDim: 42,
      bgBlur: 0,
    },
    emerald: {
      preset: 'emerald',
      baseColor: '#091412',
      accentColor: '#34d399',
      bgStyle: 'mesh',
      abstractPattern: 'crystals',
      gradColor1: '#059669',
      gradColor2: '#0d9488',
      gradColor3: '#0284c7',
      cardOpacity: 88,
      bgDim: 40,
      bgBlur: 0,
    },
    cyber: {
      preset: 'cyber',
      baseColor: '#0c0a1d',
      accentColor: '#c084fc',
      bgStyle: 'mesh',
      abstractPattern: 'crystals',
      gradColor1: '#a855f7',
      gradColor2: '#ec4899',
      gradColor3: '#3b82f6',
      cardOpacity: 85,
      bgDim: 38,
      bgBlur: 0,
    },
    ocean: {
      preset: 'ocean',
      baseColor: '#08131f',
      accentColor: '#60a5fa',
      bgStyle: 'mesh',
      abstractPattern: 'waves',
      gradColor1: '#0284c7',
      gradColor2: '#1d4ed8',
      gradColor3: '#14b8a6',
      cardOpacity: 87,
      bgDim: 36,
      bgBlur: 0,
    },
  };

  const RANDOM_MESH_PALETTES = [
    { baseColor: '#0a0f1d', accentColor: '#38bdf8', gradColor1: '#0ea5e9', gradColor2: '#6366f1', gradColor3: '#2dd4bf' },
    { baseColor: '#150b18', accentColor: '#f472b6', gradColor1: '#ec4899', gradColor2: '#8b5cf6', gradColor3: '#f97316' },
    { baseColor: '#0c1512', accentColor: '#34d399', gradColor1: '#10b981', gradColor2: '#06b6d4', gradColor3: '#84cc16' },
    { baseColor: '#17100c', accentColor: '#fbbf24', gradColor1: '#f59e0b', gradColor2: '#ef4444', gradColor3: '#a855f7' },
    { baseColor: '#0e0d1d', accentColor: '#818cf8', gradColor1: '#6366f1', gradColor2: '#06b6d4', gradColor3: '#c084fc' },
    { baseColor: '#120c14', accentColor: '#fb7185', gradColor1: '#f43f5e', gradColor2: '#7c3aed', gradColor3: '#3b82f6' },
  ];

  const DEFAULT_SETTINGS = {
    themeMode: 'auto',
    themeCustom: DEFAULT_THEME_CUSTOM,
    showHeaderThemeBtn: true,
    reviewPhotos: true,
    reviewAnalytics: true,
    sellerPriceDiff: true,
    productTools: true,
    catalogTools: true,
    customPriceFilter: true,
    noFilterScroll: true,
    defaultSort: 'none',
    lastChosenSort: 'rating',
  };

  let currentSettings = { ...DEFAULT_SETTINGS, themeCustom: { ...DEFAULT_THEME_CUSTOM } };
  let hasUploadedBg = false;
  let toastTimer = null;
  let saveCustomDebounce = null;

  // DOM refs
  const tabBtns = Array.from(document.querySelectorAll('.tabs__btn'));
  const tabPanels = Array.from(document.querySelectorAll('.tab-panel'));
  const themeButtons = Array.from(document.querySelectorAll('.segmented__btn[data-theme]'));
  const toggles = Array.from(document.querySelectorAll('.toggle[data-key]'));
  const presetBtns = Array.from(document.querySelectorAll('.preset-card[data-preset]'));
  const bgStyleBtns = Array.from(document.querySelectorAll('.segmented__btn[data-bgstyle]'));
  const patternBtns = Array.from(document.querySelectorAll('.pill-btn[data-pattern]'));
  const accentDots = Array.from(document.querySelectorAll('.accent-dot[data-accent]'));

  const baseColorInput = document.getElementById('baseColorInput');
  const accentColorInput = document.getElementById('accentColorInput');
  const gradColor1 = document.getElementById('gradColor1');
  const gradColor2 = document.getElementById('gradColor2');
  const gradColor3 = document.getElementById('gradColor3');
  const randomMeshBtn = document.getElementById('randomMeshBtn');
  const resetThemeBtn = document.getElementById('resetThemeBtn');

  const meshControls = document.getElementById('meshControls');
  const imageControls = document.getElementById('imageControls');
  const bgEffectSliders = document.getElementById('bgEffectSliders');
  const bgFileInput = document.getElementById('bgFileInput');
  const uploadDropzone = document.getElementById('uploadDropzone');
  const uploadBgBtn = document.getElementById('uploadBgBtn');
  const uploadHint = document.getElementById('uploadHint');
  const openFullTabBtn = document.getElementById('openFullTabBtn');
  const removeBgBtn = document.getElementById('removeBgBtn');
  const bgPreviewWrap = document.getElementById('bgPreviewWrap');
  const bgPreviewImg = document.getElementById('bgPreviewImg');
  const bgPreviewMeta = document.getElementById('bgPreviewMeta');

  const urlParams = new URLSearchParams(window.location.search);
  const isStandalone = urlParams.get('standalone') === '1' || window.innerWidth > 460;
  if (isStandalone) {
    document.body.classList.add('is-standalone');
    if (openFullTabBtn) openFullTabBtn.hidden = true;
  } else if (uploadHint) {
    uploadHint.hidden = false;
  }

  const cardOpacityRange = document.getElementById('cardOpacityRange');
  const cardOpacityVal = document.getElementById('cardOpacityVal');
  const bgDimRange = document.getElementById('bgDimRange');
  const bgDimVal = document.getElementById('bgDimVal');
  const bgBlurRange = document.getElementById('bgBlurRange');
  const bgBlurVal = document.getElementById('bgBlurVal');

  const historyCountEl = document.getElementById('priceHistoryCount');
  const clearHistoryBtn = document.getElementById('clearHistoryBtn');
  const toastEl = document.getElementById('statusToast');
  const extVersionEl = document.getElementById('extVersion');
  const defaultSortSelect = document.getElementById('defaultSortSelect');

  if (extVersionEl && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
    extVersionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  function showToast(text) {
    if (!toastEl) return;
    toastEl.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.textContent = '';
    }, 1700);
  }

  function applyPopupTheme(mode, accentColor) {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'dark' || (mode === 'auto' && prefersDark);
    document.body.classList.toggle('is-dark', isDark);
    if (accentColor && isDark) {
      document.documentElement.style.setProperty('--accent', accentColor);
    } else {
      document.documentElement.style.removeProperty('--accent');
    }
  }

  function renderAll() {
    const tc = { ...DEFAULT_THEME_CUSTOM, ...(currentSettings.themeCustom || {}) };
    currentSettings.themeCustom = tc;

    applyPopupTheme(currentSettings.themeMode, tc.accentColor);

    for (const btn of themeButtons) {
      btn.classList.toggle('is-active', btn.dataset.theme === currentSettings.themeMode);
    }
    for (const input of toggles) {
      input.checked = Boolean(currentSettings[input.dataset.key]);
    }
    if (defaultSortSelect) {
      defaultSortSelect.value = currentSettings.defaultSort || 'none';
    }
    for (const btn of presetBtns) {
      btn.classList.toggle('is-active', btn.dataset.preset === tc.preset);
    }
    for (const btn of bgStyleBtns) {
      btn.classList.toggle('is-active', btn.dataset.bgstyle === tc.bgStyle);
    }
    for (const btn of patternBtns) {
      btn.classList.toggle('is-active', btn.dataset.pattern === tc.abstractPattern);
    }
    for (const dot of accentDots) {
      dot.classList.toggle('is-active', dot.dataset.accent.toLowerCase() === tc.accentColor.toLowerCase());
    }

    baseColorInput.value = tc.baseColor;
    accentColorInput.value = tc.accentColor;
    gradColor1.value = tc.gradColor1;
    gradColor2.value = tc.gradColor2;
    gradColor3.value = tc.gradColor3;

    meshControls.hidden = tc.bgStyle !== 'mesh';
    imageControls.hidden = tc.bgStyle !== 'image';
    bgEffectSliders.hidden = tc.bgStyle === 'solid';

    cardOpacityRange.value = String(tc.cardOpacity);
    cardOpacityVal.textContent = `${tc.cardOpacity}%`;
    bgDimRange.value = String(tc.bgDim);
    bgDimVal.textContent = `${tc.bgDim}%`;
    bgBlurRange.value = String(tc.bgBlur);
    bgBlurVal.textContent = `${tc.bgBlur} px`;
  }

  function saveSyncSettings(payload, successMsg = '', onDone = null) {
    chrome.storage.sync.set(payload, () => {
      if (chrome.runtime && chrome.runtime.lastError) {
        showToast('Не удалось сохранить настройки (квота хранилища)');
        return;
      }
      if (typeof onDone === 'function') onDone();
      if (successMsg) showToast(successMsg);
    });
  }

  function commitThemeCustom(partial, message = '', immediate = false) {
    currentSettings.themeCustom = {
      ...DEFAULT_THEME_CUSTOM,
      ...(currentSettings.themeCustom || {}),
      ...partial,
    };

    // If user customizes colors/backgrounds while in light mode, activate dark mode so changes are visible immediately
    const payload = { themeCustom: currentSettings.themeCustom };
    if (currentSettings.themeMode === 'light') {
      currentSettings.themeMode = 'dark';
      payload.themeMode = 'dark';
    }

    renderAll();

    const doSave = () => {
      saveSyncSettings(payload, message);
    };

    clearTimeout(saveCustomDebounce);
    if (immediate) {
      doSave();
    } else {
      saveCustomDebounce = setTimeout(doSave, 80);
    }
  }

  function hasValidImageSignature(buffer) {
    const b = new Uint8Array(buffer);
    if (b.length < 12) return false;
    // JPEG: FF D8 FF
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return true;
    // GIF: GIF87a / GIF89a
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return true;
    // WebP: RIFF....WEBP
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return true;
    // AVIF / HEIF: ....ftyp
    if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return true;
    return false;
  }

  // --- Image Compression via Offscreen Canvas (fits cleanly in chrome.storage.local) ---
  async function compressImageFile(file) {
    const headBuf = await file.slice(0, 16).arrayBuffer();
    if (!hasValidImageSignature(headBuf)) {
      throw new Error('Файл не является корректным изображением (JPG, PNG, WebP, GIF, AVIF)');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Неподдерживаемый формат изображения'));
        img.onload = () => {
          const maxW = 1920;
          const maxH = 1080;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) {
            reject(new Error('Повреждённое изображение'));
            return;
          }
          const ratio = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          // Try WebP first (smaller), fallback to JPEG
          let dataUrl = canvas.toDataURL('image/webp', 0.82);
          if (!dataUrl.startsWith('data:image/webp')) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          }
          // If still > 900 KB, compress slightly more
          if (dataUrl.length > 900_000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.68);
          }
          resolve({ dataUrl, w, h, kb: Math.round((dataUrl.length * 0.75) / 1024) });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function renderBgImagePreview(dataUrl) {
    hasUploadedBg = Boolean(dataUrl);
    bgPreviewWrap.hidden = !hasUploadedBg;
    removeBgBtn.hidden = !hasUploadedBg;
    if (hasUploadedBg) {
      bgPreviewImg.src = dataUrl;
      const kb = Math.round((dataUrl.length * 0.75) / 1024);
      bgPreviewMeta.textContent = `~${kb} КБ`;
      uploadBgBtn.textContent = '📁 Заменить фон';
    } else {
      bgPreviewImg.removeAttribute('src');
      bgPreviewMeta.textContent = '';
      uploadBgBtn.textContent = '📁 Загрузить фон';
    }
  }

  function refreshHistoryCount() {
    chrome.storage.local.get([PRICE_HISTORY_KEY, BG_IMAGE_STORAGE_KEY], (res) => {
      const map = (res && res[PRICE_HISTORY_KEY]) || {};
      const count = Object.keys(map).length;
      historyCountEl.textContent = `В локальной истории цен: ${count} товар(ов)`;
      clearHistoryBtn.hidden = count === 0;
      renderBgImagePreview(res && typeof res[BG_IMAGE_STORAGE_KEY] === 'string' ? res[BG_IMAGE_STORAGE_KEY] : '');
    });
  }

  function switchToTab(target) {
    for (const b of tabBtns) {
      const active = b.dataset.tab === target;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    for (const p of tabPanels) {
      p.hidden = p.dataset.panel !== target;
    }
  }

  // --- Tabs Switching ---
  for (const btn of tabBtns) {
    btn.addEventListener('click', () => {
      switchToTab(btn.dataset.tab);
    });
  }

  if (urlParams.get('tab') === 'appearance') {
    switchToTab('appearance');
  }

  if (openFullTabBtn) {
    openFullTabBtn.addEventListener('click', () => {
      const url = chrome.runtime.getURL('popup/popup.html?tab=appearance&standalone=1');
      chrome.tabs.create({ url });
    });
  }

  // --- Event Listeners: Tab 1 (Mode & Features) ---
  for (const btn of themeButtons) {
    btn.addEventListener('click', () => {
      currentSettings.themeMode = btn.dataset.theme;
      saveSyncSettings({ themeMode: currentSettings.themeMode }, 'Режим темы применён', renderAll);
    });
  }

  for (const input of toggles) {
    input.addEventListener('change', () => {
      const key = input.dataset.key;
      currentSettings[key] = input.checked;
      saveSyncSettings({ [key]: input.checked }, 'Настройка сохранена');
    });
  }

  if (defaultSortSelect) {
    defaultSortSelect.addEventListener('change', () => {
      const val = defaultSortSelect.value || 'none';
      currentSettings.defaultSort = val;
      saveSyncSettings({ defaultSort: val }, 'Сортировка по умолчанию сохранена');
    });
  }

  clearHistoryBtn.addEventListener('click', () => {
    chrome.storage.local.remove([PRICE_HISTORY_KEY], () => {
      refreshHistoryCount();
      showToast('История цен очищена');
    });
  });

  // --- Event Listeners: Tab 2 (Appearance & Customizer) ---
  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const preset = THEME_PRESETS[btn.dataset.preset];
      if (!preset) return;
      commitThemeCustom({ ...preset }, `Тема «${btn.textContent.trim()}» применена`, true);
    });
  }

  baseColorInput.addEventListener('input', () => {
    commitThemeCustom({ preset: 'custom', baseColor: baseColorInput.value });
  });

  accentColorInput.addEventListener('input', () => {
    commitThemeCustom({ preset: 'custom', accentColor: accentColorInput.value });
  });

  for (const dot of accentDots) {
    dot.addEventListener('click', () => {
      commitThemeCustom({ preset: 'custom', accentColor: dot.dataset.accent }, 'Цвет акцента обновлён', true);
    });
  }

  for (const btn of bgStyleBtns) {
    btn.addEventListener('click', () => {
      const style = btn.dataset.bgstyle;
      const updates = { preset: 'custom', bgStyle: style };
      if (style !== 'solid' && currentSettings.themeCustom.cardOpacity >= 98) {
        updates.cardOpacity = 86;
      }
      commitThemeCustom(updates, '', true);
    });
  }

  for (const btn of patternBtns) {
    btn.addEventListener('click', () => {
      commitThemeCustom({ preset: 'custom', bgStyle: 'mesh', abstractPattern: btn.dataset.pattern }, '', true);
    });
  }

  gradColor1.addEventListener('input', () => commitThemeCustom({ preset: 'custom', bgStyle: 'mesh', gradColor1: gradColor1.value }));
  gradColor2.addEventListener('input', () => commitThemeCustom({ preset: 'custom', bgStyle: 'mesh', gradColor2: gradColor2.value }));
  gradColor3.addEventListener('input', () => commitThemeCustom({ preset: 'custom', bgStyle: 'mesh', gradColor3: gradColor3.value }));

  randomMeshBtn.addEventListener('click', () => {
    const patterns = ['orbs', 'waves', 'crystals'];
    const palette = RANDOM_MESH_PALETTES[Math.floor(Math.random() * RANDOM_MESH_PALETTES.length)];
    const pattern = patterns[Math.floor(Math.random() * patterns.length)];
    commitThemeCustom(
      {
        preset: 'custom',
        bgStyle: 'mesh',
        abstractPattern: pattern,
        ...palette,
        cardOpacity: 86,
      },
      'Случайная абстракция применена',
      true
    );
  });

  async function processUploadedFile(file) {
    if (!file || !ALLOWED_IMAGE_MIMES.has((file.type || '').toLowerCase())) {
      showToast('Выберите изображение (JPG, PNG, WebP, GIF или AVIF)');
      return;
    }
    if (file.size > MAX_UPLOAD_FILE_BYTES) {
      showToast('Файл слишком большой (максимум 15 МБ)');
      return;
    }
    showToast('Сжимаем изображение...');
    try {
      const { dataUrl, kb } = await compressImageFile(file);
      chrome.storage.local.set({ [BG_IMAGE_STORAGE_KEY]: dataUrl }, () => {
        if (chrome.runtime && chrome.runtime.lastError) {
          showToast('Файл слишком большой');
          return;
        }
        renderBgImagePreview(dataUrl);
        const updates = { preset: 'custom', bgStyle: 'image' };
        if (currentSettings.themeCustom.cardOpacity >= 98) updates.cardOpacity = 84;
        commitThemeCustom(updates, `Фон загружен (~${kb} КБ)`, true);
      });
    } catch (err) {
      showToast(err.message || 'Ошибка загрузки');
    }
  }

  uploadBgBtn.addEventListener('click', () => {
    // On Windows/macOS Chrome, opening a native file picker inside an action popup closes the popup!
    // Open standalone Theme Studio tab where <input type="file"> works cleanly without closing.
    if (!isStandalone && chrome.tabs && chrome.runtime && chrome.runtime.getURL) {
      const url = chrome.runtime.getURL('popup/popup.html?tab=appearance&standalone=1&pick=1');
      chrome.tabs.create({ url });
      return;
    }
    bgFileInput.value = '';
    bgFileInput.click();
  });

  bgFileInput.addEventListener('change', () => {
    const file = bgFileInput.files && bgFileInput.files[0];
    if (file) processUploadedFile(file);
  });

  // Drag-and-drop image upload works right inside both popup AND standalone tab!
  if (uploadDropzone) {
    uploadDropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      uploadDropzone.classList.add('is-dragover');
    });
    uploadDropzone.addEventListener('dragleave', () => {
      uploadDropzone.classList.remove('is-dragover');
    });
    uploadDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      uploadDropzone.classList.remove('is-dragover');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) processUploadedFile(file);
    });
  }

  if (isStandalone && urlParams.get('pick') === '1') {
    showToast('Нажмите «Загрузить фон» или перетащите картинку сюда');
  }

  removeBgBtn.addEventListener('click', () => {
    chrome.storage.local.remove([BG_IMAGE_STORAGE_KEY], () => {
      renderBgImagePreview('');
      commitThemeCustom({ bgStyle: 'solid', cardOpacity: 100 }, 'Фон удалён', true);
    });
  });

  cardOpacityRange.addEventListener('input', () => {
    commitThemeCustom({ cardOpacity: Number(cardOpacityRange.value) });
  });

  bgDimRange.addEventListener('input', () => {
    commitThemeCustom({ bgDim: Number(bgDimRange.value) });
  });

  bgBlurRange.addEventListener('input', () => {
    commitThemeCustom({ bgBlur: Number(bgBlurRange.value) });
  });

  resetThemeBtn.addEventListener('click', () => {
    chrome.storage.local.remove([BG_IMAGE_STORAGE_KEY], () => {
      renderBgImagePreview('');
      commitThemeCustom({ ...THEME_PRESETS.midnight }, 'Тема сброшена на «Графит»', true);
    });
  });

  // --- Init ---
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    currentSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored || {}),
      themeCustom: { ...DEFAULT_THEME_CUSTOM, ...((stored && stored.themeCustom) || {}) },
    };
    renderAll();
  });

  refreshHistoryCount();
})();
