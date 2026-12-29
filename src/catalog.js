/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  if (window.__KRP_CATALOG_ISO_INSTALLED__) {
    return;
  }
  window.__KRP_CATALOG_ISO_INSTALLED__ = true;

  const KRP_CATALOG_ORIGIN = Object.freeze({
    author: String.fromCharCode(110, 101, 100, 111, 115, 116, 117, 112, 101, 110),
    threads: String.fromCharCode(64, 116, 104, 101, 95, 110, 101, 100, 111, 115, 116, 117, 112),
  });

  const MSG_SOURCE_MAIN = 'krp-catalog-main';
  const MSG_SOURCE_ISO = 'krp-catalog-iso';
  const LS_SETTINGS_KEY = 'krp_catalog_settings_v1';
  const SS_MANUAL_SORT_KEY = 'krp_manual_sort_page_v1';
  const SS_REDIRECT_GUARD_KEY = 'krp_sort_redirect_guard_v1';
  const SS_PRICE_STATE_KEY = 'krp_custom_price_state_v1';
  const PRICE_HISTORY_KEY = 'krp_price_history_v1';
  const MAX_TRACKED_PRODUCTS = 1000;
  const MAX_PRICE_POINTS = 60;
  const PRICE_SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h

  const MAX_KASPI_PAGES = 42; // Verified Kaspi pagination cap (pages 0..41, 24 items/page)
  const TARGET_BATCH_ITEMS = 24;
  const MAX_SCAN_PAGES_PER_BATCH = 10;

  const VALID_SORTS = ['relevance', 'rating', 'price-asc', 'price-desc', 'created-desc'];
  const SORT_LABELS = {
    relevance: 'Популярные',
    rating: 'Высокий рейтинг',
    'price-asc': 'Сначала дешёвые',
    'price-desc': 'Сначала дорогие',
    'created-desc': 'Новинки',
  };

  const DEFAULT_SETTINGS = {
    customPriceFilter: true,
    noFilterScroll: true,
    defaultSort: 'none', // 'none' | 'remember' | 'rating' | 'price-asc' | 'price-desc' | 'created-desc'
    lastChosenSort: 'rating',
    catalogTools: true,
    productTools: true,
  };

  let settings = { ...DEFAULT_SETTINGS };

  // Load cached settings synchronously at document_start for zero-flicker default sort
  try {
    const cached = JSON.parse(localStorage.getItem(LS_SETTINGS_KEY) || 'null');
    if (cached && typeof cached === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...cached };
    }
  } catch {
    // ignore
  }

  function cacheSettingsLocally() {
    try {
      localStorage.setItem(
        LS_SETTINGS_KEY,
        JSON.stringify({
          customPriceFilter: settings.customPriceFilter,
          noFilterScroll: settings.noFilterScroll,
          defaultSort: settings.defaultSort,
          lastChosenSort: settings.lastChosenSort,
          catalogTools: settings.catalogTools,
          productTools: settings.productTools,
        })
      );
    } catch {
      // ignore
    }
  }

  function getCatalogPageKey(href = window.location.href) {
    try {
      const u = new URL(href);
      const text = (u.searchParams.get('text') || '').trim().toLowerCase();
      return `${u.pathname.replace(/\/+$/, '')}|${text}`;
    } catch {
      return window.location.pathname;
    }
  }

  function getTargetDefaultSort() {
    if (settings.defaultSort === 'none') return null;
    if (settings.defaultSort === 'remember') {
      return VALID_SORTS.includes(settings.lastChosenSort) && settings.lastChosenSort !== 'relevance'
        ? settings.lastChosenSort
        : null;
    }
    return VALID_SORTS.includes(settings.defaultSort) && settings.defaultSort !== 'relevance'
      ? settings.defaultSort
      : null;
  }

  function hasManualSortForCurrentPage() {
    try {
      return sessionStorage.getItem(SS_MANUAL_SORT_KEY) === getCatalogPageKey();
    } catch {
      return false;
    }
  }

  function markManualSortForCurrentPage() {
    try {
      sessionStorage.setItem(SS_MANUAL_SORT_KEY, getCatalogPageKey());
    } catch {
      // ignore
    }
  }

  // --- Synchronous Zero-Flicker Default Sort Redirect at document_start ---
  (function tryEarlySortRedirect() {
    const targetSort = getTargetDefaultSort();
    if (!targetSort || hasManualSortForCurrentPage()) return;

    try {
      const url = new URL(window.location.href);
      const curSort = url.searchParams.get('sort');
      // Only override default ("relevance") or missing sort — never override explicit user links like ?sort=price-asc
      if (curSort && curSort !== 'relevance') return;

      // Loop protection: do not redirect twice for the exact same URL within 5 seconds
      const guardRaw = sessionStorage.getItem(SS_REDIRECT_GUARD_KEY);
      if (guardRaw) {
        const guard = JSON.parse(guardRaw);
        if (guard && guard.from === url.href && Date.now() - guard.at < 5000) {
          return;
        }
      }

      sessionStorage.setItem(
        SS_REDIRECT_GUARD_KEY,
        JSON.stringify({ from: url.href, at: Date.now() })
      );
      url.searchParams.set('sort', targetSort);
      window.location.replace(url.toString());
    } catch {
      // ignore
    }
  })();

  // --- Bridge Helpers to MAIN world (src/catalog-main.js) ---
  let bridgeSeq = 0;
  const pendingBridge = new Map();

  function postToMain(type, payload = {}) {
    try {
      window.postMessage({ source: MSG_SOURCE_ISO, type, ...payload }, window.location.origin);
    } catch {
      // ignore
    }
  }

  function requestMain(type, payload = {}, timeoutMs = 12000) {
    return new Promise((resolve) => {
      const reqId = `krp_cat_${Date.now()}_${++bridgeSeq}`;
      const timer = setTimeout(() => {
        pendingBridge.delete(reqId);
        resolve({ ok: false, error: 'Timeout' });
      }, timeoutMs);

      pendingBridge.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });

      postToMain(type, { reqId, ...payload });
    });
  }

  function syncSettingsToMain() {
    postToMain('SYNC_CATALOG_SETTINGS', {
      noFilterScroll: Boolean(settings.noFilterScroll),
    });
  }

  // --- Utility Helpers ---
  function parsePriceInput(raw) {
    const digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return null;
    const num = Number(digits);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }

  function formatNumberSpaced(num) {
    if (num === null || num === undefined || !Number.isFinite(num)) return '';
    return Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  }

  function formatTenge(num) {
    return `${formatNumberSpaced(num)}\u00A0₸`;
  }

  function pluralReviews(count) {
    const n = Math.abs(Math.floor(Number(count) || 0));
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return `${n} отзывов`;
    if (mod10 === 1) return `${n} отзыв`;
    if (mod10 >= 2 && mod10 <= 4) return `${n} отзыва`;
    return `${n} отзывов`;
  }

  function isTrustedKaspiImageUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return false;
    try {
      const parsed = new URL(url, window.location.origin);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return (
        host === 'kaspi.kz' ||
        host.endsWith('.kaspi.kz') ||
        host === 'cdn-kaspi.kz' ||
        host.endsWith('.cdn-kaspi.kz')
      );
    } catch {
      return false;
    }
  }

  function normalizeShopLink(link) {
    if (!link) return '#';
    if (/^https?:\/\//i.test(link)) {
      try {
        const parsed = new URL(link);
        const host = parsed.hostname.toLowerCase();
        if (parsed.protocol === 'https:' && (host === 'kaspi.kz' || host.endsWith('.kaspi.kz'))) {
          return parsed.href;
        }
        return '#';
      } catch {
        return '#';
      }
    }
    if (link.startsWith('/shop/')) return link;
    if (link.startsWith('/p/')) return `/shop${link}`;
    return `/shop/${link.replace(/^\/+/, '')}`;
  }

  function stripPriceFacets(q) {
    if (!q) return '';
    return q.replace(/:price:[^:]*/g, '');
  }

  function getItemEffectivePrice(item) {
    const sale = Number(item?.unitSalePrice);
    if (Number.isFinite(sale) && sale > 0) return sale;
    const unit = Number(item?.unitPrice);
    return Number.isFinite(unit) ? unit : NaN;
  }

  function parseDomCardPrice(card) {
    const el = card.querySelector('.item-card__debet .item-card__prices-price') ||
      card.querySelector('.item-card__prices-price');
    if (!el) return NaN;
    const digits = (el.textContent || '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : NaN;
  }

  // --- Feature 1 UI: Subtle Floating Toast when Filter Auto-Scroll Was Blocked ---
  let jumpPillEl = null;
  let jumpPillTimer = null;

  function showScrollBlockedToast() {
    if (!settings.noFilterScroll || !document.body) return;
    if (!jumpPillEl) {
      jumpPillEl = document.createElement('div');
      jumpPillEl.className = 'krp-jump-toast';
      const label = document.createElement('span');
      label.className = 'krp-jump-toast__text';
      label.textContent = '✓ Фильтр применён';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'krp-jump-toast__btn';
      btn.textContent = 'К товарам ↑';
      btn.addEventListener('click', () => {
        hideScrollBlockedToast();
        const anchor = document.getElementById('scroll-to') || document.querySelector('.search-result');
        const targetTop = anchor
          ? Math.max(0, anchor.getBoundingClientRect().top + window.scrollY - 12)
          : 0;
        postToMain('SMOOTH_SCROLL_TO', { top: targetTop });
      });
      jumpPillEl.appendChild(label);
      jumpPillEl.appendChild(btn);
      document.body.appendChild(jumpPillEl);
    }

    jumpPillEl.classList.add('is-visible');
    clearTimeout(jumpPillTimer);
    jumpPillTimer = setTimeout(hideScrollBlockedToast, 3800);
  }

  function hideScrollBlockedToast() {
    clearTimeout(jumpPillTimer);
    if (jumpPillEl) {
      jumpPillEl.classList.remove('is-visible');
    }
  }

  // --- Subtle Generic Toast (e.g. Sort Pinned) ---
  let infoToastEl = null;
  let infoToastTimer = null;
  function showMiniToast(text) {
    if (!document.body) return;
    if (!infoToastEl) {
      infoToastEl = document.createElement('div');
      infoToastEl.className = 'krp-mini-toast';
      document.body.appendChild(infoToastEl);
    }
    infoToastEl.textContent = text;
    infoToastEl.classList.add('is-visible');
    clearTimeout(infoToastTimer);
    infoToastTimer = setTimeout(() => {
      if (infoToastEl) infoToastEl.classList.remove('is-visible');
    }, 2400);
  }

  // --- Feature 2: Default Catalog Sort + One-Click Pin Button ---
  let isProgrammaticSortClick = false;
  let lastAutoSortedPageKey = '';

  function getActiveSortId() {
    try {
      const spSort = new URLSearchParams(window.location.search).get('sort');
      if (spSort && VALID_SORTS.includes(spSort)) return spSort;
    } catch {
      // ignore
    }
    const titleEl = document.querySelector('.search-result__sorting .select__title');
    const txt = (titleEl?.textContent || '').trim().toLowerCase();
    if (txt.includes('рейтинг')) return 'rating';
    if (txt.includes('дешев') || txt.includes('дешёв')) return 'price-asc';
    if (txt.includes('дорог')) return 'price-desc';
    if (txt.includes('новинк')) return 'created-desc';
    return 'relevance';
  }

  function selectSortViaDom(targetSort) {
    const sorting = document.querySelector('.search-result__sorting');
    if (!sorting) return false;

    const selectTitle = sorting.querySelector('.select__title');
    if (!selectTitle) return false;

    const clickOption = () => {
      const opt = sorting.querySelector(`.select__list-item[data-id="${targetSort}"]`) ||
        document.querySelector(`.search-result__sorting .select__list-item[data-id="${targetSort}"]`);
      if (!opt) return false;
      isProgrammaticSortClick = true;
      try {
        opt.click();
      } finally {
        setTimeout(() => {
          isProgrammaticSortClick = false;
        }, 60);
      }
      return true;
    };

    if (clickOption()) return true;

    isProgrammaticSortClick = true;
    try {
      selectTitle.click();
    } finally {
      setTimeout(() => {
        isProgrammaticSortClick = false;
      }, 60);
    }

    setTimeout(() => {
      if (!clickOption()) {
        // Fallback: direct URL replacement if dropdown did not open
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('sort', targetSort);
          window.location.replace(url.toString());
        } catch {
          // ignore
        }
      }
    }, 50);

    return true;
  }

  function applyDefaultSortIfNeeded() {
    const targetSort = getTargetDefaultSort();
    if (!targetSort) return;

    const pageKey = getCatalogPageKey();
    if (hasManualSortForCurrentPage() || lastAutoSortedPageKey === pageKey) return;

    const active = getActiveSortId();
    if (active === targetSort || active !== 'relevance') {
      lastAutoSortedPageKey = pageKey;
      return;
    }

    lastAutoSortedPageKey = pageKey;
    selectSortViaDom(targetSort);
  }

  function updateSortPinButton() {
    const btn = document.querySelector('.krp-sort-pin');
    if (!btn) return;
    const active = getActiveSortId();
    const isPinnedExact = settings.defaultSort === active && active !== 'relevance';
    const isRememberActive = settings.defaultSort === 'remember';
    const pinned = isPinnedExact || (isRememberActive && settings.lastChosenSort === active && active !== 'relevance');

    btn.classList.toggle('is-pinned', pinned || isRememberActive);
    if (isPinnedExact) {
      btn.textContent = '📌 Закреплено';
      btn.title = `«${SORT_LABELS[active] || active}» открывается по умолчанию. Нажмите, чтобы открепить.`;
    } else if (isRememberActive) {
      btn.textContent = '📌 Авто';
      btn.title = 'Запоминается последняя выбранная сортировка. Нажмите, чтобы отключить.';
    } else {
      btn.textContent = '📌';
      btn.title = active === 'relevance'
        ? 'Включить запоминание выбранной сортировки по умолчанию'
        : `Закрепить «${SORT_LABELS[active] || active}» сортировкой по умолчанию`;
    }
  }

  function ensureSortPinButton() {
    const sorting = document.querySelector('.search-result__sorting');
    if (!sorting) return;

    sorting.classList.add('krp-sorting-wrap');
    let btn = sorting.querySelector('.krp-sort-pin');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'krp-sort-pin';
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const active = getActiveSortId();
        const alreadyPinned =
          (settings.defaultSort === active && active !== 'relevance') ||
          settings.defaultSort === 'remember';

        if (alreadyPinned) {
          settings.defaultSort = 'none';
          saveCatalogSetting({ defaultSort: 'none' });
          showMiniToast('Сортировка по умолчанию отключена');
        } else if (active === 'relevance') {
          settings.defaultSort = 'remember';
          saveCatalogSetting({ defaultSort: 'remember' });
          showMiniToast('Режим: запоминать последнюю сортировку');
        } else {
          settings.defaultSort = active;
          settings.lastChosenSort = active;
          saveCatalogSetting({ defaultSort: active, lastChosenSort: active });
          showMiniToast(`По умолчанию: «${SORT_LABELS[active] || active}»`);
        }
        updateSortPinButton();
      });
      sorting.appendChild(btn);
    }
    updateSortPinButton();
  }

  function saveCatalogSetting(partial) {
    settings = { ...settings, ...partial };
    cacheSettingsLocally();
    syncSettingsToMain();
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.set(partial);
    }
  }

  // Track real manual user clicks on sorting options
  document.addEventListener(
    'click',
    (e) => {
      if (isProgrammaticSortClick) return;
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const sortItem = target.closest('.search-result__sorting .select__list-item[data-id]');
      if (!sortItem) return;

      const chosen = sortItem.getAttribute('data-id');
      if (!chosen || !VALID_SORTS.includes(chosen)) return;

      markManualSortForCurrentPage();
      if (settings.defaultSort === 'remember') {
        settings.lastChosenSort = chosen;
        saveCatalogSetting({ lastChosenSort: chosen });
      }
      setTimeout(updateSortPinButton, 60);
    },
    true
  );

  // --- Feature 3: Custom Price Range Filter ("От — До") ---
  const priceState = {
    active: false,
    min: null,
    max: null,
    inputMinText: '',
    inputMaxText: '',
    scanning: false,
    exhausted: false,
    fallbackDomMode: false,
    items: [],
    seenIds: new Set(),
    scannedPages: 0,
    nextPage: 0,
    pageCache: new Map(),
    runId: 0,
    lastBaseSignature: '',
    appliedSortOverride: null,
    errorText: '',
  };

  function findPriceFilterBlock() {
    const blocks = document.querySelectorAll('.filters__filter');
    for (const block of blocks) {
      const title = block.querySelector('.filters__filter-title');
      const txt = (title?.textContent || '').trim();
      if (/^(Цена|Бағасы|Баға|Price)(?:\s*,?\s*[₸т])?$/i.test(txt)) {
        return block;
      }
    }
    return null;
  }

  function parseSidebarPriceBuckets(priceBlock) {
    if (!priceBlock) return [];
    const rows = priceBlock.querySelectorAll('.filters__filter-row__description-label');
    const buckets = [];
    for (const row of rows) {
      const label = (row.textContent || '').trim();
      if (!label) continue;
      // Extract numeric tokens allowing spaces/NBSP inside numbers ("10 000", "49 999")
      const numMatches = label.match(/\d[\d\s\u00A0]*/g) || [];
      const nums = numMatches
        .map((s) => Number(s.replace(/[\s\u00A0]/g, '')))
        .filter((n) => Number.isFinite(n));
      if (nums.length >= 2) {
        buckets.push({ label, min: Math.min(nums[0], nums[1]), max: Math.max(nums[0], nums[1]) });
      } else if (nums.length === 1) {
        if (/до|дейін|under|up\s*to/i.test(label)) {
          buckets.push({ label, min: 0, max: nums[0] });
        } else if (/более|от|жоғары|астам|over|above/i.test(label)) {
          buckets.push({ label, min: nums[0], max: Infinity });
        }
      }
    }
    return buckets;
  }

  function buildNarrowedPriceQuery(baseQ, minPrice, maxPrice, buckets) {
    const cleanQ = stripPriceFacets(baseQ || '');
    if (!buckets || !buckets.length) return cleanQ;

    const effMin = minPrice !== null ? minPrice : 0;
    const effMax = maxPrice !== null ? maxPrice : Infinity;

    const overlapping = buckets.filter((b) => b.min <= effMax && b.max >= effMin);
    if (overlapping.length > 0 && overlapping.length < buckets.length) {
      const priceFacets = overlapping.map((b) => `:price:${b.label}`).join('');
      return `${cleanQ}${priceFacets}`;
    }
    return cleanQ;
  }

  function savePriceSessionState() {
    try {
      if (!priceState.active) {
        sessionStorage.removeItem(SS_PRICE_STATE_KEY);
        return;
      }
      sessionStorage.setItem(
        SS_PRICE_STATE_KEY,
        JSON.stringify({
          pageKey: getCatalogPageKey(),
          min: priceState.min,
          max: priceState.max,
          at: Date.now(),
        })
      );
    } catch {
      // ignore
    }
  }

  function loadPriceSessionStateForCurrentPage() {
    try {
      const raw = sessionStorage.getItem(SS_PRICE_STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.pageKey !== getCatalogPageKey()) return null;
      if (Date.now() - (parsed.at || 0) > 1000 * 60 * 30) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function formatRangeLabel(min, max) {
    if (min !== null && max !== null) return `${formatNumberSpaced(min)} — ${formatNumberSpaced(max)} ₸`;
    if (min !== null) return `от ${formatNumberSpaced(min)} ₸`;
    if (max !== null) return `до ${formatNumberSpaced(max)} ₸`;
    return '';
  }

  function getCurrentBaseSignature(meta) {
    const cleanQ = stripPriceFacets(meta?.q || new URLSearchParams(window.location.search).get('q') || '');
    const text = meta?.text ?? (new URLSearchParams(window.location.search).get('text') || '');
    const sort = priceState.appliedSortOverride || meta?.sort || getActiveSortId();
    return `${getCatalogPageKey()}|${cleanQ}|${text}|${sort}`;
  }

  function updateWidgetUi() {
    const widget = document.querySelector('.krp-price-widget');
    if (!widget) return;

    const minInput = widget.querySelector('.krp-price-input--min');
    const maxInput = widget.querySelector('.krp-price-input--max');
    const clearBtn = widget.querySelector('.krp-price-clear');
    const statusEl = widget.querySelector('.krp-price-widget__status');

    if (minInput && document.activeElement !== minInput) {
      minInput.value = priceState.inputMinText;
    }
    if (maxInput && document.activeElement !== maxInput) {
      maxInput.value = priceState.inputMaxText;
    }
    if (clearBtn) {
      clearBtn.hidden = !priceState.active && !priceState.inputMinText && !priceState.inputMaxText;
    }
    if (statusEl) {
      if (priceState.active) {
        statusEl.hidden = false;
        statusEl.textContent = priceState.scanning
          ? `Поиск: ${formatRangeLabel(priceState.min, priceState.max)}…`
          : `Активно: ${formatRangeLabel(priceState.min, priceState.max)}`;
      } else {
        statusEl.hidden = true;
        statusEl.textContent = '';
      }
    }
    widget.classList.toggle('is-active', priceState.active);
  }

  function ensurePriceWidget() {
    const existing = document.querySelector('.krp-price-widget');
    if (!settings.customPriceFilter) {
      if (existing) existing.remove();
      if (priceState.active) clearCustomPriceFilter();
      return;
    }

    const priceBlock = findPriceFilterBlock();
    if (!priceBlock) return;
    if (priceBlock.querySelector('.krp-price-widget')) {
      updateWidgetUi();
      return;
    }

    const widget = document.createElement('div');
    widget.className = 'krp-price-widget';

    const inputsRow = document.createElement('div');
    inputsRow.className = 'krp-price-widget__inputs';

    const minInput = document.createElement('input');
    minInput.type = 'text';
    minInput.inputMode = 'numeric';
    minInput.className = 'krp-price-input krp-price-input--min';
    minInput.placeholder = 'От ₸';
    minInput.setAttribute('aria-label', 'Цена от');
    minInput.value = priceState.inputMinText;

    const dash = document.createElement('span');
    dash.className = 'krp-price-widget__dash';
    dash.textContent = '—';

    const maxInput = document.createElement('input');
    maxInput.type = 'text';
    maxInput.inputMode = 'numeric';
    maxInput.className = 'krp-price-input krp-price-input--max';
    maxInput.placeholder = 'До ₸';
    maxInput.setAttribute('aria-label', 'Цена до');
    maxInput.value = priceState.inputMaxText;

    inputsRow.appendChild(minInput);
    inputsRow.appendChild(dash);
    inputsRow.appendChild(maxInput);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'krp-price-widget__actions';

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'krp-price-apply';
    applyBtn.textContent = 'Применить';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'krp-price-clear';
    clearBtn.textContent = '✕';
    clearBtn.title = 'Сбросить свой диапазон цены';
    clearBtn.hidden = !priceState.active && !priceState.inputMinText && !priceState.inputMaxText;

    actionsRow.appendChild(applyBtn);
    actionsRow.appendChild(clearBtn);

    const statusEl = document.createElement('div');
    statusEl.className = 'krp-price-widget__status';
    statusEl.hidden = true;

    widget.appendChild(inputsRow);
    widget.appendChild(actionsRow);
    widget.appendChild(statusEl);

    const onInputChange = () => {
      priceState.inputMinText = minInput.value;
      priceState.inputMaxText = maxInput.value;
      clearBtn.hidden = !priceState.active && !minInput.value.trim() && !maxInput.value.trim();
    };

    const triggerApply = () => {
      let minVal = parsePriceInput(minInput.value);
      let maxVal = parsePriceInput(maxInput.value);
      if (minVal === null && maxVal === null) {
        clearCustomPriceFilter();
        return;
      }
      if (minVal !== null && maxVal !== null && minVal > maxVal) {
        const tmp = minVal;
        minVal = maxVal;
        maxVal = tmp;
      }
      priceState.inputMinText = minVal !== null ? formatNumberSpaced(minVal) : '';
      priceState.inputMaxText = maxVal !== null ? formatNumberSpaced(maxVal) : '';
      minInput.value = priceState.inputMinText;
      maxInput.value = priceState.inputMaxText;
      priceState.appliedSortOverride = null;
      startCustomPriceFilter(minVal, maxVal);
    };

    minInput.addEventListener('input', onInputChange);
    maxInput.addEventListener('input', onInputChange);
    minInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerApply();
      }
    });
    maxInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerApply();
      }
    });
    applyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerApply();
    });
    clearBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearCustomPriceFilter();
    });

    const titleEl = priceBlock.querySelector('.filters__filter-title');
    if (titleEl && titleEl.nextSibling) {
      priceBlock.insertBefore(widget, titleEl.nextSibling);
    } else {
      priceBlock.appendChild(widget);
    }
    updateWidgetUi();
  }

  // --- Render Authentic Native-Styled Product Cards for Custom Price Results ---
  function createProductCardEl(item) {
    const card = document.createElement('div');
    card.className = 'item-card krp-price-card';

    const productUrl = normalizeShopLink(item.shopLink || '');
    const priceVal = getItemEffectivePrice(item);

    // Image + promo stickers wrapper
    const imgLink = document.createElement('a');
    imgLink.className = 'item-card__image-wrapper';
    imgLink.href = productUrl;

    if (Array.isArray(item.promo) && item.promo.length) {
      const stickersWrap = document.createElement('div');
      stickersWrap.className = 'krp-price-card__stickers';
      for (const p of item.promo.slice(0, 2)) {
        const src = [p?.img?.medium?.src, p?.img?.small?.src].find(isTrustedKaspiImageUrl);
        if (!src) continue;
        const badgeImg = document.createElement('img');
        badgeImg.src = src;
        badgeImg.alt = p?.img?.alt || p?.type || '';
        badgeImg.className = 'krp-price-card__sticker-img';
        badgeImg.loading = 'lazy';
        stickersWrap.appendChild(badgeImg);
      }
      if (stickersWrap.childNodes.length) {
        imgLink.appendChild(stickersWrap);
      }
    }

    const previewSrc = [
      item?.previewImages?.[0]?.medium,
      item?.previewImages?.[0]?.small,
      item?.previewImages?.[0]?.large,
    ].find(isTrustedKaspiImageUrl) || '';
    if (previewSrc) {
      const img = document.createElement('img');
      img.className = 'item-card__image';
      img.src = previewSrc;
      img.alt = item.title || '';
      img.loading = 'lazy';
      imgLink.appendChild(img);
    }
    card.appendChild(imgLink);

    // Info container
    const info = document.createElement('div');
    info.className = 'item-card__info';

    const nameWrap = document.createElement('div');
    nameWrap.className = 'item-card__name';
    const nameLink = document.createElement('a');
    nameLink.className = 'item-card__name-link';
    nameLink.href = productUrl;
    nameLink.textContent = item.title || 'Товар';
    nameWrap.appendChild(nameLink);
    info.appendChild(nameWrap);

    // Rating row + quick "📷 Фото" button
    const ratingRow = document.createElement('div');
    ratingRow.className = 'item-card__rating krp-rating-row';

    if (typeof item.rating === 'number' && item.rating > 0) {
      const ratingVal = document.createElement('span');
      ratingVal.className = 'item-card__rating-value';
      ratingVal.textContent = item.rating.toFixed(1);
      ratingRow.appendChild(ratingVal);

      const star = document.createElement('span');
      star.className = 'krp-price-card__star';
      star.textContent = '★';
      ratingRow.appendChild(star);
    }

    if (typeof item.reviewsQuantity === 'number' && item.reviewsQuantity > 0) {
      const revCountLink = document.createElement('a');
      revCountLink.className = 'krp-price-card__reviews-count';
      revCountLink.href = normalizeShopLink(item.reviewsLink || productUrl);
      revCountLink.textContent = `(${pluralReviews(item.reviewsQuantity)})`;
      ratingRow.appendChild(revCountLink);
    }

    if (settings.catalogTools && productUrl !== '#') {
      try {
        const revUrl = new URL(productUrl, window.location.origin);
        revUrl.hash = 'krp-open-reviews';
        const quickBtn = document.createElement('a');
        quickBtn.className = 'krp-catalog-quick__btn';
        quickBtn.href = revUrl.href;
        quickBtn.textContent = '📷 Фото';
        quickBtn.title = 'Открыть сразу отзывы с фото этого товара';
        ratingRow.appendChild(quickBtn);
      } catch {
        // ignore
      }
    }
    info.appendChild(ratingRow);

    // Prices row (Цена + В рассрочку)
    const prices = document.createElement('div');
    prices.className = 'item-card__prices';

    const debet = document.createElement('div');
    debet.className = 'item-card__debet';
    const priceTitle = document.createElement('span');
    priceTitle.className = 'item-card__prices-title';
    priceTitle.textContent = 'Цена';
    const priceSpan = document.createElement('span');
    priceSpan.className = 'item-card__prices-price';
    priceSpan.textContent = item.priceFormatted || (Number.isFinite(priceVal) ? formatTenge(priceVal) : '');
    debet.appendChild(priceTitle);
    debet.appendChild(priceSpan);
    prices.appendChild(debet);

    const monthlyText = item?.monthlyInstallment?.formattedPerMonth;
    const monthlyCount = item?.monthlyInstallment?.id;
    if (monthlyText) {
      const inst = document.createElement('div');
      inst.className = 'item-card__instalment';
      const instTitle = document.createElement('div');
      instTitle.className = 'item-card__prices-title';
      instTitle.textContent = 'В рассрочку';
      const instValWrap = document.createElement('div');
      instValWrap.className = 'krp-price-card__inst-row';
      const instPrice = document.createElement('span');
      instPrice.className = 'item-card__prices-price';
      instPrice.textContent = monthlyText;
      instValWrap.appendChild(instPrice);
      if (monthlyCount) {
        const mult = document.createElement('span');
        mult.className = 'item-card__add-info';
        mult.textContent = ` x${monthlyCount}`;
        instValWrap.appendChild(mult);
      }
      inst.appendChild(instTitle);
      inst.appendChild(instValWrap);
      prices.appendChild(inst);
    }

    info.appendChild(prices);
    card.appendChild(info);
    return card;
  }

  function ensureResultsContainer() {
    const searchResult = document.querySelector('.search-result');
    const nativeGrid = document.querySelector('.item-cards-grid');
    if (!nativeGrid || !nativeGrid.parentNode) return null;

    let wrap = document.querySelector('.krp-price-results');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'krp-price-results';
      nativeGrid.parentNode.insertBefore(wrap, nativeGrid);
    }
    if (searchResult) {
      searchResult.classList.toggle('krp-price-filter-active', priceState.active && !priceState.fallbackDomMode);
    }
    return wrap;
  }

  function applyDomFallbackFiltering(minVal, maxVal) {
    const cards = Array.from(document.querySelectorAll('.item-cards-grid .item-card'));
    let matched = 0;
    for (const card of cards) {
      const p = parseDomCardPrice(card);
      const ok =
        Number.isFinite(p) &&
        (minVal === null || p >= minVal) &&
        (maxVal === null || p <= maxVal);
      card.classList.toggle('krp-price-hidden', !ok);
      if (ok) matched += 1;
    }
    return { matched, total: cards.length };
  }

  function clearDomFallbackFiltering() {
    document.querySelectorAll('.item-card.krp-price-hidden').forEach((el) => {
      el.classList.remove('krp-price-hidden');
    });
  }

  function renderPriceResultsView() {
    const searchResult = document.querySelector('.search-result');
    if (!priceState.active) {
      if (searchResult) searchResult.classList.remove('krp-price-filter-active');
      clearDomFallbackFiltering();
      const old = document.querySelector('.krp-price-results');
      if (old) old.remove();
      updateWidgetUi();
      return;
    }

    const wrap = ensureResultsContainer();
    if (!wrap) return;
    wrap.textContent = '';

    // Banner
    const banner = document.createElement('div');
    banner.className = 'krp-price-banner';

    const infoSide = document.createElement('div');
    infoSide.className = 'krp-price-banner__info';

    const rangeBadge = document.createElement('span');
    rangeBadge.className = 'krp-price-banner__range';
    rangeBadge.textContent = `💰 Цена: ${formatRangeLabel(priceState.min, priceState.max)}`;
    infoSide.appendChild(rangeBadge);

    const metaSpan = document.createElement('span');
    metaSpan.className = 'krp-price-banner__meta';
    if (priceState.fallbackDomMode) {
      const { matched, total } = applyDomFallbackFiltering(priceState.min, priceState.max);
      metaSpan.textContent = `Локальный фильтр страницы: показано ${matched} из ${total}`;
    } else if (priceState.scanning) {
      metaSpan.textContent = `Сканируем каталог… просмотрено ${priceState.scannedPages} стр., найдено ${priceState.items.length}`;
    } else if (priceState.errorText) {
      metaSpan.textContent = priceState.errorText;
    } else {
      const sortNote = priceState.appliedSortOverride === 'price-asc' ? ' · сорт. по цене ↑' : '';
      metaSpan.textContent = `Найдено: ${priceState.items.length} (просмотрено ${priceState.scannedPages} стр.)${sortNote}`;
    }
    infoSide.appendChild(metaSpan);

    const actionsSide = document.createElement('div');
    actionsSide.className = 'krp-price-banner__actions';

    if (priceState.scanning) {
      const stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.className = 'krp-price-banner__btn';
      stopBtn.textContent = 'Стоп';
      stopBtn.addEventListener('click', () => {
        priceState.runId += 1;
        priceState.scanning = false;
        renderPriceResultsView();
      });
      actionsSide.appendChild(stopBtn);
    }

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'krp-price-banner__btn krp-price-banner__btn--reset';
    resetBtn.textContent = 'Сбросить цену ✕';
    resetBtn.addEventListener('click', clearCustomPriceFilter);
    actionsSide.appendChild(resetBtn);

    banner.appendChild(infoSide);
    banner.appendChild(actionsSide);
    wrap.appendChild(banner);

    // If DOM fallback mode, native grid stays visible and filtered in place — no custom grid needed
    if (priceState.fallbackDomMode) {
      updateWidgetUi();
      return;
    }

    // Custom cards grid (uses Kaspi's native item-card styling)
    if (priceState.items.length > 0) {
      const grid = document.createElement('div');
      grid.className = 'krp-price-grid';
      for (const item of priceState.items) {
        grid.appendChild(createProductCardEl(item));
      }
      wrap.appendChild(grid);
    } else if (!priceState.scanning) {
      const empty = document.createElement('div');
      empty.className = 'krp-price-empty';

      const msg = document.createElement('div');
      msg.className = 'krp-price-empty__title';
      msg.textContent = priceState.exhausted
        ? `В диапазоне ${formatRangeLabel(priceState.min, priceState.max)} товаров не найдено.`
        : `На просмотренных ${priceState.scannedPages} стр. товаров в диапазоне ${formatRangeLabel(priceState.min, priceState.max)} не попалось.`;
      empty.appendChild(msg);

      const emptyBtns = document.createElement('div');
      emptyBtns.className = 'krp-price-empty__actions';

      if (!priceState.exhausted) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'krp-price-more-btn';
        moreBtn.textContent = 'Проверить следующие страницы';
        moreBtn.addEventListener('click', () => loadMoreCustomPriceBatch());
        emptyBtns.appendChild(moreBtn);
      }

      const activeSort = priceState.appliedSortOverride || getActiveSortId();
      if (activeSort !== 'price-asc' && activeSort !== 'price-desc') {
        const fastBtn = document.createElement('button');
        fastBtn.type = 'button';
        fastBtn.className = 'krp-price-more-btn krp-price-more-btn--accent';
        fastBtn.textContent = '⚡ Быстрый поиск по цене';
        fastBtn.title = 'Переключить поиск диапазона на бинарный поиск по возрастанию цены';
        fastBtn.addEventListener('click', () => {
          priceState.appliedSortOverride = 'price-asc';
          startCustomPriceFilter(priceState.min, priceState.max);
        });
        emptyBtns.appendChild(fastBtn);
      }

      empty.appendChild(emptyBtns);
      wrap.appendChild(empty);
    }

    // Footer with Load More button
    if (priceState.items.length > 0 || priceState.scanning) {
      const footer = document.createElement('div');
      footer.className = 'krp-price-footer';

      if (priceState.scanning) {
        const spin = document.createElement('span');
        spin.className = 'krp-price-footer__note';
        spin.textContent = '⏳ Подбираем подходящие товары…';
        footer.appendChild(spin);
      } else if (!priceState.exhausted && priceState.nextPage < MAX_KASPI_PAGES) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'krp-price-more-btn';
        moreBtn.textContent = `Показать ещё (со стр. ${priceState.nextPage + 1} из ${MAX_KASPI_PAGES})`;
        moreBtn.addEventListener('click', () => loadMoreCustomPriceBatch());
        footer.appendChild(moreBtn);
      } else {
        const done = document.createElement('span');
        done.className = 'krp-price-footer__note';
        done.textContent = 'Все доступные страницы каталога проверены';
        footer.appendChild(done);
      }

      wrap.appendChild(footer);
    }

    updateWidgetUi();
  }

  function clearCustomPriceFilter() {
    priceState.runId += 1;
    priceState.active = false;
    priceState.min = null;
    priceState.max = null;
    priceState.inputMinText = '';
    priceState.inputMaxText = '';
    priceState.scanning = false;
    priceState.exhausted = false;
    priceState.fallbackDomMode = false;
    priceState.items = [];
    priceState.seenIds.clear();
    priceState.scannedPages = 0;
    priceState.nextPage = 0;
    priceState.pageCache.clear();
    priceState.appliedSortOverride = null;
    priceState.errorText = '';
    savePriceSessionState();
    renderPriceResultsView();
  }

  async function fetchCachedCatalogPage(page, apiParams, runId) {
    if (priceState.pageCache.has(page)) {
      return priceState.pageCache.get(page);
    }
    const res = await requestMain('FETCH_CATALOG_PAGE', {
      params: { ...apiParams, page },
    });
    if (runId !== priceState.runId) return null;
    if (res && res.ok) {
      priceState.scannedPages += 1;
      priceState.pageCache.set(page, res);
    }
    return res;
  }

  function pagePriceStats(items) {
    const prices = [];
    for (const it of items) {
      const p = getItemEffectivePrice(it);
      if (Number.isFinite(p)) prices.push(p);
    }
    if (!prices.length) return { min: Infinity, max: -Infinity, p15: Infinity, p85: -Infinity };
    prices.sort((a, b) => a - b);
    const len = prices.length;
    return {
      min: prices[0],
      max: prices[len - 1],
      p15: prices[Math.floor((len - 1) * 0.15)],
      p85: prices[Math.floor((len - 1) * 0.85)],
    };
  }

  function collectMatchingItems(items, minVal, maxVal) {
    let added = 0;
    for (const item of items) {
      const id = String(item?.id || item?.configSku || item?.shopLink || '');
      if (id && priceState.seenIds.has(id)) continue;
      const p = getItemEffectivePrice(item);
      if (!Number.isFinite(p)) continue;
      if (minVal !== null && p < minVal) continue;
      if (maxVal !== null && p > maxVal) continue;
      if (id) priceState.seenIds.add(id);
      priceState.items.push(item);
      added += 1;
    }
    return added;
  }

  let activeApiParams = null;

  async function startCustomPriceFilter(minVal, maxVal) {
    const runId = ++priceState.runId;
    priceState.active = true;
    priceState.min = minVal;
    priceState.max = maxVal;
    priceState.scanning = true;
    priceState.exhausted = false;
    priceState.fallbackDomMode = false;
    priceState.items = [];
    priceState.seenIds.clear();
    priceState.scannedPages = 0;
    priceState.nextPage = 0;
    priceState.pageCache.clear();
    priceState.errorText = '';
    savePriceSessionState();
    renderPriceResultsView();

    const metaRes = await requestMain('GET_CATALOG_META');
    if (runId !== priceState.runId) return;
    const meta = (metaRes && metaRes.meta) || {};
    const priceBlock = findPriceFilterBlock();
    const buckets = parseSidebarPriceBuckets(priceBlock);

    const baseQ = meta.q || new URLSearchParams(window.location.search).get('q') || '';
    const text = meta.text ?? (new URLSearchParams(window.location.search).get('text') || '');
    const sort = priceState.appliedSortOverride || meta.sort || getActiveSortId();

    // If neither q nor text is resolvable (unusual SSR structure), cleanly fall back to DOM card filtering
    if (!baseQ && !text) {
      priceState.scanning = false;
      priceState.fallbackDomMode = true;
      priceState.lastBaseSignature = getCurrentBaseSignature(meta);
      renderPriceResultsView();
      return;
    }

    const narrowedQ = buildNarrowedPriceQuery(baseQ, minVal, maxVal, buckets);
    priceState.lastBaseSignature = getCurrentBaseSignature(meta);
    activeApiParams = {
      q: narrowedQ,
      text,
      sort,
      requestId: meta.requestId || '',
      city: meta.city || '',
    };

    // Binary search starting page when sorted monotonically by price!
    if (sort === 'price-asc' || sort === 'price-desc') {
      const p0 = await fetchCachedCatalogPage(0, activeApiParams, runId);
      if (runId !== priceState.runId) return;
      if (!p0 || !p0.ok) {
        priceState.scanning = false;
        priceState.fallbackDomMode = true;
        renderPriceResultsView();
        return;
      }
      if (p0.items.length === 0) {
        priceState.scanning = false;
        priceState.exhausted = true;
        renderPriceResultsView();
        return;
      }

      let startPage = 0;
      const b0 = pagePriceStats(p0.items);
      const needJumpAsc = sort === 'price-asc' && minVal !== null && b0.p85 < minVal;
      const needJumpDesc = sort === 'price-desc' && maxVal !== null && b0.p15 > maxVal;

      if ((needJumpAsc || needJumpDesc) && p0.items.length >= 24) {
        let lo = 1;
        let hi = MAX_KASPI_PAGES - 1;
        let found = MAX_KASPI_PAGES;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          renderPriceResultsView();
          const pm = await fetchCachedCatalogPage(mid, activeApiParams, runId);
          if (runId !== priceState.runId) return;
          if (!pm || !pm.ok || pm.items.length === 0) {
            hi = mid - 1;
            continue;
          }
          const bm = pagePriceStats(pm.items);
          if (sort === 'price-asc') {
            if (bm.p85 < minVal) {
              lo = mid + 1;
            } else {
              found = mid;
              hi = mid - 1;
            }
          } else {
            if (bm.p15 > maxVal) {
              lo = mid + 1;
            } else {
              found = mid;
              hi = mid - 1;
            }
          }
        }
        // Step 1 page back as safety margin for boundary / promoted items
        startPage = found < MAX_KASPI_PAGES ? Math.max(0, found - 1) : MAX_KASPI_PAGES;
      }

      priceState.nextPage = startPage;
      if (startPage >= MAX_KASPI_PAGES) {
        priceState.scanning = false;
        priceState.exhausted = true;
        renderPriceResultsView();
        return;
      }
    }

    await loadMoreCustomPriceBatch(runId);
  }

  async function loadMoreCustomPriceBatch(existingRunId = null) {
    if (!priceState.active || !activeApiParams) return;
    const runId = existingRunId !== null ? existingRunId : ++priceState.runId;
    priceState.scanning = true;
    renderPriceResultsView();

    const startItemCount = priceState.items.length;
    const sort = activeApiParams.sort;
    const isMonotonic = sort === 'price-asc' || sort === 'price-desc';
    let pagesCheckedThisBatch = 0;

    while (
      runId === priceState.runId &&
      priceState.nextPage < MAX_KASPI_PAGES &&
      pagesCheckedThisBatch < MAX_SCAN_PAGES_PER_BATCH &&
      priceState.items.length - startItemCount < TARGET_BATCH_ITEMS
    ) {
      if (isMonotonic) {
        const page = priceState.nextPage;
        const res = await fetchCachedCatalogPage(page, activeApiParams, runId);
        if (runId !== priceState.runId) return;
        if (!res || !res.ok) {
          if (priceState.items.length === 0 && priceState.scannedPages === 0) {
            priceState.fallbackDomMode = true;
          } else {
            priceState.exhausted = true;
          }
          break;
        }
        priceState.nextPage += 1;
        pagesCheckedThisBatch += 1;

        if (res.items.length === 0) {
          priceState.exhausted = true;
          break;
        }

        collectMatchingItems(res.items, priceState.min, priceState.max);
        const bounds = pagePriceStats(res.items);

        // Early monotonic stop: once prices passed upper/lower bound, no further pages can match
        if (sort === 'price-asc' && priceState.max !== null && bounds.min > priceState.max) {
          priceState.exhausted = true;
          break;
        }
        if (sort === 'price-desc' && priceState.min !== null && bounds.max < priceState.min) {
          priceState.exhausted = true;
          break;
        }
        if (res.items.length < 24) {
          priceState.exhausted = true;
          break;
        }
      } else {
        // Non-monotonic sort (relevance / rating / created-desc): scan 2 pages in parallel
        const pA = priceState.nextPage;
        const pB = pA + 1 < MAX_KASPI_PAGES && pagesCheckedThisBatch + 1 < MAX_SCAN_PAGES_PER_BATCH ? pA + 1 : null;
        const reqs = [fetchCachedCatalogPage(pA, activeApiParams, runId)];
        if (pB !== null) reqs.push(fetchCachedCatalogPage(pB, activeApiParams, runId));

        const results = await Promise.all(reqs);
        if (runId !== priceState.runId) return;

        let hitEnd = false;
        let firstFailed = false;
        for (let idx = 0; idx < results.length; idx++) {
          const r = results[idx];
          if (!r || !r.ok) {
            if (priceState.items.length === 0 && priceState.scannedPages === 0) {
              firstFailed = true;
            }
            hitEnd = true;
            break;
          }
          priceState.nextPage += 1;
          pagesCheckedThisBatch += 1;
          if (r.items.length === 0) {
            hitEnd = true;
            break;
          }
          collectMatchingItems(r.items, priceState.min, priceState.max);
          if (r.items.length < 24) {
            hitEnd = true;
            break;
          }
        }

        if (firstFailed) {
          priceState.fallbackDomMode = true;
          break;
        }
        if (hitEnd) {
          priceState.exhausted = true;
          break;
        }
      }

      renderPriceResultsView();
    }

    if (runId !== priceState.runId) return;
    if (priceState.nextPage >= MAX_KASPI_PAGES) {
      priceState.exhausted = true;
    }
    priceState.scanning = false;
    renderPriceResultsView();
  }

  // If user clicks a native Kaspi preset price checkbox while custom price filter is active -> clear custom overlay
  document.addEventListener(
    'click',
    (e) => {
      if (!priceState.active) return;
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      if (target.closest('.krp-price-widget')) return;
      const row = target.closest('.filters__filter-row');
      if (!row) return;
      const priceBlock = findPriceFilterBlock();
      if (priceBlock && priceBlock.contains(row)) {
        clearCustomPriceFilter();
      }
    },
    true
  );

  // React to SPA filter / sort / URL updates from catalog-main.js
  let rerunTimer = null;
  function handleCatalogNavigationOrFilterChange(meta) {
    scheduleCatalogSync();

    if (priceState.active) {
      const nextSig = getCurrentBaseSignature(meta);
      if (nextSig !== priceState.lastBaseSignature) {
        // User changed category, search, brand filter, or sort!
        const savedPageKey = loadPriceSessionStateForCurrentPage();
        if (!savedPageKey) {
          // Navigated to a different category -> cleanly clear old category's price filter
          clearCustomPriceFilter();
          return;
        }
        // Same category, updated brand/attribute filter or sort -> re-run custom price filter!
        clearTimeout(rerunTimer);
        priceState.appliedSortOverride = null;
        rerunTimer = setTimeout(() => {
          if (priceState.active) {
            startCustomPriceFilter(priceState.min, priceState.max);
          }
        }, 220);
      }
    }
  }

  // Listen to MAIN world messages
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== MSG_SOURCE_MAIN) return;

    if ((msg.type === 'CATALOG_META_RESULT' || msg.type === 'FETCH_CATALOG_PAGE_RESULT') && msg.reqId) {
      const resolver = pendingBridge.get(msg.reqId);
      if (resolver) {
        pendingBridge.delete(msg.reqId);
        resolver(msg);
      }
      return;
    }

    if (msg.type === 'SCROLL_JUMP_BLOCKED') {
      showScrollBlockedToast();
      return;
    }

    if (msg.type === 'CATALOG_API_ACTIVITY' || msg.type === 'CATALOG_URL_CHANGED') {
      handleCatalogNavigationOrFilterChange(msg.meta);
    }
  });

  // --- Feature 4 (v2.4.0): Passive Catalog Price Indexing (0 extra network requests) ---
  const passiveRecordedKeys = new Set();
  let passiveIndexTimer = null;

  function extractProductCodeFromHref(href) {
    if (!href) return null;
    try {
      const path = new URL(href, window.location.origin).pathname;
      const m = path.match(/-(\d{4,})(?:\/|$)/);
      return m ? m[1] : null;
    } catch {
      return null;
    }
  }

  function detectVisibleCityName() {
    const el =
      document.querySelector('.current-location__city') ||
      document.querySelector('.city-picker__button-city');
    return el ? (el.textContent || '').trim() : '';
  }

  function collectVisibleCatalogPriceSnapshots() {
    const cards = document.querySelectorAll('.item-card');
    if (!cards.length) return [];
    const city = detectVisibleCityName();
    const batch = [];

    for (const card of cards) {
      const link = card.querySelector('a.item-card__name-link[href]');
      if (!link) continue;
      const code = extractProductCodeFromHref(link.getAttribute('href') || link.href || '');
      if (!code) continue;

      const price = parseDomCardPrice(card);
      if (!Number.isFinite(price) || price <= 0) continue;

      const dedupeKey = `${code}:${price}`;
      if (passiveRecordedKeys.has(dedupeKey)) continue;

      const title = (link.textContent || '').trim();
      const ratingEl = card.querySelector('.item-card__rating-value');
      const ratingVal = ratingEl ? Number(String(ratingEl.textContent || '').replace(',', '.').trim()) : NaN;
      const reviewsLinkEl = card.querySelector('.item-card__rating a');
      const reviewsMatch = (reviewsLinkEl?.textContent || '').match(/\d[\d\s\u00A0]*/);
      const reviewsVal = reviewsMatch ? Number(reviewsMatch[0].replace(/[\s\u00A0]/g, '')) : NaN;
      const imgEl = card.querySelector('.item-card__image');
      const rawImg = imgEl ? (imgEl.getAttribute('src') || imgEl.src || '') : '';
      const img = isTrustedKaspiImageUrl(rawImg) ? rawImg : '';

      batch.push({
        code,
        price,
        title,
        rating: Number.isFinite(ratingVal) && ratingVal > 0 ? ratingVal : null,
        reviews: Number.isFinite(reviewsVal) && reviewsVal >= 0 ? reviewsVal : null,
        img,
        city,
        dedupeKey,
      });
    }
    return batch;
  }

  function flushPassiveCatalogPrices() {
    if (!settings.productTools) return;
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;

    const batch = collectVisibleCatalogPriceSnapshots();
    if (!batch.length) return;

    chrome.storage.local.get([PRICE_HISTORY_KEY], (res) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      const historyMap = (res && res[PRICE_HISTORY_KEY]) || {};
      const now = Date.now();
      let dirty = false;

      for (const snap of batch) {
        passiveRecordedKeys.add(snap.dedupeKey);
        const point = { p: snap.price, t: now };
        if (snap.rating !== null) point.r = snap.rating;
        if (snap.reviews !== null) point.rv = snap.reviews;

        let entry = historyMap[snap.code];
        if (!entry || !Array.isArray(entry.points)) {
          entry = {
            title: snap.title || '',
            img: snap.img || '',
            city: snap.city || '',
            points: [point],
            minPrice: snap.price,
            maxPrice: snap.price,
            updatedAt: now,
          };
          historyMap[snap.code] = entry;
          dirty = true;
        } else {
          const last = entry.points[entry.points.length - 1];
          const priceChanged = !last || last.p !== snap.price;
          const intervalPassed = !last || now - last.t >= PRICE_SNAPSHOT_INTERVAL_MS;
          if (priceChanged || intervalPassed) {
            entry.points.push(point);
            if (entry.points.length > MAX_PRICE_POINTS) {
              entry.points = entry.points.slice(-MAX_PRICE_POINTS);
            }
            const allPrices = entry.points.map((pt) => pt.p);
            entry.minPrice = Math.min(...allPrices);
            entry.maxPrice = Math.max(...allPrices);
            entry.updatedAt = now;
            dirty = true;
          }
          if (snap.title && !entry.title) { entry.title = snap.title; dirty = true; }
          if (snap.img && !entry.img) { entry.img = snap.img; dirty = true; }
          if (snap.city && entry.city !== snap.city) { entry.city = snap.city; dirty = true; }
        }
      }

      if (!dirty) return;

      const keys = Object.keys(historyMap);
      if (keys.length > MAX_TRACKED_PRODUCTS) {
        keys
          .sort((a, b) => (historyMap[a].updatedAt || 0) - (historyMap[b].updatedAt || 0))
          .slice(0, keys.length - MAX_TRACKED_PRODUCTS)
          .forEach((oldKey) => delete historyMap[oldKey]);
      }

      chrome.storage.local.set({ [PRICE_HISTORY_KEY]: historyMap });
    });
  }

  function schedulePassivePriceIndex() {
    if (!settings.productTools) return;
    clearTimeout(passiveIndexTimer);
    passiveIndexTimer = setTimeout(flushPassiveCatalogPrices, 650);
  }

  // --- Sync & DOM Observer ---
  let syncScheduled = false;
  let restoredPriceOnce = false;

  function runCatalogSync() {
    ensurePriceWidget();
    ensureSortPinButton();
    applyDefaultSortIfNeeded();
    schedulePassivePriceIndex();

    if (!restoredPriceOnce && settings.customPriceFilter && findPriceFilterBlock() && document.querySelector('.item-cards-grid')) {
      restoredPriceOnce = true;
      const saved = loadPriceSessionStateForCurrentPage();
      if (saved && (saved.min !== null || saved.max !== null)) {
        priceState.inputMinText = saved.min !== null ? formatNumberSpaced(saved.min) : '';
        priceState.inputMaxText = saved.max !== null ? formatNumberSpaced(saved.max) : '';
        startCustomPriceFilter(saved.min, saved.max);
      }
    }

    if (priceState.active && priceState.fallbackDomMode) {
      renderPriceResultsView();
    }
  }

  function scheduleCatalogSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    requestAnimationFrame(() => {
      syncScheduled = false;
      runCatalogSync();
    });
  }

  function initDom() {
    syncSettingsToMain();
    scheduleCatalogSync();

    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.removedNodes) {
          for (const node of m.removedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (
              node.matches?.('.krp-price-widget, .krp-sort-pin') ||
              node.querySelector?.('.krp-price-widget, .krp-sort-pin')
            ) {
              scheduleCatalogSync();
              return;
            }
          }
        }
        if (m.addedNodes) {
          for (const node of m.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (typeof node.className === 'string' && /\bkrp-/.test(node.className)) continue;
            if (
              node.matches?.('.filters, .filters__filter, .filters__filter-wrapper, .search-result, .search-result__sorting, .item-cards-grid, .item-card') ||
              node.querySelector?.('.filters__filter, .search-result__sorting, .item-cards-grid')
            ) {
              scheduleCatalogSync();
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

  // --- Chrome Storage Sync ---
  if (typeof chrome !== 'undefined' && chrome.storage) {
    if (chrome.storage.sync) {
      chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
        settings = { ...DEFAULT_SETTINGS, ...(stored || {}) };
        cacheSettingsLocally();
        syncSettingsToMain();
        scheduleCatalogSync();
      });
    }
    if (chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        let changed = false;
        let sortChanged = false;
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
          if (changes[key]) {
            settings[key] = changes[key].newValue;
            changed = true;
            if (key === 'defaultSort' || key === 'lastChosenSort') sortChanged = true;
          }
        }
        if (changed) {
          cacheSettingsLocally();
          syncSettingsToMain();
          if (sortChanged) {
            lastAutoSortedPageKey = '';
          }
          scheduleCatalogSync();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDom);
  } else {
    initDom();
  }
})();
