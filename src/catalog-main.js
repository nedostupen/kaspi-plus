/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  if (window.__KRP_CATALOG_MAIN_INSTALLED__) {
    return;
  }
  window.__KRP_CATALOG_MAIN_INSTALLED__ = true;

  if (!Object.prototype.hasOwnProperty.call(window, '__KRP_ORIGIN__')) {
    try {
      Object.defineProperty(window, '__KRP_ORIGIN__', {
        value: Object.freeze({
          name: 'Kaspi Plus',
          author: String.fromCharCode(110, 101, 100, 111, 115, 116, 117, 112, 101, 110),
          contact: String.fromCharCode(64, 116, 104, 101, 95, 110, 101, 100, 111, 115, 116, 117, 112),
          source: 'https://github.com/nedostupen/kaspi-plus',
        }),
        writable: false,
        enumerable: false,
        configurable: false,
      });
    } catch {
      // ignore
    }
  }

  const MSG_SOURCE_MAIN = 'krp-catalog-main';
  const MSG_SOURCE_ISO = 'krp-catalog-iso';
  const LS_SETTINGS_KEY = 'krp_catalog_settings_v1';
  const PL_RESULTS_RE = /\/yml\/product-view\/pl\/results(?:\?|$)/;
  const PL_FILTERS_RE = /\/yml\/product-view\/pl\/filters(?:\?|$)/;

  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  const origXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  const origPushState = typeof history.pushState === 'function' ? history.pushState.bind(history) : null;
  const origReplaceState = typeof history.replaceState === 'function' ? history.replaceState.bind(history) : null;

  const origScrollTo = typeof window.scrollTo === 'function' ? window.scrollTo.bind(window) : null;
  const origScroll = typeof window.scroll === 'function' ? window.scroll.bind(window) : null;
  const origScrollBy = typeof window.scrollBy === 'function' ? window.scrollBy.bind(window) : null;
  const origScrollIntoView = Element.prototype.scrollIntoView;
  const scrollTopDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');

  // --- Shared Settings & Catalog Network Context ---
  let noFilterScrollEnabled = true;
  try {
    const cached = JSON.parse(localStorage.getItem(LS_SETTINGS_KEY) || 'null');
    if (cached && typeof cached.noFilterScroll === 'boolean') {
      noFilterScrollEnabled = cached.noFilterScroll;
    }
  } catch {
    // ignore
  }

  const catalogCtx = {
    city: '',
    q: '',
    text: '',
    sort: '',
    requestId: '',
    ui: 'd',
    i: '-1',
    lastApiUrl: '',
  };

  // --- Feature 1: Anti-Jump Scroll Lock on Filter Click ---
  const scrollLock = {
    active: false,
    targetY: 0,
    expiresAt: 0,
    blockedCount: 0,
    notifiedBlocked: false,
    internalScroll: false,
  };

  function postToIso(type, payload = {}) {
    try {
      window.postMessage({ source: MSG_SOURCE_MAIN, type, ...payload }, window.location.origin);
    } catch {
      // ignore
    }
  }

  function isScrollLocked() {
    if (!noFilterScrollEnabled || !scrollLock.active) return false;
    if (Date.now() > scrollLock.expiresAt) {
      scrollLock.active = false;
      return false;
    }
    return true;
  }

  function activateScrollLock(durationMs = 4500) {
    if (!noFilterScrollEnabled) return;
    const currentY = window.scrollY || document.documentElement.scrollTop || 0;
    if (currentY <= 120) return;
    scrollLock.active = true;
    scrollLock.targetY = currentY;
    scrollLock.expiresAt = Date.now() + durationMs;
    scrollLock.blockedCount = 0;
    scrollLock.notifiedBlocked = false;
  }

  function extendScrollLock(extraMs = 1200) {
    if (!scrollLock.active) return;
    const now = Date.now();
    scrollLock.expiresAt = Math.max(scrollLock.expiresAt, now + extraMs);
  }

  function releaseScrollLock() {
    scrollLock.active = false;
    scrollLock.expiresAt = 0;
  }

  function recordBlockedJump() {
    scrollLock.blockedCount += 1;
    if (!scrollLock.notifiedBlocked && scrollLock.targetY > 340) {
      scrollLock.notifiedBlocked = true;
      postToIso('SCROLL_JUMP_BLOCKED', { lockedY: scrollLock.targetY });
    }
  }

  function restoreLockedScroll() {
    if (!origScrollTo || !isScrollLocked()) return;
    const maxScroll = Math.max(
      0,
      (document.documentElement?.scrollHeight || document.body?.scrollHeight || 0) - window.innerHeight
    );
    const clampedY = Math.min(scrollLock.targetY, maxScroll);
    const curY = window.scrollY || document.documentElement.scrollTop || 0;
    if (Math.abs(curY - clampedY) > 14) {
      scrollLock.internalScroll = true;
      try {
        origScrollTo(window.scrollX || 0, clampedY);
      } finally {
        scrollLock.internalScroll = false;
      }
      recordBlockedJump();
    }
  }

  // Intercept window.scrollTo / scroll / scrollBy
  if (origScrollTo) {
    window.scrollTo = function (...args) {
      if (!scrollLock.internalScroll && isScrollLocked()) {
        recordBlockedJump();
        return;
      }
      return origScrollTo(...args);
    };
  }

  if (origScroll) {
    window.scroll = function (...args) {
      if (!scrollLock.internalScroll && isScrollLocked()) {
        recordBlockedJump();
        return;
      }
      return origScroll(...args);
    };
  }

  if (origScrollBy) {
    window.scrollBy = function (...args) {
      if (!scrollLock.internalScroll && isScrollLocked()) {
        recordBlockedJump();
        return;
      }
      return origScrollBy(...args);
    };
  }

  // Intercept Element.prototype.scrollIntoView
  if (typeof origScrollIntoView === 'function') {
    Element.prototype.scrollIntoView = function (...args) {
      if (!scrollLock.internalScroll && isScrollLocked()) {
        recordBlockedJump();
        return;
      }
      return origScrollIntoView.apply(this, args);
    };
  }

  // Intercept documentElement/body scrollTop writes (catches jQuery .animate({ scrollTop }) too!)
  if (scrollTopDesc && scrollTopDesc.configurable && typeof scrollTopDesc.set === 'function') {
    try {
      Object.defineProperty(Element.prototype, 'scrollTop', {
        configurable: true,
        enumerable: scrollTopDesc.enumerable,
        get: scrollTopDesc.get,
        set(val) {
          if (
            !scrollLock.internalScroll &&
            isScrollLocked() &&
            (this === document.documentElement || this === document.body)
          ) {
            recordBlockedJump();
            return;
          }
          return scrollTopDesc.set.call(this, val);
        },
      });
    } catch {
      // Ignore if environment disallows redefining scrollTop
    }
  }

  // Release lock immediately when user manually scrolls
  window.addEventListener('wheel', releaseScrollLock, { passive: true, capture: true });
  window.addEventListener('touchmove', releaseScrollLock, { passive: true, capture: true });
  window.addEventListener(
    'mousedown',
    (e) => {
      // Clicking the browser scrollbar track releases the lock
      const vw = document.documentElement?.clientWidth || window.innerWidth;
      if (typeof e.clientX === 'number' && e.clientX >= vw - 22) {
        releaseScrollLock();
      }
    },
    { passive: true, capture: true }
  );
  window.addEventListener(
    'keydown',
    (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
        releaseScrollLock();
      }
    },
    { passive: true, capture: true }
  );

  // Safety-net scroll listener during active lock
  window.addEventListener(
    'scroll',
    () => {
      if (!scrollLock.internalScroll && isScrollLocked()) {
        restoreLockedScroll();
      }
    },
    { passive: true }
  );

  // Activate lock in capture phase when clicking filter rows inside .filters
  document.addEventListener(
    'click',
    (e) => {
      if (!noFilterScrollEnabled) return;
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      // Never lock on our own custom price widget or pagination
      if (target.closest('.krp-price-widget, .krp-price-results, .krp-back-to-top, .pagination')) return;

      const filterHit = target.closest(
        '.filters__filter-row, .filters__filter-row__checkbox, .filters__filter-row__description, .filters__more, .filters__show-more, .filters__filter-more'
      );
      if (filterHit) {
        activateScrollLock(4500);
      }
    },
    true
  );

  // --- Catalog Query / Backend Context Extraction ---
  function safeParseUrl(rawUrl) {
    try {
      return new URL(rawUrl, window.location.origin);
    } catch {
      return null;
    }
  }

  function detectCityCode() {
    if (catalogCtx.city && /^\d+$/.test(catalogCtx.city)) {
      return catalogCtx.city;
    }
    try {
      const urlCity = new URLSearchParams(window.location.search).get('c');
      if (urlCity && /^\d+$/.test(urlCity)) return urlCity;
    } catch {
      // ignore
    }
    try {
      const pairs = (document.cookie || '').split(';');
      for (const pair of pairs) {
        const idx = pair.indexOf('=');
        if (idx === -1) continue;
        const k = pair.slice(0, idx).trim();
        if (k === 'kaspi.storefront.cookie.city') {
          const v = decodeURIComponent(pair.slice(idx + 1).trim());
          if (/^\d+$/.test(v)) return v;
        }
      }
    } catch {
      // ignore
    }
    return '750000000';
  }

  function captureCatalogParamsFromUrl(rawUrl) {
    const parsed = safeParseUrl(rawUrl);
    if (!parsed) return;
    const sp = parsed.searchParams;
    const q = sp.get('q');
    const text = sp.get('text');
    const sort = sp.get('sort');
    const reqId = sp.get('requestId');
    const c = sp.get('c');
    const ui = sp.get('ui');
    const i = sp.get('i');

    if (q) catalogCtx.q = q;
    if (text !== null) catalogCtx.text = text;
    if (sort) catalogCtx.sort = sort;
    if (reqId) catalogCtx.requestId = reqId;
    if (c && /^\d+$/.test(c)) catalogCtx.city = c;
    if (ui) catalogCtx.ui = ui;
    if (i) catalogCtx.i = i;
    catalogCtx.lastApiUrl = parsed.href;
  }

  function extractFromBackendObject() {
    const result = { q: '', requestId: '', categoryCode: '', zone: '', cityId: '', total: null, pages: null };
    const root = window.BACKEND;
    if (!root || typeof root !== 'object') return result;

    const visited = new Set();
    const queue = [{ obj: root, depth: 0 }];
    let steps = 0;

    while (queue.length && steps < 400) {
      steps += 1;
      const { obj, depth } = queue.shift();
      if (!obj || typeof obj !== 'object' || visited.has(obj)) continue;
      visited.add(obj);

      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string') {
          if (!result.q && (v.includes(':category:') || v.includes(':availableInZones:')) && v.length < 600) {
            result.q = v;
          }
          if (!result.requestId && (k === 'requestId' || k === 'request_id') && /^[a-f0-9-]{16,64}$/i.test(v)) {
            result.requestId = v;
          }
          if (!result.categoryCode && (k === 'categoryCode' || k === 'category_code') && v && v.length < 120) {
            result.categoryCode = v;
          }
          if (!result.zone && (k === 'zoneId' || k === 'zone') && /^Magnum_ZONE/i.test(v)) {
            result.zone = v;
          }
          if (!result.cityId && (k === 'cityId' || k === 'cityCode') && /^\d{6,12}$/.test(v)) {
            result.cityId = v;
          }
        } else if (typeof v === 'number') {
          if (result.total === null && (k === 'total' || k === 'totalCount') && v >= 0) {
            result.total = v;
          }
          if (result.pages === null && (k === 'pages' || k === 'totalPages') && v > 0 && v <= 100) {
            result.pages = v;
          }
        } else if (v && typeof v === 'object' && depth < 5) {
          queue.push({ obj: v, depth: depth + 1 });
        }
      }
    }

    if (!result.q && result.categoryCode) {
      const zonePart = result.zone ? `:availableInZones:${result.zone}` : ':availableInZones:Magnum_ZONE1';
      result.q = `${zonePart}:category:${result.categoryCode}`;
    }
    return result;
  }

  function extractFromScriptsFallback() {
    const out = { q: '', requestId: '' };
    try {
      const scripts = document.scripts || [];
      for (let i = 0; i < scripts.length; i++) {
        const txt = scripts[i].textContent || '';
        if (txt.length < 40 || txt.length > 500000) continue;
        if (!out.q) {
          const m = txt.match(/["'](:availableInZones:[^"'\\]{2,300})["']/);
          if (m) out.q = m[1];
        }
        if (!out.q) {
          const m2 = txt.match(/["'](:category:[^"'\\]{2,200})["']/);
          if (m2) out.q = `:availableInZones:Magnum_ZONE1${m2[1]}`;
        }
        if (!out.requestId) {
          const mr = txt.match(/["']requestId["']\s*:\s*["']([a-f0-9-]{16,64})["']/i);
          if (mr) out.requestId = mr[1];
        }
        if (out.q && out.requestId) break;
      }
    } catch {
      // ignore
    }
    return out;
  }

  function resolveCurrentCatalogMeta() {
    const urlParams = new URLSearchParams(window.location.search);
    const backend = extractFromBackendObject();
    const scripts = (!backend.q || !backend.requestId) ? extractFromScriptsFallback() : { q: '', requestId: '' };

    const q = urlParams.get('q') || catalogCtx.q || backend.q || scripts.q || '';
    const text = urlParams.has('text') ? (urlParams.get('text') || '') : (catalogCtx.text || '');
    const sort = urlParams.get('sort') || catalogCtx.sort || 'relevance';
    const requestId = catalogCtx.requestId || backend.requestId || scripts.requestId || '';
    const city = (catalogCtx.city && /^\d+$/.test(catalogCtx.city))
      ? catalogCtx.city
      : (backend.cityId || detectCityCode());

    return {
      q,
      text,
      sort,
      requestId,
      city,
      ui: catalogCtx.ui || 'd',
      i: catalogCtx.i || '-1',
      total: backend.total,
      pages: backend.pages,
    };
  }

  // --- Hook XHR & fetch for Catalog API Observation ---
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (typeof name === 'string' && name.toLowerCase() === 'x-ks-city' && value) {
        catalogCtx.city = String(value);
      }
    } catch {
      // ignore
    }
    return origXhrSetRequestHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      this.__krpCatUrl = typeof url === 'string' ? url : String(url || '');
    } catch {
      this.__krpCatUrl = '';
    }
    return origXhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    try {
      const targetUrl = this.__krpCatUrl;
      if (targetUrl && (PL_FILTERS_RE.test(targetUrl) || PL_RESULTS_RE.test(targetUrl))) {
        captureCatalogParamsFromUrl(targetUrl);
        // Keep scroll locked across even slow Kaspi filter API responses
        if (scrollLock.active) {
          extendScrollLock(8000);
        }
        this.addEventListener('loadend', () => {
          // After XHR finishes, hold lock for 1.2s to catch delayed Mithril/jQuery scroll-to-top
          if (scrollLock.active) {
            scrollLock.expiresAt = Date.now() + 1200;
          }
          postToIso('CATALOG_API_ACTIVITY', {
            kind: PL_FILTERS_RE.test(targetUrl) ? 'filters' : 'results',
            url: targetUrl,
            meta: resolveCurrentCatalogMeta(),
          });
        });
      }
    } catch {
      // ignore
    }
    return origXhrSend.apply(this, arguments);
  };

  if (origFetch) {
    window.fetch = function (input, init) {
      const rawUrl = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : '');
      if (rawUrl && (PL_FILTERS_RE.test(rawUrl) || PL_RESULTS_RE.test(rawUrl))) {
        captureCatalogParamsFromUrl(rawUrl);
      }
      const p = origFetch(input, init);
      if (rawUrl && (PL_FILTERS_RE.test(rawUrl) || PL_RESULTS_RE.test(rawUrl))) {
        p.finally(() => {
          if (scrollLock.active) extendScrollLock(750);
          postToIso('CATALOG_API_ACTIVITY', {
            kind: PL_FILTERS_RE.test(rawUrl) ? 'filters' : 'results',
            url: rawUrl,
            meta: resolveCurrentCatalogMeta(),
          });
        }).catch(() => {});
      }
      return p;
    };
  }

  // --- Hook History pushState / replaceState / popstate for SPA Navigation Detection ---
  function notifyUrlChanged() {
    postToIso('CATALOG_URL_CHANGED', {
      href: window.location.href,
      meta: resolveCurrentCatalogMeta(),
    });
  }

  if (origPushState) {
    history.pushState = function (...args) {
      const res = origPushState(...args);
      notifyUrlChanged();
      return res;
    };
  }
  if (origReplaceState) {
    history.replaceState = function (...args) {
      const res = origReplaceState(...args);
      notifyUrlChanged();
      return res;
    };
  }
  window.addEventListener('popstate', notifyUrlChanged);

  // --- In-Page XHR Fetcher for /yml/product-view/pl/results (Exact Mithril Contract) ---
  function generateFallbackRequestId() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID().replace(/-/g, '');
      }
    } catch {
      // ignore
    }
    let hex = '';
    for (let i = 0; i < 32; i++) {
      hex += Math.floor(Math.random() * 16).toString(16);
    }
    return hex;
  }

  function buildCatalogResultsUrl({ page = 0, q = '', text = '', sort = 'relevance', requestId = '', city = '750000000', ui = 'd', i = '-1' }) {
    const effectiveReqId = requestId || generateFallbackRequestId();
    const parts = [
      `page=${encodeURIComponent(String(page))}`,
      q ? `q=${encodeURIComponent(q)}` : 'q',
      text ? `text=${encodeURIComponent(text)}` : 'text',
      `sort=${encodeURIComponent(sort || 'relevance')}`,
      'qs',
      `requestId=${encodeURIComponent(effectiveReqId)}`,
      `ui=${encodeURIComponent(ui || 'd')}`,
      `i=${encodeURIComponent(i || '-1')}`,
      `c=${encodeURIComponent(city || '750000000')}`,
    ];
    return `${window.location.origin}/yml/product-view/pl/results?${parts.join('&')}`;
  }

  function fetchCatalogPageInternal(params) {
    return new Promise((resolve) => {
      try {
        const meta = resolveCurrentCatalogMeta();
        const city = params.city || meta.city || '750000000';
        const url = buildCatalogResultsUrl({
          page: params.page || 0,
          q: params.q !== undefined ? params.q : meta.q,
          text: params.text !== undefined ? params.text : meta.text,
          sort: params.sort || meta.sort || 'relevance',
          requestId: params.requestId !== undefined ? params.requestId : meta.requestId,
          city,
          ui: meta.ui,
          i: meta.i,
        });

        const xhr = new XMLHttpRequest();
        origXhrOpen.call(xhr, 'GET', url, true);
        origXhrSetRequestHeader.call(xhr, 'Accept', 'application/json, text/*');
        if (city) {
          origXhrSetRequestHeader.call(xhr, 'X-KS-City', city);
        }

        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const json = JSON.parse(xhr.responseText);
              const items = Array.isArray(json?.data) ? json.data : [];
              resolve({ ok: true, status: xhr.status, items, url });
            } catch (err) {
              resolve({ ok: false, status: xhr.status, error: String(err), url });
            }
          } else {
            resolve({ ok: false, status: xhr.status, error: `HTTP ${xhr.status}`, url });
          }
        };

        xhr.onerror = function () {
          resolve({ ok: false, status: 0, error: 'Network error', url });
        };

        origXhrSend.call(xhr, null);
      } catch (err) {
        resolve({ ok: false, status: 0, error: String(err) });
      }
    });
  }

  // --- Bridge with ISOLATED content script ---
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== MSG_SOURCE_ISO) return;

    if (msg.type === 'SYNC_CATALOG_SETTINGS') {
      if (typeof msg.noFilterScroll === 'boolean') {
        noFilterScrollEnabled = msg.noFilterScroll;
        if (!noFilterScrollEnabled) releaseScrollLock();
      }
      return;
    }

    if (msg.type === 'RELEASE_SCROLL_LOCK') {
      releaseScrollLock();
      return;
    }

    if (msg.type === 'SMOOTH_SCROLL_TO') {
      releaseScrollLock();
      if (origScrollTo) {
        scrollLock.internalScroll = true;
        try {
          origScrollTo({ top: Number(msg.top) || 0, behavior: 'smooth' });
        } finally {
          scrollLock.internalScroll = false;
        }
      }
      return;
    }

    if (msg.type === 'GET_CATALOG_META') {
      postToIso('CATALOG_META_RESULT', {
        reqId: msg.reqId,
        meta: resolveCurrentCatalogMeta(),
      });
      return;
    }

    if (msg.type === 'FETCH_CATALOG_PAGE') {
      const result = await fetchCatalogPageInternal(msg.params || {});
      postToIso('FETCH_CATALOG_PAGE_RESULT', {
        reqId: msg.reqId,
        ...result,
      });
    }
  });
})();
