/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  const KRP_PROVENANCE = Object.freeze({
    project: 'kaspi-plus',
    sigA: String.fromCharCode(110, 101, 100, 111, 115, 116, 117, 112, 101, 110),
    sigT: String.fromCharCode(64, 116, 104, 101, 95, 110, 101, 100, 111, 115, 116, 117, 112),
    repo: 'github.com/nedostupen/kaspi-plus',
  });

  const LS_THEME_KEY = 'krp_theme_mode_v2';
  const LS_CUSTOM_KEY = 'krp_theme_custom_v1';
  const BG_IMAGE_STORAGE_KEY = 'krp_custom_bg_image_v1';

  const DEFAULT_THEME_CUSTOM = {
    preset: 'midnight',       // 'midnight' | 'aurora' | 'sunset' | 'emerald' | 'cyber' | 'ocean' | 'custom'
    baseColor: '#0f1217',
    accentColor: '#3fa9f5',
    bgStyle: 'solid',         // 'solid' | 'mesh' | 'image'
    abstractPattern: 'orbs',  // 'orbs' | 'waves' | 'crystals'
    gradColor1: '#2563eb',
    gradColor2: '#7c3aed',
    gradColor3: '#06b6d4',
    cardOpacity: 92,          // 70..100 (%)
    bgDim: 45,                // 0..88 (%)
    bgBlur: 4,                // 0..24 (px)
  };

  const THEME_PRESETS = {
    midnight: {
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

  const DEFAULT_SETTINGS = {
    themeMode: 'auto', // 'light' | 'dark' | 'auto'
    themeCustom: DEFAULT_THEME_CUSTOM,
    showHeaderThemeBtn: true,
    reviewPhotos: true,
    reviewAnalytics: true,
    sellerPriceDiff: true,
    productTools: true,
    catalogTools: true,
  };

  let settings = { ...DEFAULT_SETTINGS, themeCustom: { ...DEFAULT_THEME_CUSTOM } };
  let customBgImageDataUrl = '';
  const mediaQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

  const svgCache = new Map();

  // --- Color Utilities ---

  function sanitizeHex(hex, fallback) {
    if (typeof hex !== 'string') return fallback;
    const m = hex.trim().match(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
    if (!m) return fallback;
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return `#${h.toLowerCase()}`;
  }

  function hexToRgb(hex) {
    const clean = sanitizeHex(hex, '#0f1217').slice(1);
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  }

  function rgbToHex(rgb) {
    return (
      '#' +
      rgb
        .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function rgbStr(rgb) {
    return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  }

  function clampNum(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function normalizeThemeCustom(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const presetName = typeof src.preset === 'string' ? src.preset : DEFAULT_THEME_CUSTOM.preset;
    const presetBase = THEME_PRESETS[presetName] || DEFAULT_THEME_CUSTOM;
    return {
      preset: presetName,
      baseColor: sanitizeHex(src.baseColor, presetBase.baseColor),
      accentColor: sanitizeHex(src.accentColor, presetBase.accentColor),
      bgStyle: ['solid', 'mesh', 'image'].includes(src.bgStyle) ? src.bgStyle : presetBase.bgStyle,
      abstractPattern: ['orbs', 'waves', 'crystals'].includes(src.abstractPattern)
        ? src.abstractPattern
        : presetBase.abstractPattern,
      gradColor1: sanitizeHex(src.gradColor1, presetBase.gradColor1),
      gradColor2: sanitizeHex(src.gradColor2, presetBase.gradColor2),
      gradColor3: sanitizeHex(src.gradColor3, presetBase.gradColor3),
      cardOpacity: clampNum(src.cardOpacity, 68, 100, presetBase.cardOpacity),
      bgDim: clampNum(src.bgDim, 0, 88, presetBase.bgDim),
      bgBlur: clampNum(src.bgBlur, 0, 24, presetBase.bgBlur),
    };
  }

  // --- Abstract Background Generators (Pure CSS & Lightweight Inline SVG) ---

  function buildAbstractBackgroundValue(tc) {
    const base = tc.baseColor;
    const c1 = tc.gradColor1;
    const c2 = tc.gradColor2;
    const c3 = tc.gradColor3;
    const rgb1 = rgbStr(hexToRgb(c1));
    const rgb2 = rgbStr(hexToRgb(c2));
    const rgb3 = rgbStr(hexToRgb(c3));

    if (tc.abstractPattern === 'waves') {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="none">` +
        `<defs>` +
        `<linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}" stop-opacity="0.55"/><stop offset="100%" stop-color="${c2}" stop-opacity="0.12"/></linearGradient>` +
        `<linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c2}" stop-opacity="0.5"/><stop offset="100%" stop-color="${c3}" stop-opacity="0.15"/></linearGradient>` +
        `<linearGradient id="g3" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="${c3}" stop-opacity="0.48"/><stop offset="100%" stop-color="${c1}" stop-opacity="0.08"/></linearGradient>` +
        `</defs>` +
        `<rect width="1440" height="900" fill="${base}"/>` +
        `<path d="M0,190 C320,340 520,40 880,210 C1150,335 1300,150 1440,120 L1440,0 L0,0 Z" fill="url(#g1)"/>` +
        `<path d="M0,560 C260,410 560,720 920,500 C1180,345 1340,480 1440,420 L1440,900 L0,900 Z" fill="url(#g2)"/>` +
        `<path d="M0,740 C380,610 720,860 1120,660 C1280,580 1380,640 1440,610 L1440,900 L0,900 Z" fill="url(#g3)"/>` +
        `</svg>`;
      return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
    }

    if (tc.abstractPattern === 'crystals') {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="none">` +
        `<defs>` +
        `<linearGradient id="p1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}" stop-opacity="0.42"/><stop offset="100%" stop-color="${base}" stop-opacity="0.05"/></linearGradient>` +
        `<linearGradient id="p2" x1="1" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c2}" stop-opacity="0.38"/><stop offset="100%" stop-color="${base}" stop-opacity="0.05"/></linearGradient>` +
        `<linearGradient id="p3" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="${c3}" stop-opacity="0.40"/><stop offset="100%" stop-color="${base}" stop-opacity="0.05"/></linearGradient>` +
        `</defs>` +
        `<rect width="1440" height="900" fill="${base}"/>` +
        `<polygon points="0,0 640,0 380,420 0,290" fill="url(#p1)"/>` +
        `<polygon points="640,0 1440,0 1120,380 380,420" fill="url(#p2)"/>` +
        `<polygon points="1440,0 1440,560 960,640 1120,380" fill="url(#p3)"/>` +
        `<polygon points="0,290 380,420 520,900 0,900" fill="url(#p3)"/>` +
        `<polygon points="380,420 1120,380 960,640 520,900" fill="url(#p1)"/>` +
        `<polygon points="960,640 1440,560 1440,900 520,900" fill="url(#p2)"/>` +
        `<g stroke="#ffffff" stroke-opacity="0.05" stroke-width="1" fill="none">` +
        `<polyline points="640,0 380,420 520,900"/><polyline points="0,290 380,420 1120,380 1440,0"/>` +
        `<polyline points="1120,380 960,640 1440,560"/><polyline points="960,640 520,900"/>` +
        `</g></svg>`;
      return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
    }

    // Default: 'orbs' — silky Apple/Stripe-style abstract mesh gradient
    return [
      `radial-gradient(ellipse 68% 58% at 14% 16%, rgba(${rgb1}, 0.46) 0%, transparent 66%)`,
      `radial-gradient(ellipse 62% 54% at 86% 20%, rgba(${rgb2}, 0.42) 0%, transparent 68%)`,
      `radial-gradient(ellipse 64% 58% at 54% 88%, rgba(${rgb3}, 0.38) 0%, transparent 68%)`,
      `radial-gradient(ellipse 46% 42% at 22% 78%, rgba(${rgb2}, 0.24) 0%, transparent 65%)`,
      `linear-gradient(160deg, ${base} 0%, ${base} 100%)`,
    ].join(', ');
  }

  function applyCustomThemeVariables(isDark) {
    const root = document.documentElement;
    if (!root || !root.style) return;

    const customVarNames = [
      '--krp-base-bg',
      '--krp-base-rgb',
      '--krp-header-bg',
      '--krp-surface-bg',
      '--krp-surface-solid',
      '--krp-surface-2',
      '--krp-surface-3',
      '--krp-border',
      '--krp-border-strong',
      '--krp-accent',
      '--krp-accent-hover',
      '--krp-accent-soft',
      '--krp-accent-border',
      '--krp-card-blur',
      '--krp-wallpaper',
      '--krp-wallpaper-blur',
      '--krp-wallpaper-dim',
    ];

    if (!isDark) {
      root.removeAttribute('data-krp-has-bg');
      for (const v of customVarNames) {
        root.style.removeProperty(v);
      }
      return;
    }

    const tc = normalizeThemeCustom(settings.themeCustom);
    const baseRgb = hexToRgb(tc.baseColor);
    const white = [255, 255, 255];
    const coolLight = [210, 224, 245];

    const headerRgb = mixRgb(baseRgb, white, 0.045);
    const surfaceRgb = mixRgb(baseRgb, white, 0.075);
    const surface2Rgb = mixRgb(baseRgb, white, 0.13);
    const surface3Rgb = mixRgb(baseRgb, white, 0.19);
    const borderRgb = mixRgb(baseRgb, coolLight, 0.17);
    const borderStrongRgb = mixRgb(baseRgb, coolLight, 0.26);

    const accentRgb = hexToRgb(tc.accentColor);
    const accentHoverHex = rgbToHex(mixRgb(accentRgb, white, 0.22));

    const hasImageBg = tc.bgStyle === 'image' && Boolean(customBgImageDataUrl);
    const hasAbstractBg = tc.bgStyle === 'mesh';
    const hasRichBg = hasImageBg || hasAbstractBg;

    const cardAlpha = hasRichBg ? +(tc.cardOpacity / 100).toFixed(2) : 1;
    const headerAlpha = hasRichBg ? +Math.min(0.96, cardAlpha + 0.07).toFixed(2) : 1;
    const cardBlur = hasRichBg && cardAlpha < 0.99 ? '12px' : '0px';

    root.style.setProperty('--krp-base-bg', tc.baseColor);
    root.style.setProperty('--krp-base-rgb', rgbStr(baseRgb));
    root.style.setProperty('--krp-header-bg', `rgba(${rgbStr(headerRgb)}, ${headerAlpha})`);
    root.style.setProperty('--krp-surface-bg', `rgba(${rgbStr(surfaceRgb)}, ${cardAlpha})`);
    root.style.setProperty('--krp-surface-solid', rgbToHex(surfaceRgb));
    root.style.setProperty('--krp-surface-2', rgbToHex(surface2Rgb));
    root.style.setProperty('--krp-surface-3', rgbToHex(surface3Rgb));
    root.style.setProperty('--krp-border', rgbToHex(borderRgb));
    root.style.setProperty('--krp-border-strong', rgbToHex(borderStrongRgb));
    root.style.setProperty('--krp-accent', tc.accentColor);
    root.style.setProperty('--krp-accent-hover', accentHoverHex);
    root.style.setProperty('--krp-accent-soft', `rgba(${rgbStr(accentRgb)}, 0.16)`);
    root.style.setProperty('--krp-accent-border', `rgba(${rgbStr(accentRgb)}, 0.36)`);
    root.style.setProperty('--krp-card-blur', cardBlur);

    if (hasImageBg) {
      root.setAttribute('data-krp-has-bg', '1');
      root.style.setProperty('--krp-wallpaper', `url("${customBgImageDataUrl}")`);
      root.style.setProperty('--krp-wallpaper-blur', `${tc.bgBlur}px`);
      root.style.setProperty('--krp-wallpaper-dim', `${+(tc.bgDim / 100).toFixed(2)}`);
    } else if (hasAbstractBg) {
      root.setAttribute('data-krp-has-bg', '1');
      root.style.setProperty('--krp-wallpaper', buildAbstractBackgroundValue(tc));
      root.style.setProperty('--krp-wallpaper-blur', `${tc.bgBlur}px`);
      root.style.setProperty('--krp-wallpaper-dim', `${+(tc.bgDim / 100).toFixed(2)}`);
    } else {
      root.removeAttribute('data-krp-has-bg');
      root.style.setProperty('--krp-wallpaper', 'none');
      root.style.setProperty('--krp-wallpaper-blur', '0px');
      root.style.setProperty('--krp-wallpaper-dim', '0');
    }
  }

  // --- Synchronous FOUC-free theme application at document_start ---
  function resolveIsDark(mode) {
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return Boolean(mediaQuery && mediaQuery.matches);
  }

  function applyRootDarkAttr(isDark, mode) {
    const root = document.documentElement;
    if (!root) return;
    if (isDark) {
      if (root.getAttribute('data-krp-dark') !== '1') {
        root.setAttribute('data-krp-dark', '1');
      }
      if (!root.classList.contains('krp-dark')) {
        root.classList.add('krp-dark');
      }
    } else {
      if (root.hasAttribute('data-krp-dark')) {
        root.removeAttribute('data-krp-dark');
      }
      if (root.classList.contains('krp-dark')) {
        root.classList.remove('krp-dark');
      }
    }
    if (mode && root.dataset.krpTheme !== mode) {
      root.dataset.krpTheme = mode;
    }
  }

  function applyTheme(mode) {
    const isDark = resolveIsDark(mode);
    applyRootDarkAttr(isDark, mode);
    applyCustomThemeVariables(isDark);
    try {
      localStorage.setItem(LS_THEME_KEY, mode);
      localStorage.setItem(LS_CUSTOM_KEY, JSON.stringify(settings.themeCustom));
    } catch {
      // ignore storage errors
    }
    updateHeaderToggleButton();
    syncLogosAndGraphicsForTheme(isDark);
  }

  // Apply cached mode + custom theme immediately before first paint
  try {
    const cachedCustom = localStorage.getItem(LS_CUSTOM_KEY);
    if (cachedCustom) {
      settings.themeCustom = normalizeThemeCustom(JSON.parse(cachedCustom));
    }
    const cachedMode = localStorage.getItem(LS_THEME_KEY);
    if (cachedMode === 'dark' || cachedMode === 'light' || cachedMode === 'auto') {
      settings.themeMode = cachedMode;
      applyTheme(cachedMode);
    } else {
      applyTheme(DEFAULT_SETTINGS.themeMode);
    }
  } catch {
    applyTheme(DEFAULT_SETTINGS.themeMode);
  }

  // Protect <html data-krp-dark="1"> against Kaspi inline `documentElement.className = "js"`
  if (typeof MutationObserver === 'function' && document.documentElement) {
    const htmlGuard = new MutationObserver(() => {
      const wantDark = resolveIsDark(settings.themeMode);
      const root = document.documentElement;
      const hasAttr = root.getAttribute('data-krp-dark') === '1';
      const hasClass = root.classList.contains('krp-dark');
      if (wantDark && (!hasAttr || !hasClass)) {
        applyRootDarkAttr(true, settings.themeMode);
      } else if (!wantDark && (hasAttr || hasClass)) {
        applyRootDarkAttr(false, settings.themeMode);
      }
    });
    htmlGuard.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-krp-dark'],
    });
  }

  function saveSetting(partial) {
    settings = { ...settings, ...partial };
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.set(partial);
    }
  }

  // --- Native SVG Recoloring (Logos + service-1.svg white backdrop removal) ---
  function recolorSvgTextToLight(svgText) {
    let out = svgText
      .replace(/fill=(['"])(?:black|#000|#000000|#111|#111111|#1a1a1a|#1f1f1f|#222|#222222|#262626|#333|#333333|#4a4a4a|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))\1/gi, 'fill=$1#f1f5f9$1')
      .replace(/fill\s*:\s*(?:black|#000000|#000|#1a1a1a|#222222|#333333|#4a4a4a)(?=[;\s"'}])/gi, 'fill:#f1f5f9');

    out = out.replace(/<svg\b([^>]*)>/i, (full, attrs) => {
      if (/\bfill\s*=/.test(attrs)) return full;
      return `<svg${attrs} fill="#f1f5f9">`;
    });
    return out;
  }

  function stripSvgWhiteBgRect(svgText) {
    return svgText.replace(
      /<rect\b([^>]*\bwidth=(['"])320\2[^>]*\bheight=(['"])170\3[^>]*|\bheight=(['"])170\4[^>]*\bwidth=(['"])320\5[^>]*)>/gi,
      (full) => full.replace(/fill=(['"])(?:white|#fff|#ffffff)\1/gi, 'fill=$1none$1')
    );
  }

  function svgTextToDataUrl(svgText) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  }

  function recolorDataSvgUrl(dataUrl) {
    if (svgCache.has(dataUrl)) return svgCache.get(dataUrl);
    try {
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return null;
      const meta = dataUrl.slice(0, commaIdx);
      const body = dataUrl.slice(commaIdx + 1);
      const rawSvg = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
      const darkSvg = recolorSvgTextToLight(rawSvg);
      const out = svgTextToDataUrl(darkSvg);
      svgCache.set(dataUrl, out);
      return out;
    } catch {
      return null;
    }
  }

  async function fetchSameOriginTransformedSvg(path, transformFn) {
    const key = `url:${path}`;
    if (svgCache.has(key)) return svgCache.get(key);
    const pendingPromise = (async () => {
      try {
        if (typeof fetch !== 'function') return null;
        const res = await fetch(`${window.location.origin}${path}`, { credentials: 'same-origin' });
        if (!res.ok) return null;
        const svgText = await res.text();
        if (!svgText || !svgText.includes('<svg')) return null;
        return svgTextToDataUrl(transformFn(svgText));
      } catch {
        return null;
      }
    })();
    svgCache.set(key, pendingPromise);
    const resolved = await pendingPromise;
    svgCache.set(key, resolved);
    return resolved;
  }

  async function applySvgImageTheme(img, isDark, sameOriginPath, transformFn, allowPillFallback) {
    if (!img) return;
    if (!img.dataset.krpLightSrc) {
      const currentSrc = img.getAttribute('src') || img.src || '';
      if (!currentSrc) return;
      img.dataset.krpLightSrc = currentSrc;
    }

    const lightSrc = img.dataset.krpLightSrc;
    const parent = img.parentElement;

    if (!isDark) {
      if (img.getAttribute('src') !== lightSrc) {
        img.src = lightSrc;
      }
      if (parent) parent.classList.remove('krp-logo-fallback');
      return;
    }

    if (img.dataset.krpDarkSrc) {
      if (img.getAttribute('src') !== img.dataset.krpDarkSrc) {
        img.src = img.dataset.krpDarkSrc;
      }
      if (parent) parent.classList.remove('krp-logo-fallback');
      return;
    }

    let darkSrc = null;
    if (lightSrc.startsWith('data:image/svg+xml') && transformFn === recolorSvgTextToLight) {
      darkSrc = recolorDataSvgUrl(lightSrc);
    } else if (sameOriginPath) {
      darkSrc = await fetchSameOriginTransformedSvg(sameOriginPath, transformFn);
    }

    if (darkSrc) {
      img.dataset.krpDarkSrc = darkSrc;
      if (resolveIsDark(settings.themeMode)) {
        img.src = darkSrc;
        if (parent) parent.classList.remove('krp-logo-fallback');
      }
    } else if (allowPillFallback && parent && resolveIsDark(settings.themeMode)) {
      parent.classList.add('krp-logo-fallback');
    }
  }

  function syncLogosAndGraphicsForTheme(isDark) {
    if (!document.body) return;

    const topbarLogos = document.querySelectorAll(
      'a.topbar__logo img, [data-test-id="kaspi-logo"] img, .header__logo img, a.search-bar__logo img, img[src*="ks-logo"]'
    );
    for (const img of topbarLogos) {
      applySvgImageTheme(img, isDark, '/img/Logo.svg', recolorSvgTextToLight, true);
    }

    const heroLogos = document.querySelectorAll('.main-screen-index__kaspi img');
    for (const img of heroLogos) {
      applySvgImageTheme(img, isDark, '/img/main_logo.svg', recolorSvgTextToLight, false);
    }

    const shopServiceImgs = document.querySelectorAll('.services-card__image img');
    for (const img of shopServiceImgs) {
      const src = img.dataset.krpLightSrc || img.getAttribute('src') || '';
      if (src.includes('service-1.svg')) {
        applySvgImageTheme(img, isDark, '/img/services/service-1.svg', stripSvgWhiteBgRect, false);
      }
    }
  }

  // --- Header Quick Theme Button ---
  function getThemeButtonLabel(mode) {
    if (mode === 'dark') return '🌙 Тёмная';
    if (mode === 'light') return '☀️ Светлая';
    return resolveIsDark('auto') ? '🌗 Авто (тёмная)' : '🌗 Авто (светлая)';
  }

  function updateHeaderToggleButton() {
    const btn = document.querySelector('.krp-theme-toggle');
    if (!btn) return;
    btn.hidden = !settings.showHeaderThemeBtn;
    btn.textContent = getThemeButtonLabel(settings.themeMode);
    btn.title = 'Переключить тему Kaspi.kz (клик: тёмная/светлая, Shift+клик: авто по системе)';
  }

  function ensureHeaderThemeButton() {
    const existing = document.querySelector('.krp-theme-toggle');
    if (existing) {
      updateHeaderToggleButton();
      return;
    }
    if (!settings.showHeaderThemeBtn) return;

    const inlineTarget = document.querySelector('.header__inner');

    const useFloating = !inlineTarget;
    const mountTarget = inlineTarget || document.body;
    if (!mountTarget) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = useFloating ? 'krp-theme-toggle krp-theme-toggle--floating' : 'krp-theme-toggle';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      let nextMode;
      if (e.shiftKey) {
        nextMode = 'auto';
      } else {
        nextMode = resolveIsDark(settings.themeMode) ? 'light' : 'dark';
      }
      settings.themeMode = nextMode;
      applyTheme(nextMode);
      saveSetting({ themeMode: nextMode });
    });

    mountTarget.appendChild(btn);
    updateHeaderToggleButton();
  }

  // --- Catalog Quick Action Button ("📷 Фото" aligned cleanly on .item-card__rating row) ---
  function enhanceCatalogCards() {
    const cards = document.querySelectorAll('.item-card');
    if (!cards.length) return;

    if (!settings.catalogTools) {
      document.querySelectorAll('.krp-catalog-quick__btn').forEach((el) => el.remove());
      document.querySelectorAll('.krp-rating-row').forEach((el) => el.classList.remove('krp-rating-row'));
      return;
    }

    for (const card of cards) {
      if (card.querySelector('.krp-catalog-quick__btn')) continue;
      const ratingRow = card.querySelector('.item-card__rating');
      const link = card.querySelector('a.item-card__name-link[href*="/p/"]');
      if (!link) continue;

      // Only show "📷 Фото" on cards that actually have a rating/reviews row (or fallback to info if no rating exists in mock)
      const mountRow = ratingRow || card.querySelector('.item-card__info');
      if (!mountRow) continue;

      const rawHref = link.getAttribute('href') || '';
      let reviewUrl;
      try {
        const u = new URL(rawHref, window.location.origin);
        u.hash = 'krp-open-reviews';
        reviewUrl = u.href;
      } catch {
        continue;
      }

      const revLink = document.createElement('a');
      revLink.className = 'krp-catalog-quick__btn';
      revLink.href = reviewUrl;
      revLink.textContent = '📷 Фото';
      revLink.title = 'Открыть сразу отзывы с фото этого товара';
      revLink.addEventListener('click', (e) => e.stopPropagation());

      if (ratingRow) {
        ratingRow.classList.add('krp-rating-row');
        ratingRow.appendChild(revLink);
      } else {
        mountRow.appendChild(revLink);
      }
    }
  }

  // --- Floating Back-to-Top Button ---
  let backToTopBtn = null;
  let scrollBound = false;

  function updateBackToTopVisibility() {
    if (!backToTopBtn) return;
    if (!settings.catalogTools) {
      backToTopBtn.classList.remove('is-visible');
      return;
    }
    const show = window.scrollY > 550;
    backToTopBtn.classList.toggle('is-visible', show);
  }

  function ensureBackToTop() {
    if (!document.body) return;
    if (!settings.catalogTools) {
      if (backToTopBtn) {
        backToTopBtn.remove();
        backToTopBtn = null;
      }
      return;
    }
    if (!backToTopBtn) {
      backToTopBtn = document.createElement('button');
      backToTopBtn.type = 'button';
      backToTopBtn.className = 'krp-back-to-top';
      backToTopBtn.setAttribute('aria-label', 'Наверх');
      backToTopBtn.title = 'Наверх';
      backToTopBtn.textContent = '↑';
      backToTopBtn.addEventListener('click', () => {
        try {
          window.postMessage(
            { source: 'krp-catalog-iso', type: 'RELEASE_SCROLL_LOCK' },
            window.location.origin
          );
        } catch {
          // ignore
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      document.body.appendChild(backToTopBtn);
    }
    if (!scrollBound) {
      scrollBound = true;
      window.addEventListener('scroll', updateBackToTopVisibility, { passive: true });
    }
    updateBackToTopVisibility();
  }

  // --- Sync & Observers ---
  let uiSyncScheduled = false;
  function scheduleUiSync() {
    if (uiSyncScheduled) return;
    uiSyncScheduled = true;
    requestAnimationFrame(() => {
      uiSyncScheduled = false;
      const isDark = resolveIsDark(settings.themeMode);
      applyRootDarkAttr(isDark, settings.themeMode);
      applyCustomThemeVariables(isDark);
      ensureHeaderThemeButton();
      syncLogosAndGraphicsForTheme(isDark);
      enhanceCatalogCards();
      ensureBackToTop();
    });
  }

  function initDomFeatures() {
    scheduleUiSync();

    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target && m.target.classList && m.target.classList.contains('krp-catalog-quick')) continue;
        if (m.removedNodes) {
          for (const node of m.removedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (
              node.matches?.('.krp-theme-toggle, .krp-catalog-quick__btn') ||
              node.querySelector?.('.krp-theme-toggle, .krp-catalog-quick__btn')
            ) {
              scheduleUiSync();
              return;
            }
          }
        }
        if (m.addedNodes) {
          for (const node of m.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (typeof node.className === 'string' && /\bkrp-/.test(node.className)) continue;
            if (
              node.matches?.('.header, .header__inner, .topbar, .topbar__wrapper, .d-layout, .d-layout__container, .main-screen-index__kaspi, .services-card, .item-card, .item-cards-grid, .search-result, img[src*="ks-logo"]') ||
              node.querySelector?.('.header__inner, .topbar__logo, [data-test-id="kaspi-logo"], .header__logo, img[src*="ks-logo"], .main-screen-index__kaspi, .services-card__image, .item-card')
            ) {
              scheduleUiSync();
              return;
            }
          }
        }
      }
    });

    if (document.documentElement) {
      obs.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', () => {
      if (settings.themeMode === 'auto') {
        applyTheme('auto');
      }
    });
  }

  if (typeof chrome !== 'undefined' && chrome.storage) {
    // Load uploaded background image (stored in local due to size)
    if (chrome.storage.local) {
      chrome.storage.local.get([BG_IMAGE_STORAGE_KEY], (res) => {
        customBgImageDataUrl = (res && typeof res[BG_IMAGE_STORAGE_KEY] === 'string')
          ? res[BG_IMAGE_STORAGE_KEY]
          : '';
        applyCustomThemeVariables(resolveIsDark(settings.themeMode));
      });
    }

    if (chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        settings = {
          ...DEFAULT_SETTINGS,
          ...(stored || {}),
          themeCustom: normalizeThemeCustom(stored && stored.themeCustom),
        };
        applyTheme(settings.themeMode);
        scheduleUiSync();
      });
    }

    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[BG_IMAGE_STORAGE_KEY]) {
          customBgImageDataUrl = typeof changes[BG_IMAGE_STORAGE_KEY].newValue === 'string'
            ? changes[BG_IMAGE_STORAGE_KEY].newValue
            : '';
          applyCustomThemeVariables(resolveIsDark(settings.themeMode));
          return;
        }
        if (area !== 'sync') return;
        let changed = false;
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (changes[key]) {
            settings[key] = key === 'themeCustom'
              ? normalizeThemeCustom(changes[key].newValue)
              : changes[key].newValue;
            changed = true;
          }
        }
        if (changed) {
          applyTheme(settings.themeMode);
          scheduleUiSync();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDomFeatures);
  } else {
    initDomFeatures();
  }
})();
