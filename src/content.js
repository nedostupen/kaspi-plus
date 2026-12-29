/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  const KRP_META = Object.freeze({
    origin: String.fromCharCode(110, 101, 100, 111, 115, 116, 117, 112, 101, 110),
    threads: String.fromCharCode(64, 116, 104, 101, 95, 110, 101, 100, 111, 115, 116, 117, 112),
    repo: 'https://github.com/nedostupen/kaspi-plus',
  });

  const MSG_SOURCE_MAIN = 'krp-main';
  const MSG_SOURCE_CONTENT = 'krp-content';
  const PRICE_HISTORY_KEY = 'krp_price_history_v1';
  const MAX_TRACKED_PRODUCTS = 1000;
  const MAX_PRICE_POINTS = 60;
  const PRICE_SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6h

  const DEFAULT_SETTINGS = {
    themeMode: 'auto',
    showHeaderThemeBtn: true,
    reviewPhotos: true,
    reviewAnalytics: true,
    sellerPriceDiff: true,
    productTools: true,
    catalogTools: true,
  };

  const STORE_ICON_SVG =
    '<svg class="krp-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2.5 6.5V13.5H13.5V6.5"/>' +
    '<path d="M1.5 6.5L2.8 2.5H13.2L14.5 6.5"/>' +
    '<path d="M1.5 6.5C1.5 7.6 2.3 8.3 3.3 8.3C4.3 8.3 5 7.6 5 6.5C5 7.6 5.8 8.3 6.8 8.3C7.8 8.3 8.5 7.6 8.5 6.5C8.5 7.6 9.3 8.3 10.3 8.3C11.3 8.3 12 7.6 12 6.5C12 7.6 12.7 8.3 13.7 8.3C14.2 8.3 14.5 7.9 14.5 6.5"/>' +
    '<path d="M6.2 13.5V10H9.8V13.5"/>' +
    '</svg>';

  const CAMERA_ICON_SVG =
    '<svg class="krp-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2 5.2C2 4.54 2.54 4 3.2 4H5L6.1 2.5H9.9L11 4H12.8C13.46 4 14 4.54 14 5.2V12.3C14 12.96 13.46 13.5 12.8 13.5H3.2C2.54 13.5 2 12.96 2 12.3V5.2Z"/>' +
    '<circle cx="8" cy="8.6" r="2.4"/>' +
    '</svg>';

  const ZOOM_ICON_SVG =
    '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="9" cy="9" r="5.5"/>' +
    '<path d="M13.5 13.5L17 17"/>' +
    '<path d="M9 6.8V11.2M6.8 9H11.2"/>' +
    '</svg>';

  function createCustomViewState(defaultFilter) {
    return {
      loading: false,
      loaded: false,
      error: null,
      usedFallback: false,
      filterUsed: defaultFilter,
      sort: '',
      page: 0,
      limit: null,
      hasMore: false,
      items: [],
      seenIds: new Set(),
    };
  }

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    productCode: extractProductCodeFromUrl(window.location.href),
    /** @type {Map<string, Array<object>>} */
    listsByFilter: new Map(),
    /** @type {Map<string, object>} */
    reviewsById: new Map(),
    summary: null,
    imagesSummaryCount: null,
    pictureTabTotal: null,
    negativeTabTotal: null,
    /** @type {null | 'PICTURE' | 'NEGATIVE'} */
    customMode: null,
    selectedMerchant: '',
    selectedStar: 0,
    searchQuery: '',
    analyticsCollapsed: false,
    customViews: {
      PICTURE: createCustomViewState('PICTURE,COMMENT'),
      NEGATIVE: createCustomViewState('NEGATIVE,COMMENT'),
    },
    initialReviewsLoaded: false,
    pendingRequests: new Map(),
    requestCounter: 0,
    syncScheduled: false,
    observer: null,
    filterPanelBound: new WeakSet(),
    priceHistoryEntry: null,
    priceTrackedForKey: null,
    priceCurrentValue: null,
    priceModalOpen: false,
    pricePeriodDays: 90, // 30 | 90 | 0 (all time)
    autoJumpHandled: false,
    pendingJumpToPicture: false,
  };

  // --- Utilities ---

  function extractProductCodeFromUrl(url) {
    try {
      const path = new URL(url, window.location.origin).pathname;
      const match = path.match(/-(\d{4,})(?:\/|$)/);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  }

  function buildCleanProductUrl() {
    try {
      const u = new URL(window.location.href);
      return `${u.origin}${u.pathname}`;
    } catch {
      return window.location.href;
    }
  }

  function isSafeHttpUrl(url) {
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

  function buildMerchantUrl(code) {
    if (typeof code !== 'string' && typeof code !== 'number') return null;
    const clean = String(code).trim();
    if (!clean) return null;
    return `https://kaspi.kz/shop/info/merchant/${encodeURIComponent(clean)}/address-tab/`;
  }

  function normalizeText(str) {
    return String(str || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function parsePriceNumber(text) {
    if (!text) return null;
    const digits = String(text).replace(/[^\d]/g, '');
    if (!digits) return null;
    const val = Number(digits);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  function formatTenge(num) {
    if (typeof num !== 'number' || !Number.isFinite(num)) return '';
    return `${Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0₸`;
  }

  function formatShortDate(ts) {
    try {
      const d = new Date(ts);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}.${mm}.${yyyy}`;
    } catch {
      return '';
    }
  }

  function normalizeFilterKey(rawFilter) {
    const tokens = String(rawFilter || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (tokens.includes('PICTURE')) return 'PICTURE';
    if (tokens.includes('POSITIVE')) return 'POSITIVE';
    if (tokens.includes('NEGATIVE')) return 'NEGATIVE';
    if (tokens.includes('COMMENT')) return 'COMMENT';
    return tokens[0] || 'COMMENT';
  }

  function getReviewCommentNormalized(review) {
    if (!review || !review.comment) return '';
    const parts = [review.comment.plus, review.comment.minus, review.comment.text]
      .filter((v) => typeof v === 'string' && v.trim().length > 0);
    return normalizeText(parts.join(' '));
  }

  function getRatingCode(review) {
    const num = Number(review && review.rating);
    if (Number.isNaN(num)) return 0;
    return Math.round(num * 10);
  }

  function getStarInt(review) {
    const num = Number(review && review.rating);
    if (Number.isNaN(num) || num <= 0) return 0;
    return Math.max(1, Math.min(5, Math.round(num)));
  }

  function getMerchantKey(merchant) {
    if (!merchant) return '';
    if (merchant.code !== undefined && merchant.code !== null && String(merchant.code).trim() !== '') {
      return `code:${String(merchant.code).trim()}`;
    }
    if (merchant.name) {
      return `name:${String(merchant.name).trim().toLowerCase()}`;
    }
    return '';
  }

  function getValidGalleryImages(review) {
    if (!review || !Array.isArray(review.galleryImages)) return [];
    return review.galleryImages.filter((img) => {
      if (!img || typeof img !== 'object') return false;
      return isSafeHttpUrl(img.large) || isSafeHttpUrl(img.medium) || isSafeHttpUrl(img.small);
    });
  }

  function resetProductState(newProductCode) {
    state.productCode = newProductCode;
    state.listsByFilter.clear();
    state.reviewsById.clear();
    state.summary = null;
    state.imagesSummaryCount = null;
    state.pictureTabTotal = null;
    state.negativeTabTotal = null;
    state.customMode = null;
    state.selectedMerchant = '';
    state.selectedStar = 0;
    state.searchQuery = '';
    state.customViews = {
      PICTURE: createCustomViewState('PICTURE,COMMENT'),
      NEGATIVE: createCustomViewState('NEGATIVE,COMMENT'),
    };
    state.initialReviewsLoaded = false;
    state.priceHistoryEntry = null;
    state.priceTrackedForKey = null;
    state.priceCurrentValue = null;
    closePriceModal();

    const existingView = document.querySelector('.krp-custom-view');
    if (existingView) existingView.remove();
    const existingAnalytics = document.querySelector('.krp-analytics');
    if (existingAnalytics) existingAnalytics.remove();
    const existingBar = document.querySelector('.krp-product-bar');
    if (existingBar) existingBar.remove();
    const inner = document.querySelector('.reviews__inner');
    if (inner) inner.classList.remove('krp-custom-mode');
  }

  // --- API Payload Ingestion ---

  function ingestSummaryMetadata(payload) {
    if (payload.summary && typeof payload.summary === 'object') {
      state.summary = payload.summary;
    }
    if (typeof payload.imagesSummaryCount === 'number') {
      state.imagesSummaryCount = payload.imagesSummaryCount;
    }
    if (Array.isArray(payload.groupSummary)) {
      const picGroup = payload.groupSummary.find(
        (g) => g && String(g.id || '').toUpperCase() === 'PICTURE'
      );
      if (picGroup && typeof picGroup.total === 'number') {
        state.pictureTabTotal = picGroup.total;
      }
      const negGroup = payload.groupSummary.find(
        (g) => g && String(g.id || '').toUpperCase() === 'NEGATIVE'
      );
      if (negGroup && typeof negGroup.total === 'number') {
        state.negativeTabTotal = negGroup.total;
      }
    }
  }

  function handleReviewsPayload(payload) {
    if (!payload || !Array.isArray(payload.data)) return;

    if (payload.productCode && state.productCode && payload.productCode !== state.productCode) {
      resetProductState(payload.productCode);
    } else if (payload.productCode && !state.productCode) {
      state.productCode = payload.productCode;
    }

    ingestSummaryMetadata(payload);
    state.initialReviewsLoaded = true;

    const filterKey = normalizeFilterKey(payload.filter);
    let list = state.listsByFilter.get(filterKey);

    if (!list || payload.page === 0) {
      list = [];
      state.listsByFilter.set(filterKey, list);
    }

    const existingIds = new Set(list.map((r) => r && r.id).filter(Boolean));
    for (const review of payload.data) {
      if (!review || typeof review !== 'object') continue;
      if (review.id) {
        state.reviewsById.set(review.id, review);
        if (!existingIds.has(review.id)) {
          existingIds.add(review.id);
          list.push(review);
        }
      } else {
        list.push(review);
      }
    }

    // If custom view previously fell back to cached reviews before initial data arrived, refresh it
    if (state.customMode && state.customViews[state.customMode].usedFallback) {
      const mode = state.customMode;
      const cached = Array.from(state.reviewsById.values()).filter((r) => {
        if (mode === 'PICTURE') return getValidGalleryImages(r).length > 0;
        return getStarInt(r) > 0 && getStarInt(r) <= 3;
      });
      state.customViews[mode].items = cached;
      renderCustomView();
    }

    scheduleSync();
  }

  // --- On-Demand Custom Reviews Fetch (PICTURE / NEGATIVE via MAIN world interceptor) ---

  function fetchCustomReviewsPage(mode, page) {
    const productCode = state.productCode || extractProductCodeFromUrl(window.location.href);
    if (!productCode) {
      return Promise.resolve({ ok: false, error: 'Product code not found' });
    }

    const viewState = state.customViews[mode];
    const requestId = `krp_${Date.now()}_${++state.requestCounter}`;
    const msgType = mode === 'PICTURE' ? 'FETCH_PICTURE_REVIEWS' : 'FETCH_CUSTOM_REVIEWS';
    const fallbackFilter = mode === 'PICTURE' ? 'PICTURE' : 'NEGATIVE';

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (state.pendingRequests.has(requestId)) {
          state.pendingRequests.delete(requestId);
          resolve({ ok: false, error: 'Timeout' });
        }
      }, 15000);

      state.pendingRequests.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });

      window.postMessage(
        {
          source: MSG_SOURCE_CONTENT,
          type: msgType,
          requestId,
          productCode,
          page,
          limit: viewState.limit,
          preferredFilter: viewState.filterUsed,
          fallbackFilter,
          sort: viewState.sort || '',
        },
        window.location.origin
      );
    });
  }

  async function loadCustomReviews(mode, reset = false) {
    const viewState = state.customViews[mode];
    if (!viewState || viewState.loading) return;

    if (reset) {
      viewState.page = 0;
      viewState.items = [];
      viewState.seenIds = new Set();
      viewState.error = null;
      viewState.usedFallback = false;
      viewState.hasMore = false;
      viewState.filterUsed = mode === 'PICTURE' ? 'PICTURE,COMMENT' : 'NEGATIVE,COMMENT';
    }

    viewState.loading = true;
    renderCustomView();

    const targetPage = reset ? 0 : viewState.page;
    const result = await fetchCustomReviewsPage(mode, targetPage);

    viewState.loading = false;
    viewState.loaded = true;

    if (result && result.ok && result.payload && Array.isArray(result.payload.data)) {
      if (result.filterUsed) {
        viewState.filterUsed = result.filterUsed;
      }
      ingestSummaryMetadata(result.payload);

      const incoming = result.payload.data;
      let addedCount = 0;

      for (const review of incoming) {
        if (!review || typeof review !== 'object') continue;
        if (review.id) {
          state.reviewsById.set(review.id, review);
        }
        if (mode === 'PICTURE' && getValidGalleryImages(review).length === 0) continue;
        const key = review.id || `${review.author}_${review.date}_${review.orderNumber || addedCount}`;
        if (!viewState.seenIds.has(key)) {
          viewState.seenIds.add(key);
          viewState.items.push(review);
          addedCount += 1;
        }
      }

      viewState.page = targetPage + 1;

      const knownTotal = mode === 'PICTURE' ? state.pictureTabTotal : state.negativeTabTotal;
      const pageSize = viewState.limit || 10;
      if (typeof knownTotal === 'number') {
        viewState.hasMore = viewState.items.length < knownTotal && incoming.length > 0;
      } else {
        viewState.hasMore = incoming.length >= pageSize && addedCount > 0;
      }
      viewState.error = null;
    } else {
      const cached = Array.from(state.reviewsById.values()).filter((r) => {
        if (mode === 'PICTURE') return getValidGalleryImages(r).length > 0;
        return getStarInt(r) > 0 && getStarInt(r) <= 3;
      });
      viewState.items = cached;
      viewState.usedFallback = true;
      viewState.hasMore = false;
      viewState.error = result && result.error ? result.error : 'Не удалось загрузить отзывы';
    }

    updateExtraControls();
    renderAnalyticsPanel();
    renderCustomView();
  }

  // --- DOM Extraction & Matching ---

  function extractDomReviewMeta(card) {
    const authorEl = card.querySelector('.reviews__author');
    const dateEl = card.querySelector('.reviews__date');
    const ratingEl = card.querySelector('.rating');
    const textWrap = card.querySelector('.reviews__review-text');

    let rating = 0;
    if (ratingEl) {
      const m = ratingEl.className.match(/(?:^|\s)_(\d{2})(?:\s|$)/);
      if (m) rating = Number(m[1]);
    }

    let text = '';
    if (textWrap) {
      const parts = [];
      for (const child of textWrap.children) {
        if (child.tagName !== 'P' || child.classList.contains('krp-ignore')) continue;
        let raw = child.textContent || '';
        raw = raw.replace(/^\s*(?:Достоинства|Недостатки|Комментарий|Артықшылықтары|Кемшіліктері|Пікір)\s*:\s*/i, '');
        if (raw.trim()) parts.push(raw);
      }
      text = normalizeText(parts.join(' '));
    }

    return {
      author: authorEl ? authorEl.textContent.trim() : '',
      date: dateEl ? dateEl.textContent.trim() : '',
      rating,
      text,
    };
  }

  function reviewMatchesBasic(review, domMeta) {
    const authorMatch = String(review.author || '').trim() === domMeta.author;
    const dateMatch = String(review.date || '').trim() === domMeta.date;
    const ratingMatch = domMeta.rating === 0 || getRatingCode(review) === domMeta.rating;
    return authorMatch && dateMatch && ratingMatch;
  }

  function reviewMatchesText(review, domMeta) {
    const apiText = getReviewCommentNormalized(review);
    if (apiText === domMeta.text) return true;
    if (!apiText || !domMeta.text) return false;
    return apiText.includes(domMeta.text) || domMeta.text.includes(apiText);
  }

  function getActiveNativeFilter() {
    const activeBtn = document.querySelector(
      '.reviews__panel._filter .reviews__view-change._active[data-filter]'
    );
    if (activeBtn) {
      return normalizeFilterKey(activeBtn.getAttribute('data-filter'));
    }
    return 'COMMENT';
  }

  function matchDomCardsToReviews(cards) {
    const activeFilter = getActiveNativeFilter();
    const orderedList = state.listsByFilter.get(activeFilter) || [];
    const allReviews = Array.from(state.reviewsById.values());
    const used = new Set();

    return cards.map((card, index) => {
      const domMeta = extractDomReviewMeta(card);

      const byIndex = orderedList[index];
      if (
        byIndex &&
        !used.has(byIndex) &&
        reviewMatchesBasic(byIndex, domMeta) &&
        reviewMatchesText(byIndex, domMeta)
      ) {
        used.add(byIndex);
        return byIndex;
      }

      for (const candidate of orderedList) {
        if (!used.has(candidate) && reviewMatchesBasic(candidate, domMeta) && reviewMatchesText(candidate, domMeta)) {
          used.add(candidate);
          return candidate;
        }
      }

      for (const candidate of allReviews) {
        if (!used.has(candidate) && reviewMatchesBasic(candidate, domMeta) && reviewMatchesText(candidate, domMeta)) {
          used.add(candidate);
          return candidate;
        }
      }

      for (const candidate of orderedList) {
        if (!used.has(candidate) && reviewMatchesBasic(candidate, domMeta)) {
          used.add(candidate);
          return candidate;
        }
      }
      for (const candidate of allReviews) {
        if (!used.has(candidate) && reviewMatchesBasic(candidate, domMeta)) {
          used.add(candidate);
          return candidate;
        }
      }

      return null;
    });
  }

  // --- UI Builders (Safe DOM Creation) ---

  function buildMerchantElement(merchant) {
    if (!merchant || !merchant.name) return null;

    const wrap = document.createElement('div');
    wrap.className = 'krp-merchant';

    const label = document.createElement('span');
    label.className = 'krp-merchant__label';
    label.textContent = 'Магазин:';
    wrap.appendChild(label);

    const url = buildMerchantUrl(merchant.code);
    const badge = document.createElement(url ? 'a' : 'span');
    badge.className = url ? 'krp-merchant__badge krp-merchant__link' : 'krp-merchant__badge';

    if (url) {
      badge.href = url;
      badge.target = '_blank';
      badge.rel = 'noopener noreferrer';
      badge.title = `Открыть страницу магазина «${merchant.name}» на Kaspi`;
    }

    const iconHolder = document.createElement('span');
    iconHolder.className = 'krp-merchant__icon';
    iconHolder.innerHTML = STORE_ICON_SVG;
    badge.appendChild(iconHolder);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'krp-merchant__name';
    nameSpan.textContent = merchant.name;
    badge.appendChild(nameSpan);

    wrap.appendChild(badge);
    return wrap;
  }

  function buildGalleryElement(review) {
    const images = getValidGalleryImages(review);
    if (images.length === 0) return null;

    const container = document.createElement('div');
    container.className = 'krp-gallery';
    container.setAttribute('aria-label', `Фотографии из отзыва (${images.length})`);

    const slides = images.map((img) => ({ img, review }));

    images.forEach((imgObj, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'krp-gallery__item';
      btn.setAttribute('aria-label', `Открыть фото ${idx + 1} из ${images.length}`);

      const fallbacks = [imgObj.medium, imgObj.small, imgObj.large].filter(isSafeHttpUrl);
      const uniqueUrls = [...new Set(fallbacks)];

      const img = document.createElement('img');
      img.className = 'krp-gallery__img';
      img.alt = `Фото к отзыву ${review.author || ''} (${idx + 1})`;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = uniqueUrls[0];

      let fallbackIdx = 0;
      img.addEventListener('error', () => {
        fallbackIdx += 1;
        if (fallbackIdx < uniqueUrls.length) {
          img.src = uniqueUrls[fallbackIdx];
        } else {
          btn.classList.add('krp-gallery__item--broken');
        }
      });

      const overlay = document.createElement('span');
      overlay.className = 'krp-gallery__zoom';
      overlay.innerHTML = ZOOM_ICON_SVG;

      btn.appendChild(img);
      btn.appendChild(overlay);

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openLightboxSlides(slides, idx);
      });

      container.appendChild(btn);
    });

    return container;
  }

  function buildSearchHaystack(review, card) {
    const parts = [];
    if (review) {
      if (review.author) parts.push(review.author);
      if (review.merchant && review.merchant.name) parts.push(review.merchant.name);
      if (review.comment) {
        if (review.comment.plus) parts.push(review.comment.plus);
        if (review.comment.minus) parts.push(review.comment.minus);
        if (review.comment.text) parts.push(review.comment.text);
      }
    } else if (card) {
      parts.push(card.textContent || '');
    }
    return normalizeText(parts.join(' '));
  }

  function enhanceNativeReviewCard(card, review) {
    if (!review) return;

    const reviewId = String(review.id || `${review.author}_${review.date}`);
    const hasMerchant = Boolean(review.merchant && review.merchant.name);
    const hasPhotos = getValidGalleryImages(review).length > 0;
    const star = getStarInt(review);

    card.dataset.krpHasPhotos = hasPhotos ? 'true' : 'false';
    card.dataset.krpMerchantKey = getMerchantKey(review.merchant);
    card.dataset.krpMerchantName = hasMerchant ? String(review.merchant.name) : '';
    card.dataset.krpStar = String(star);
    card.dataset.krpSearch = buildSearchHaystack(review, card);

    const existingMerchant = card.querySelector('.krp-merchant');
    const existingGallery = card.querySelector('.krp-gallery');

    if (!state.settings.reviewPhotos) {
      if (existingMerchant) existingMerchant.remove();
      if (existingGallery) existingGallery.remove();
      delete card.dataset.krpReviewId;
      return;
    }

    const alreadySame = card.dataset.krpReviewId === reviewId;
    if (
      alreadySame &&
      (!hasMerchant || Boolean(existingMerchant)) &&
      (!hasPhotos || Boolean(existingGallery))
    ) {
      return;
    }

    if (existingMerchant) existingMerchant.remove();
    if (existingGallery) existingGallery.remove();

    card.dataset.krpReviewId = reviewId;

    if (hasMerchant) {
      const metaEl = card.querySelector('.reviews__review-meta');
      const merchantEl = buildMerchantElement(review.merchant);
      if (metaEl && merchantEl) {
        metaEl.appendChild(merchantEl);
      }
    }

    if (hasPhotos) {
      const textWrap = card.querySelector('.reviews__review-text');
      const galleryEl = buildGalleryElement(review);
      if (textWrap && galleryEl) {
        const footer = textWrap.querySelector('footer.reviews__like-rating');
        if (footer && footer.parentNode === textWrap) {
          textWrap.insertBefore(galleryEl, footer);
        } else {
          textWrap.appendChild(galleryEl);
        }
      }
    }
  }

  function buildFullReviewCard(review) {
    const card = document.createElement('div');
    card.className = 'reviews__review krp-rendered-review';

    const hasMerchant = Boolean(review.merchant && review.merchant.name);
    const hasPhotos = getValidGalleryImages(review).length > 0;
    card.dataset.krpReviewId = String(review.id || '');
    card.dataset.krpHasPhotos = hasPhotos ? 'true' : 'false';
    card.dataset.krpMerchantKey = getMerchantKey(review.merchant);
    card.dataset.krpMerchantName = hasMerchant ? String(review.merchant.name) : '';
    card.dataset.krpStar = String(getStarInt(review));
    card.dataset.krpSearch = buildSearchHaystack(review, null);

    const meta = document.createElement('header');
    meta.className = 'reviews__review-meta';

    const ratingDiv = document.createElement('div');
    ratingDiv.className = `rating _${getRatingCode(review)}`;
    meta.appendChild(ratingDiv);

    const authorDiv = document.createElement('div');
    authorDiv.className = 'reviews__author';
    authorDiv.textContent = review.author || 'Покупатель';
    meta.appendChild(authorDiv);

    if (review.date) {
      const dateDiv = document.createElement('div');
      dateDiv.className = 'reviews__date';
      dateDiv.textContent = review.date;
      meta.appendChild(dateDiv);
    }

    if (hasMerchant) {
      const merchantEl = buildMerchantElement(review.merchant);
      if (merchantEl) meta.appendChild(merchantEl);
    }

    card.appendChild(meta);

    const textWrap = document.createElement('div');
    textWrap.className = 'reviews__review-text';

    const comment = review.comment || {};
    const fields = [
      { label: 'Достоинства: ', value: comment.plus },
      { label: 'Недостатки: ', value: comment.minus },
      { label: 'Комментарий: ', value: comment.text },
    ];

    let hasAnyComment = false;
    for (const f of fields) {
      if (typeof f.value === 'string' && f.value.trim()) {
        hasAnyComment = true;
        const p = document.createElement('p');
        const b = document.createElement('b');
        b.textContent = f.label;
        p.appendChild(b);
        p.appendChild(document.createTextNode(f.value));
        textWrap.appendChild(p);
      }
    }

    if (!hasAnyComment) {
      const p = document.createElement('p');
      p.className = 'krp-muted-note';
      p.textContent = 'Отзыв с фотографией без текста';
      textWrap.appendChild(p);
    }

    const galleryEl = buildGalleryElement(review);
    if (galleryEl) {
      textWrap.appendChild(galleryEl);
    }

    const positiveCount = review.feedback && typeof review.feedback.positive === 'number'
      ? review.feedback.positive
      : 0;
    const footer = document.createElement('footer');
    footer.className = 'reviews__like-rating';
    const stateBox = document.createElement('div');
    stateBox.className = 'reviews__review-rating';
    stateBox.textContent = `${positiveCount} человек(а) посчитал(и) отзыв полезным`;
    footer.appendChild(stateBox);
    textWrap.appendChild(footer);

    card.appendChild(textWrap);
    return card;
  }

  // --- Extra Controls ("С фото", "Отрицательные", Merchant Filter) ---

  function setCustomMode(mode) {
    state.customMode = mode; // null | 'PICTURE' | 'NEGATIVE'
    const inner = document.querySelector('.reviews__inner');
    if (inner) {
      inner.classList.toggle('krp-custom-mode', Boolean(state.customMode));
    }

    updateExtraControls();
    renderCustomView();

    if (state.customMode) {
      const viewState = state.customViews[state.customMode];
      if (!viewState.loaded && !viewState.loading) {
        loadCustomReviews(state.customMode, true);
      }
    } else {
      applyFiltersToActiveView();
    }
  }

  function ensureExtraControls() {
    const panels = document.querySelector('.reviews__panels');
    if (!panels) return;

    const existingExtra = panels.querySelector('.krp-extra-panel');
    if (!state.settings.reviewPhotos) {
      if (existingExtra) existingExtra.remove();
      if (state.customMode) setCustomMode(null);
      return;
    }

    const nativeFilterPanel = panels.querySelector('.reviews__panel._filter');
    if (nativeFilterPanel && !state.filterPanelBound.has(nativeFilterPanel)) {
      state.filterPanelBound.add(nativeFilterPanel);
      nativeFilterPanel.addEventListener('click', (e) => {
        const target = e.target && e.target.closest ? e.target.closest('.reviews__view-change') : null;
        if (target && !target.classList.contains('krp-btn')) {
          if (state.customMode) {
            setCustomMode(null);
          }
          setTimeout(scheduleSync, 50);
        }
      });
    }

    let extraPanel = existingExtra;
    if (!extraPanel) {
      extraPanel = document.createElement('div');
      extraPanel.className = 'krp-extra-panel';

      // "С фото" button
      const picBtn = document.createElement('button');
      picBtn.type = 'button';
      picBtn.className = 'krp-btn krp-btn--picture';
      picBtn.innerHTML = `${CAMERA_ICON_SVG}<span class="krp-btn__label">С фото</span><span class="krp-btn__count" hidden></span>`;
      picBtn.addEventListener('click', () => {
        setCustomMode(state.customMode === 'PICTURE' ? null : 'PICTURE');
      });
      extraPanel.appendChild(picBtn);

      // "Отрицательные" button (only visible if Kaspi didn't already render native NEGATIVE tab)
      const negBtn = document.createElement('button');
      negBtn.type = 'button';
      negBtn.className = 'krp-btn krp-btn--negative';
      negBtn.innerHTML = '<span class="krp-btn__label">👎 Отрицательные</span><span class="krp-btn__count" hidden></span>';
      negBtn.addEventListener('click', () => {
        setCustomMode(state.customMode === 'NEGATIVE' ? null : 'NEGATIVE');
      });
      extraPanel.appendChild(negBtn);

      // Merchant filter dropdown
      const merchantWrap = document.createElement('div');
      merchantWrap.className = 'krp-merchant-filter';
      merchantWrap.hidden = true;

      const select = document.createElement('select');
      select.className = 'krp-merchant-select';
      select.setAttribute('aria-label', 'Фильтр отзывов по магазину');
      select.addEventListener('change', () => {
        state.selectedMerchant = select.value;
        applyFiltersToActiveView();
        renderAnalyticsPanel();
      });
      merchantWrap.appendChild(select);
      extraPanel.appendChild(merchantWrap);

      // Insert right after native filter panel (before analytics strip if present)
      const analyticsEl = panels.querySelector('.krp-analytics');
      if (analyticsEl) {
        panels.insertBefore(extraPanel, analyticsEl);
      } else {
        panels.appendChild(extraPanel);
      }
    }

    updateExtraControls();
  }

  function getDisplayedReviewCards() {
    if (state.customMode) {
      return Array.from(document.querySelectorAll('.krp-custom-view .reviews__review'));
    }
    return Array.from(document.querySelectorAll('.reviews__reviews-wrapper .reviews__review'));
  }

  function updateExtraControls() {
    const extraPanel = document.querySelector('.reviews__panels .krp-extra-panel');
    if (!extraPanel) return;

    const picBtn = extraPanel.querySelector('.krp-btn--picture');
    const picCountEl = picBtn?.querySelector('.krp-btn__count');
    if (picBtn) {
      picBtn.classList.toggle('is-active', state.customMode === 'PICTURE');
      picBtn.setAttribute('aria-pressed', state.customMode === 'PICTURE' ? 'true' : 'false');
    }

    if (picCountEl) {
      let badgeText = '';
      if (typeof state.pictureTabTotal === 'number' && state.pictureTabTotal > 0) {
        badgeText = String(state.pictureTabTotal);
      } else if (typeof state.imagesSummaryCount === 'number' && state.imagesSummaryCount > 0) {
        badgeText = `${state.imagesSummaryCount} фото`;
      } else {
        const loadedWithPhotos = Array.from(state.reviewsById.values()).filter(
          (r) => getValidGalleryImages(r).length > 0
        ).length;
        if (loadedWithPhotos > 0) badgeText = String(loadedWithPhotos);
      }
      picCountEl.textContent = badgeText;
      picCountEl.hidden = !badgeText;
    }

    const negBtn = extraPanel.querySelector('.krp-btn--negative');
    const negCountEl = negBtn?.querySelector('.krp-btn__count');
    if (negBtn) {
      const nativeNegExists = Boolean(
        document.querySelector('.reviews__panel._filter a[data-filter="NEGATIVE"]')
      );
      negBtn.hidden = nativeNegExists;
      negBtn.classList.toggle('is-active', state.customMode === 'NEGATIVE');
      negBtn.setAttribute('aria-pressed', state.customMode === 'NEGATIVE' ? 'true' : 'false');
      if (negCountEl) {
        if (typeof state.negativeTabTotal === 'number' && state.negativeTabTotal > 0) {
          negCountEl.textContent = String(state.negativeTabTotal);
          negCountEl.hidden = false;
        } else {
          negCountEl.hidden = true;
        }
      }
    }

    const merchantWrap = extraPanel.querySelector('.krp-merchant-filter');
    const select = extraPanel.querySelector('.krp-merchant-select');
    if (merchantWrap && select) {
      const cards = getDisplayedReviewCards();
      const counts = new Map();
      const names = new Map();

      for (const card of cards) {
        const key = card.dataset.krpMerchantKey;
        const name = card.dataset.krpMerchantName;
        if (!key || !name) continue;
        counts.set(key, (counts.get(key) || 0) + 1);
        names.set(key, name);
      }

      if (counts.size < 2) {
        merchantWrap.hidden = true;
        if (state.selectedMerchant && !counts.has(state.selectedMerchant)) {
          state.selectedMerchant = '';
        }
      } else {
        merchantWrap.hidden = false;
        const sortedEntries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
        if (state.selectedMerchant && !counts.has(state.selectedMerchant)) {
          state.selectedMerchant = '';
        }

        const signature = sortedEntries.map(([k, c]) => `${k}:${c}`).join('|');
        if (select.dataset.krpOptionsSig !== signature) {
          select.dataset.krpOptionsSig = signature;
          select.textContent = '';

          const allOpt = document.createElement('option');
          allOpt.value = '';
          allOpt.textContent = `Все магазины (${cards.length})`;
          select.appendChild(allOpt);

          for (const [key, count] of sortedEntries) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = `${names.get(key)} (${count})`;
            select.appendChild(opt);
          }
        }
        select.value = state.selectedMerchant;
      }
    }
  }

  // --- Combined Card Filtering (Merchant + Star + Keyword Search) ---

  function applyFiltersToActiveView() {
    const cards = getDisplayedReviewCards();
    const mKey = state.selectedMerchant;
    const starFilter = state.selectedStar;
    const query = normalizeText(state.searchQuery);

    let visibleCount = 0;
    for (const card of cards) {
      const merchantOk = !mKey || card.dataset.krpMerchantKey === mKey;
      const starVal = Number(card.dataset.krpStar || 0);
      const starOk = !starFilter || starVal === starFilter;
      const haystack = card.dataset.krpSearch || normalizeText(card.textContent || '');
      const searchOk = !query || haystack.includes(query);

      const show = merchantOk && starOk && searchOk;
      card.classList.toggle('krp-hidden-by-filter', !show);
      if (show) visibleCount += 1;
    }

    const statusEl = document.querySelector('.krp-analytics__filter-status');
    if (statusEl) {
      const hasActive = Boolean(mKey || starFilter || query);
      statusEl.hidden = !hasActive;
      if (hasActive) {
        const countSpan = statusEl.querySelector('.krp-analytics__filter-count');
        if (countSpan) {
          countSpan.textContent = `Показано ${visibleCount} из ${cards.length}`;
        }
      }
    }
  }

  // --- Review Analytics Bar (Search + Histogram + Merchant Ratings + All Buyer Photos Strip) ---

  function extractStarCounts() {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let fromSummary = false;

    if (state.summary && Array.isArray(state.summary.statistic) && state.summary.statistic.length > 0) {
      for (const item of state.summary.statistic) {
        if (!item || typeof item !== 'object') continue;
        const rate = Math.round(Number(item.rate ?? item.rating ?? item.stars ?? item.score ?? 0));
        const cnt = Number(item.count ?? item.total ?? 0);
        if (rate >= 1 && rate <= 5 && Number.isFinite(cnt)) {
          counts[rate] = cnt;
          fromSummary = true;
        }
      }
    }

    if (!fromSummary) {
      for (const r of state.reviewsById.values()) {
        const s = getStarInt(r);
        if (s >= 1 && s <= 5) counts[s] += 1;
      }
    }

    const total = counts[5] + counts[4] + counts[3] + counts[2] + counts[1];
    return { counts, total, fromSummary };
  }

  function computeMerchantStats() {
    const map = new Map();
    for (const r of state.reviewsById.values()) {
      if (!r || !r.merchant || !r.merchant.name) continue;
      const key = getMerchantKey(r.merchant);
      if (!key) continue;
      let entry = map.get(key);
      if (!entry) {
        entry = { key, name: r.merchant.name, count: 0, ratingSum: 0, photos: 0 };
        map.set(key, entry);
      }
      entry.count += 1;
      entry.ratingSum += Number(r.rating || 0);
      entry.photos += getValidGalleryImages(r).length;
    }
    return Array.from(map.values())
      .map((e) => ({
        ...e,
        avg: e.count > 0 ? e.ratingSum / e.count : 0,
      }))
      .sort((a, b) => b.count - a.count || b.avg - a.avg);
  }

  function collectAllLoadedPhotoSlides() {
    const slides = [];
    const seenUrl = new Set();
    for (const review of state.reviewsById.values()) {
      const imgs = getValidGalleryImages(review);
      for (const img of imgs) {
        const url = img.large || img.medium || img.small;
        if (!url || seenUrl.has(url)) continue;
        seenUrl.add(url);
        slides.push({ img, review });
      }
    }
    return slides;
  }

  function renderAnalyticsPanel() {
    const panels = document.querySelector('.reviews__panels');
    if (!panels) return;

    let panel = panels.querySelector('.krp-analytics');
    if (!state.settings.reviewAnalytics || state.reviewsById.size === 0) {
      if (panel) panel.remove();
      return;
    }

    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'krp-analytics';

      // Top bar: search input + active filter status + collapse toggle
      const topRow = document.createElement('div');
      topRow.className = 'krp-analytics__top';

      const searchWrap = document.createElement('div');
      searchWrap.className = 'krp-search';

      const searchInput = document.createElement('input');
      searchInput.type = 'search';
      searchInput.className = 'krp-search__input';
      searchInput.placeholder = 'Поиск по отзывам (например: микрофон, оригинал, брак)...';
      searchInput.value = state.searchQuery;
      searchInput.addEventListener('input', () => {
        state.searchQuery = searchInput.value;
        applyFiltersToActiveView();
      });
      searchWrap.appendChild(searchInput);
      topRow.appendChild(searchWrap);

      const filterStatus = document.createElement('div');
      filterStatus.className = 'krp-analytics__filter-status';
      filterStatus.hidden = true;
      const countSpan = document.createElement('span');
      countSpan.className = 'krp-analytics__filter-count';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'krp-analytics__reset';
      resetBtn.textContent = 'Сбросить';
      resetBtn.addEventListener('click', () => {
        state.selectedMerchant = '';
        state.selectedStar = 0;
        state.searchQuery = '';
        searchInput.value = '';
        updateExtraControls();
        applyFiltersToActiveView();
        renderAnalyticsPanel();
      });
      filterStatus.appendChild(countSpan);
      filterStatus.appendChild(resetBtn);
      topRow.appendChild(filterStatus);

      const collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.className = 'krp-analytics__toggle';
      collapseBtn.addEventListener('click', () => {
        state.analyticsCollapsed = !state.analyticsCollapsed;
        panel.classList.toggle('is-collapsed', state.analyticsCollapsed);
        collapseBtn.textContent = state.analyticsCollapsed ? 'Показать сводку ▾' : 'Свернуть ▴';
      });
      collapseBtn.textContent = state.analyticsCollapsed ? 'Показать сводку ▾' : 'Свернуть ▴';
      topRow.appendChild(collapseBtn);

      panel.appendChild(topRow);

      const body = document.createElement('div');
      body.className = 'krp-analytics__body';
      panel.appendChild(body);

      panels.appendChild(panel);
    }

    panel.classList.toggle('is-collapsed', state.analyticsCollapsed);

    const body = panel.querySelector('.krp-analytics__body');
    if (!body) return;

    const { counts, total } = extractStarCounts();
    const merchantStats = computeMerchantStats();
    const slides = collectAllLoadedPhotoSlides();

    const dataSig = [
      total,
      counts[5], counts[4], counts[3], counts[2], counts[1],
      state.selectedStar,
      state.selectedMerchant,
      merchantStats.map((m) => `${m.key}:${m.count}:${m.avg.toFixed(1)}`).join(','),
      slides.length,
      state.imagesSummaryCount,
      state.customViews.PICTURE.loaded ? 1 : 0,
    ].join('|');

    if (body.dataset.krpSig === dataSig) {
      applyFiltersToActiveView();
      return;
    }
    body.dataset.krpSig = dataSig;
    body.textContent = '';

    // Grid: Histogram + Merchant ratings
    const grid = document.createElement('div');
    grid.className = 'krp-analytics__grid';

    // 1. Star histogram
    if (total > 0) {
      const histCol = document.createElement('div');
      histCol.className = 'krp-analytics__block';
      const title = document.createElement('div');
      title.className = 'krp-analytics__title';
      title.textContent = 'Оценки (клик для фильтра)';
      histCol.appendChild(title);

      const bars = document.createElement('div');
      bars.className = 'krp-hist';
      for (const star of [5, 4, 3, 2, 1]) {
        const cnt = counts[star] || 0;
        const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'krp-hist__row';
        if (state.selectedStar === star) row.classList.add('is-active');
        row.title = `Показать только отзывы с оценкой ${star}★`;

        const starLabel = document.createElement('span');
        starLabel.className = 'krp-hist__label';
        starLabel.textContent = `${star}★`;

        const track = document.createElement('span');
        track.className = 'krp-hist__track';
        const fill = document.createElement('span');
        fill.className = 'krp-hist__fill';
        fill.style.width = `${pct}%`;
        track.appendChild(fill);

        const val = document.createElement('span');
        val.className = 'krp-hist__val';
        val.textContent = String(cnt);

        row.appendChild(starLabel);
        row.appendChild(track);
        row.appendChild(val);

        row.addEventListener('click', () => {
          state.selectedStar = state.selectedStar === star ? 0 : star;
          applyFiltersToActiveView();
          renderAnalyticsPanel();
        });
        bars.appendChild(row);
      }
      histCol.appendChild(bars);
      grid.appendChild(histCol);
    }

    // 2. Merchant rating breakdown
    if (merchantStats.length > 0) {
      const merchCol = document.createElement('div');
      merchCol.className = 'krp-analytics__block';
      const title = document.createElement('div');
      title.className = 'krp-analytics__title';
      title.textContent = `Продавцы в загруженных отзывах (${merchantStats.length})`;
      merchCol.appendChild(title);

      const chips = document.createElement('div');
      chips.className = 'krp-merchant-chips';
      for (const m of merchantStats.slice(0, 8)) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'krp-merchant-chip';
        if (state.selectedMerchant === m.key) chip.classList.add('is-active');
        chip.title = `Отфильтровать отзывы по магазину «${m.name}»`;

        const nameEl = document.createElement('span');
        nameEl.className = 'krp-merchant-chip__name';
        nameEl.textContent = m.name;

        const statEl = document.createElement('span');
        statEl.className = 'krp-merchant-chip__stat';
        statEl.textContent = `★ ${m.avg.toFixed(1)} · ${m.count}`;

        chip.appendChild(nameEl);
        chip.appendChild(statEl);
        chip.addEventListener('click', () => {
          state.selectedMerchant = state.selectedMerchant === m.key ? '' : m.key;
          updateExtraControls();
          applyFiltersToActiveView();
          renderAnalyticsPanel();
        });
        chips.appendChild(chip);
      }
      merchCol.appendChild(chips);
      grid.appendChild(merchCol);
    }

    body.appendChild(grid);

    // 3. Combined Buyer Photos Strip + One-Click Presentation Launcher
    const hasMoreRemotePhotos =
      typeof state.imagesSummaryCount === 'number' &&
      state.imagesSummaryCount > slides.length &&
      !state.customViews.PICTURE.loaded;

    if (slides.length > 0 || hasMoreRemotePhotos) {
      const stripWrap = document.createElement('div');
      stripWrap.className = 'krp-photo-strip';

      const stripHeader = document.createElement('div');
      stripHeader.className = 'krp-photo-strip__header';

      const stripTitle = document.createElement('span');
      stripTitle.className = 'krp-analytics__title';
      const totalPhotoLabel = typeof state.imagesSummaryCount === 'number' && state.imagesSummaryCount > slides.length
        ? `${slides.length} из ${state.imagesSummaryCount}`
        : String(slides.length);
      stripTitle.textContent = `Фото покупателей (${totalPhotoLabel})`;
      stripHeader.appendChild(stripTitle);

      const stripActions = document.createElement('div');
      stripActions.className = 'krp-photo-strip__actions';

      const playPresBtn = document.createElement('button');
      playPresBtn.type = 'button';
      playPresBtn.className = 'krp-photo-strip__btn krp-photo-strip__btn--primary';
      playPresBtn.textContent = '▶ Презентация';
      playPresBtn.title = 'Запустить слайд-шоу всех фото покупателей (автоперелистывание, весь экран, зум)';
      playPresBtn.addEventListener('click', () => {
        openPresentation({ autoplay: true, gridMode: false, autoLoadMore: true });
      });
      stripActions.appendChild(playPresBtn);

      const gridWallBtn = document.createElement('button');
      gridWallBtn.type = 'button';
      gridWallBtn.className = 'krp-photo-strip__btn';
      gridWallBtn.textContent = '⊞ Сетка';
      gridWallBtn.title = 'Открыть стену всех фото покупателей';
      gridWallBtn.addEventListener('click', () => {
        openPresentation({ autoplay: false, gridMode: true, autoLoadMore: true });
      });
      stripActions.appendChild(gridWallBtn);

      if (hasMoreRemotePhotos) {
        const loadAllBtn = document.createElement('button');
        loadAllBtn.type = 'button';
        loadAllBtn.className = 'krp-photo-strip__more';
        loadAllBtn.textContent = 'Все с фото →';
        loadAllBtn.addEventListener('click', () => {
          setCustomMode('PICTURE');
        });
        stripActions.appendChild(loadAllBtn);
      }

      stripHeader.appendChild(stripActions);
      stripWrap.appendChild(stripHeader);

      if (slides.length > 0) {
        const row = document.createElement('div');
        row.className = 'krp-photo-strip__row';

        const maxVisible = 15;
        slides.slice(0, maxVisible).forEach((slide, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'krp-photo-strip__thumb';
          btn.title = `${slide.review.author || 'Покупатель'} · ${slide.review.merchant?.name || ''}`;
          const img = document.createElement('img');
          img.src = [slide.img.small, slide.img.medium, slide.img.large].find(isSafeHttpUrl) || '';
          img.alt = `Фото покупателя ${idx + 1}`;
          img.loading = 'lazy';
          btn.appendChild(img);
          btn.addEventListener('click', () => {
            openLightboxSlides(slides, idx, { isAllPhotos: true });
          });
          row.appendChild(btn);
        });

        const remainingCount =
          typeof state.imagesSummaryCount === 'number' && state.imagesSummaryCount > maxVisible
            ? state.imagesSummaryCount - maxVisible
            : Math.max(0, slides.length - maxVisible);

        if (remainingCount > 0 || hasMoreRemotePhotos) {
          const moreTile = document.createElement('button');
          moreTile.type = 'button';
          moreTile.className = 'krp-photo-strip__thumb krp-photo-strip__thumb--more';
          moreTile.textContent = remainingCount > 0 ? `+${remainingCount}` : 'Ещё →';
          moreTile.title = 'Открыть все фото покупателей в режиме сетки';
          moreTile.addEventListener('click', () => {
            openPresentation({ autoplay: false, gridMode: true, autoLoadMore: true });
          });
          row.appendChild(moreTile);
        }

        stripWrap.appendChild(row);
      }

      body.appendChild(stripWrap);
    }

    applyFiltersToActiveView();
  }

  // --- Custom View Renderer (PICTURE / NEGATIVE) ---

  function renderCustomView() {
    const inner = document.querySelector('.reviews__inner');
    if (!inner) return;

    let view = inner.querySelector('.krp-custom-view');
    if (!state.customMode) {
      if (view) view.hidden = true;
      return;
    }

    // Never mount custom view before Kaspi renders .reviews__panels (avoids inverted DOM order!)
    const panels = inner.querySelector('.reviews__panels');
    if (!panels) return;

    const mode = state.customMode;
    const viewState = state.customViews[mode];

    if (!view) {
      view = document.createElement('div');
      view.className = 'krp-custom-view';
      inner.appendChild(view);
    } else if (
      typeof panels.compareDocumentPosition === 'function' &&
      (panels.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_PRECEDING)
    ) {
      // Ensure .krp-custom-view ALWAYS stays below .reviews__panels
      inner.appendChild(view);
    }

    view.hidden = false;
    view.textContent = '';

    // Sort toolbar for custom views (default / DATE / POPULARITY)
    const toolbar = document.createElement('div');
    toolbar.className = 'krp-custom-view__toolbar';
    const heading = document.createElement('span');
    heading.className = 'krp-custom-view__heading';
    heading.textContent = mode === 'PICTURE' ? 'Отзывы с фотографиями' : 'Отрицательные отзывы (1–3★)';
    toolbar.appendChild(heading);

    const toolbarRight = document.createElement('div');
    toolbarRight.className = 'krp-custom-view__right';

    if (mode === 'PICTURE' && viewState.items.length > 0) {
      const slideBtn = document.createElement('button');
      slideBtn.type = 'button';
      slideBtn.className = 'krp-photo-strip__btn krp-photo-strip__btn--primary';
      slideBtn.textContent = '▶ Слайд-шоу';
      slideBtn.title = 'Запустить фото-презентацию всех снимков';
      slideBtn.addEventListener('click', () => {
        openPresentation({ autoplay: true, gridMode: false, autoLoadMore: true });
      });
      toolbarRight.appendChild(slideBtn);
    }

    const sortWrap = document.createElement('label');
    sortWrap.className = 'krp-sort-wrap';
    sortWrap.appendChild(document.createTextNode('Сортировка: '));
    const sortSelect = document.createElement('select');
    sortSelect.className = 'krp-sort-select';
    const optDef = document.createElement('option');
    optDef.value = '';
    optDef.textContent = 'По умолчанию';
    const optDate = document.createElement('option');
    optDate.value = 'DATE';
    optDate.textContent = 'Сначала новые';
    const optPop = document.createElement('option');
    optPop.value = 'POPULARITY';
    optPop.textContent = 'Сначала полезные';
    sortSelect.appendChild(optDef);
    sortSelect.appendChild(optDate);
    sortSelect.appendChild(optPop);
    sortSelect.value = viewState.sort || '';
    sortSelect.addEventListener('change', () => {
      viewState.sort = sortSelect.value;
      loadCustomReviews(mode, true);
    });
    sortWrap.appendChild(sortSelect);
    toolbarRight.appendChild(sortWrap);
    toolbar.appendChild(toolbarRight);
    view.appendChild(toolbar);

    if (viewState.usedFallback) {
      const notice = document.createElement('div');
      notice.className = 'krp-picture-view__notice';
      notice.textContent =
        'Показаны подходящие отзывы среди уже загруженных (серверный фильтр сейчас недоступен). Нажмите «Показать ещё» во вкладке «Все отзывы», чтобы подгрузить больше.';
      view.appendChild(notice);
    }

    if (viewState.items.length > 0) {
      const listEl = document.createElement('div');
      listEl.className = 'krp-picture-view__list';
      for (const review of viewState.items) {
        listEl.appendChild(buildFullReviewCard(review));
      }
      view.appendChild(listEl);
    }

    if (viewState.loading) {
      const loader = document.createElement('div');
      loader.className = 'krp-picture-view__status';
      const spinner = document.createElement('span');
      spinner.className = 'krp-spinner';
      loader.appendChild(spinner);
      loader.appendChild(
        document.createTextNode(
          mode === 'PICTURE' ? 'Загружаем отзывы с фото...' : 'Загружаем отрицательные отзывы...'
        )
      );
      view.appendChild(loader);
    } else if (viewState.items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'krp-picture-view__status';
      empty.textContent =
        mode === 'PICTURE'
          ? 'У этого товара пока нет отзывов с фотографиями.'
          : 'У этого товара пока нет отрицательных отзывов.';
      view.appendChild(empty);
    } else if (viewState.hasMore) {
      const controls = document.createElement('div');
      controls.className = 'reviews__controls krp-picture-view__controls';
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'button _secondary krp-more-btn';
      moreBtn.textContent = mode === 'PICTURE' ? 'Показать ещё с фото' : 'Показать ещё отрицательные';
      moreBtn.addEventListener('click', () => {
        loadCustomReviews(mode, false);
      });
      controls.appendChild(moreBtn);
      view.appendChild(controls);
    }

    updateExtraControls();
    applyFiltersToActiveView();
  }

  // --- Sellers Table: Best Price & Overpay Diff Badges ---

  function enhanceSellersTable() {
    const table = document.querySelector('table.sellers-table__self');
    if (!table) return;

    if (!state.settings.sellerPriceDiff) {
      table.querySelectorAll('.krp-price-diff').forEach((el) => el.remove());
      table.querySelectorAll('.krp-best-price-row').forEach((el) => el.classList.remove('krp-best-price-row'));
      delete table.dataset.krpOffersSig;
      return;
    }

    const rows = Array.from(table.querySelectorAll('tbody tr'));
    if (rows.length < 2) return;

    const entries = [];
    for (const row of rows) {
      const priceEl = row.querySelector('.sellers-table__price-cell-text:not(._installments-price)');
      if (!priceEl) continue;
      // Extract only raw price ignoring any previously injected badge
      const cloneText = Array.from(priceEl.childNodes)
        .filter((n) => !(n.nodeType === Node.ELEMENT_NODE && n.classList.contains('krp-price-diff')))
        .map((n) => n.textContent || '')
        .join(' ');
      const price = parsePriceNumber(cloneText);
      if (price !== null) {
        entries.push({ row, priceEl, price });
      }
    }

    if (entries.length < 2) return;

    const sig = entries.map((e) => e.price).join(',');
    if (table.dataset.krpOffersSig === sig && table.querySelector('.krp-price-diff')) {
      return;
    }
    table.dataset.krpOffersSig = sig;

    const minPrice = Math.min(...entries.map((e) => e.price));
    const maxPrice = Math.max(...entries.map((e) => e.price));

    // Clean previous badges
    table.querySelectorAll('.krp-price-diff').forEach((el) => el.remove());
    table.querySelectorAll('.krp-best-price-row').forEach((el) => el.classList.remove('krp-best-price-row'));

    if (minPrice === maxPrice) return; // All sellers have the exact same price

    for (const { row, priceEl, price } of entries) {
      const badge = document.createElement('span');
      if (price === minPrice) {
        row.classList.add('krp-best-price-row');
        badge.className = 'krp-price-diff krp-price-diff--best';
        badge.textContent = 'Лучшая цена';
      } else {
        const diff = price - minPrice;
        const pct = Math.round((diff / minPrice) * 100);
        badge.className = pct >= 15
          ? 'krp-price-diff krp-price-diff--high'
          : 'krp-price-diff krp-price-diff--mid';
        badge.textContent = `+${formatTenge(diff)}${pct > 0 ? ` (+${pct}%)` : ''}`;
      }
      priceEl.appendChild(badge);
    }
  }

  // --- Product Card Smart Toolbar + Local Price Analytics Studio (v2.4.0) ---

  const RU_MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

  function formatAxisDate(ts) {
    try {
      const d = new Date(ts);
      return `${d.getDate()} ${RU_MONTHS_SHORT[d.getMonth()]}`;
    } catch {
      return '';
    }
  }

  function formatFullDateRu(ts) {
    try {
      const d = new Date(ts);
      return `${d.getDate()} ${RU_MONTHS_SHORT[d.getMonth()]}. ${d.getFullYear()} г.`;
    } catch {
      return formatShortDate(ts);
    }
  }

  function extractProductSnapshotMeta() {
    const titleEl = document.querySelector('h1.item__heading');
    const title = titleEl ? titleEl.textContent.trim() : '';

    let rating = null;
    const ratingValEl = document.querySelector('.item__rating-value');
    if (ratingValEl) {
      const n = Number(String(ratingValEl.textContent || '').replace(',', '.').trim());
      if (Number.isFinite(n) && n > 0) rating = n;
    } else {
      const ratingEl = document.querySelector('.item__rating .rating');
      const m = ratingEl?.className?.match(/(?:^|\s)_(\d{2})(?:\s|$)/);
      if (m) rating = Number(m[1]) / 10;
    }

    let reviewsCount = null;
    const revLink = document.querySelector('.item__rating a');
    const rm = (revLink?.textContent || '').match(/\d[\d\s\u00A0]*/);
    if (rm) {
      const n = Number(rm[0].replace(/[\s\u00A0]/g, ''));
      if (Number.isFinite(n) && n >= 0) reviewsCount = n;
    }

    let img = '';
    const picEl = document.querySelector('.item__slider-pic');
    const rawSrc = picEl ? (picEl.getAttribute('src') || picEl.src || '') : '';
    if (isSafeHttpUrl(rawSrc)) img = rawSrc;

    const cityEl =
      document.querySelector('.current-location__city') ||
      document.querySelector('.city-picker__button-city');
    const city = cityEl ? cityEl.textContent.trim() : '';

    return { title, rating, reviewsCount, img, city };
  }

  function computeMedian(nums) {
    if (!nums.length) return 0;
    const sorted = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
      : sorted[mid];
  }

  function computePriceAnalytics(entry, currentPrice, periodDays = 90) {
    const allPts = Array.isArray(entry?.points) ? entry.points.filter((pt) => pt && Number.isFinite(pt.p)) : [];
    const now = Date.now();
    let pts = allPts;
    if (periodDays > 0 && allPts.length > 0) {
      const cutoff = now - periodDays * 24 * 60 * 60 * 1000;
      const inRange = allPts.filter((pt) => (pt.t || 0) >= cutoff);
      if (inRange.length > 0) pts = inRange;
    }
    if (!pts.length && currentPrice) {
      pts = [{ p: currentPrice, t: now }];
    }

    const effectivePrice = Number.isFinite(currentPrice) && currentPrice > 0
      ? currentPrice
      : (pts[pts.length - 1]?.p || 0);

    let minPoint = pts[0];
    let maxPoint = pts[0];
    for (const pt of pts) {
      if (pt.p < minPoint.p) minPoint = pt;
      if (pt.p > maxPoint.p) maxPoint = pt;
    }

    const uniquePrices = new Set(pts.map((pt) => pt.p));
    const medianPrice = computeMedian(pts.map((pt) => pt.p));

    let prevDistinct = null;
    for (let i = pts.length - 2; i >= 0; i--) {
      if (pts[i].p !== effectivePrice) {
        prevDistinct = pts[i];
        break;
      }
    }

    const diffFromMin = effectivePrice - minPoint.p;
    const pctFromMin = minPoint.p > 0 ? Math.round((diffFromMin / minPoint.p) * 1000) / 10 : 0;
    const diffFromPrev = prevDistinct ? effectivePrice - prevDistinct.p : 0;
    const pctFromPrev = prevDistinct && prevDistinct.p > 0
      ? Math.round((diffFromPrev / prevDistinct.p) * 1000) / 10
      : 0;

    // Rating & reviews growth across recorded points
    const ptsWithReviews = pts.filter((pt) => typeof pt.rv === 'number' && Number.isFinite(pt.rv));
    const ptsWithRating = pts.filter((pt) => typeof pt.r === 'number' && Number.isFinite(pt.r));
    const latestRating = ptsWithRating.length ? ptsWithRating[ptsWithRating.length - 1].r : null;
    const latestReviews = ptsWithReviews.length ? ptsWithReviews[ptsWithReviews.length - 1].rv : null;
    const reviewsDelta = ptsWithReviews.length >= 2
      ? latestReviews - ptsWithReviews[0].rv
      : null;

    let verdict;
    if (uniquePrices.size < 2) {
      verdict = {
        tone: 'neutral',
        icon: '📝',
        title: pts.length > 1 ? 'Цена пока стабильна' : 'Наблюдение начато',
        shortBadge: '',
        desc: pts.length > 1
          ? `Зафиксировано ${pts.length} наблюдений на уровне ${formatTenge(effectivePrice)}. При изменении цены график сразу покажет разницу.`
          : `Мы запомнили цену ${formatTenge(effectivePrice)} локально в вашем браузере. Просматривайте каталог или открывайте товар позже — график и минимум соберутся автоматически.`,
      };
    } else if (diffFromMin <= 0) {
      const belowMedian = medianPrice - effectivePrice;
      verdict = {
        tone: 'great',
        icon: '🔥',
        title: 'Исторический минимум!',
        shortBadge: '🔥 Исторический минимум · График →',
        desc: belowMedian > 0
          ? `Самая низкая зафиксированная цена — на ${formatTenge(belowMedian)} дешевле обычной (${formatTenge(medianPrice)}).`
          : `Самая низкая зафиксированная цена за выбранный период (бывало до ${formatTenge(maxPoint.p)}).`,
      };
    } else if (pctFromMin <= 2.5 || effectivePrice < medianPrice) {
      verdict = {
        tone: 'good',
        icon: '✅',
        title: 'Хорошая цена',
        shortBadge: '',
        desc: `Близко к вашему минимуму (${formatTenge(minPoint.p)} от ${formatFullDateRu(minPoint.t)}). Обычно цена около ${formatTenge(medianPrice)}.`,
      };
    } else {
      verdict = {
        tone: 'wait',
        icon: '⏳',
        title: 'Лучше подождать',
        shortBadge: `⏳ Выше минимума на ${formatTenge(diffFromMin)} (+${pctFromMin}%) · График →`,
        desc: `Сейчас на ${formatTenge(diffFromMin)} (+${pctFromMin}%) дороже вашего минимума (${formatTenge(minPoint.p)} от ${formatFullDateRu(minPoint.t)}). Обычно цена ближе к ${formatTenge(medianPrice)}.`,
      };
    }

    return {
      pts,
      allCount: allPts.length,
      effectivePrice,
      minPoint,
      maxPoint,
      medianPrice,
      prevDistinct,
      diffFromMin,
      pctFromMin,
      diffFromPrev,
      pctFromPrev,
      uniqueCount: uniquePrices.size,
      latestRating,
      latestReviews,
      reviewsDelta,
      firstDate: pts[0]?.t || now,
      lastDate: pts[pts.length - 1]?.t || now,
      verdict,
    };
  }

  function trackLocalPrice(productCode, currentPrice, productTitle) {
    if (!productCode || !currentPrice) return;
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;

    state.priceCurrentValue = currentPrice;
    const trackKey = `${productCode}:${currentPrice}`;
    if (state.priceTrackedForKey === trackKey) return;
    state.priceTrackedForKey = trackKey;

    const snapMeta = extractProductSnapshotMeta();

    chrome.storage.local.get([PRICE_HISTORY_KEY], (res) => {
      const historyMap = (res && res[PRICE_HISTORY_KEY]) || {};
      const now = Date.now();
      const point = { p: currentPrice, t: now };
      if (snapMeta.rating !== null) point.r = snapMeta.rating;
      if (snapMeta.reviewsCount !== null) point.rv = snapMeta.reviewsCount;

      let entry = historyMap[productCode];
      if (!entry || !Array.isArray(entry.points)) {
        entry = {
          title: productTitle || snapMeta.title || '',
          img: snapMeta.img || '',
          city: snapMeta.city || '',
          points: [point],
          minPrice: currentPrice,
          maxPrice: currentPrice,
          updatedAt: now,
        };
      } else {
        const last = entry.points[entry.points.length - 1];
        if (!last || last.p !== currentPrice || now - last.t >= PRICE_SNAPSHOT_INTERVAL_MS) {
          entry.points.push(point);
          if (entry.points.length > MAX_PRICE_POINTS) {
            entry.points = entry.points.slice(-MAX_PRICE_POINTS);
          }
        } else if (last) {
          // Enrich latest point with rating/reviews if previously missing
          if (snapMeta.rating !== null && last.r === undefined) last.r = snapMeta.rating;
          if (snapMeta.reviewsCount !== null && last.rv === undefined) last.rv = snapMeta.reviewsCount;
        }
        const allPrices = entry.points.map((pt) => pt.p);
        entry.minPrice = Math.min(...allPrices);
        entry.maxPrice = Math.max(...allPrices);
        entry.title = productTitle || snapMeta.title || entry.title || '';
        if (snapMeta.img) entry.img = snapMeta.img;
        if (snapMeta.city) entry.city = snapMeta.city;
        entry.updatedAt = now;
      }

      historyMap[productCode] = entry;

      const keys = Object.keys(historyMap);
      if (keys.length > MAX_TRACKED_PRODUCTS) {
        keys
          .sort((a, b) => (historyMap[a].updatedAt || 0) - (historyMap[b].updatedAt || 0))
          .slice(0, keys.length - MAX_TRACKED_PRODUCTS)
          .forEach((oldKey) => delete historyMap[oldKey]);
      }

      state.priceHistoryEntry = entry;
      chrome.storage.local.set({ [PRICE_HISTORY_KEY]: historyMap }, () => {
        updatePriceBadgeInProductBar(currentPrice);
        if (state.priceModalOpen) renderPriceModalContent();
      });
    });
  }

  function updatePriceBadgeInProductBar(currentPrice) {
    const bar = document.querySelector('.krp-product-bar');
    if (!bar) return;
    const priceBtn = bar.querySelector('.krp-pbar__price');
    const verdictBtn = bar.querySelector('.krp-pbar__verdict');
    if (!priceBtn) return;

    const entry = state.priceHistoryEntry;
    if (!entry || !Array.isArray(entry.points) || entry.points.length === 0) {
      priceBtn.hidden = true;
      if (verdictBtn) verdictBtn.hidden = true;
      return;
    }

    const stats = computePriceAnalytics(entry, currentPrice, 0);
    priceBtn.hidden = false;
    priceBtn.classList.remove('is-cheaper', 'is-pricier');

    if (stats.prevDistinct) {
      const diff = stats.diffFromPrev;
      const pct = Math.round(Math.abs(stats.pctFromPrev));
      if (diff < 0) {
        priceBtn.classList.add('is-cheaper');
        priceBtn.textContent = `📉 −${formatTenge(Math.abs(diff))}${pct > 0 ? ` (−${pct}%)` : ''}`;
        priceBtn.title = `Дешевле, чем ${formatShortDate(stats.prevDistinct.t)} (${formatTenge(stats.prevDistinct.p)}). Нажмите для графика и карточки.`;
      } else {
        priceBtn.classList.add('is-pricier');
        priceBtn.textContent = `📈 +${formatTenge(diff)}${pct > 0 ? ` (+${pct}%)` : ''}`;
        priceBtn.title = `Дороже, чем ${formatShortDate(stats.prevDistinct.t)} (${formatTenge(stats.prevDistinct.p)}). Нажмите для графика и карточки.`;
      }
    } else if (stats.pts.length > 1) {
      priceBtn.textContent = '📊 График цены';
      priceBtn.title = `Наблюдений: ${stats.pts.length}. Нажмите для графика и карточки проверки цены.`;
    } else {
      priceBtn.textContent = '🏷️ Цена запомнена';
      priceBtn.title = 'Цена сохранена локально — нажмите для графика и экспорта PNG-карточки.';
    }

    if (verdictBtn) {
      if (stats.verdict.shortBadge) {
        verdictBtn.hidden = false;
        verdictBtn.className = `krp-pbar__verdict is-${stats.verdict.tone}`;
        verdictBtn.textContent = stats.verdict.shortBadge;
      } else {
        verdictBtn.hidden = true;
      }
    }
  }

  // --- Interactive SVG Step-Line Chart Builder ---

  function buildPriceSvgChart(stats) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const wrap = document.createElement('div');
    wrap.className = 'krp-chart-wrap';

    const W = 640;
    const H = 216;
    const padL = 74;
    const padR = 20;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'krp-chart-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'График динамики цены');

    const pts = stats.pts;
    const prices = pts.map((pt) => pt.p);
    let minY = Math.min(...prices);
    let maxY = Math.max(...prices);
    if (minY === maxY) {
      const margin = Math.max(500, Math.round(minY * 0.08));
      minY = Math.max(0, minY - margin);
      maxY = maxY + margin;
    } else {
      const span = maxY - minY;
      minY = Math.max(0, Math.floor(minY - span * 0.14));
      maxY = Math.ceil(maxY + span * 0.14);
    }

    const yFor = (val) => padT + plotH - ((val - minY) / Math.max(1, maxY - minY)) * plotH;
    const tMin = pts[0]?.t || 0;
    const tMax = pts[pts.length - 1]?.t || tMin;
    const xFor = (pt, idx) => {
      if (pts.length === 1) return padL + plotW * 0.5;
      if (tMax > tMin) return padL + ((pt.t - tMin) / (tMax - tMin)) * plotW;
      return padL + (idx / (pts.length - 1)) * plotW;
    };

    // Gradient defs
    const defs = document.createElementNS(SVG_NS, 'defs');
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    const gradId = `krpPriceGrad_${Date.now()}`;
    grad.setAttribute('id', gradId);
    grad.setAttribute('x1', '0');
    grad.setAttribute('y1', '0');
    grad.setAttribute('x2', '0');
    grad.setAttribute('y2', '1');
    const stop1 = document.createElementNS(SVG_NS, 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', '#2563eb');
    stop1.setAttribute('stop-opacity', '0.26');
    const stop2 = document.createElementNS(SVG_NS, 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', '#2563eb');
    stop2.setAttribute('stop-opacity', '0.02');
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    svg.appendChild(defs);

    // Horizontal grid lines + Y labels (4 ticks)
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const val = minY + ((maxY - minY) * i) / ticks;
      const y = yFor(val);
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(padL));
      line.setAttribute('x2', String(W - padR));
      line.setAttribute('y1', y.toFixed(1));
      line.setAttribute('y2', y.toFixed(1));
      line.setAttribute('class', 'krp-chart-grid');
      svg.appendChild(line);

      const lbl = document.createElementNS(SVG_NS, 'text');
      lbl.setAttribute('x', String(padL - 8));
      lbl.setAttribute('y', (y + 4).toFixed(1));
      lbl.setAttribute('text-anchor', 'end');
      lbl.setAttribute('class', 'krp-chart-axis');
      lbl.textContent = formatTenge(val);
      svg.appendChild(lbl);
    }

    const coords = pts.map((pt, idx) => ({
      x: xFor(pt, idx),
      y: yFor(pt.p),
      pt,
      idx,
    }));

    if (coords.length >= 2) {
      // Stepped line (Market Pulse style: step-after)
      let dLine = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 1; i < coords.length; i++) {
        dLine += ` H ${coords[i].x.toFixed(1)} V ${coords[i].y.toFixed(1)}`;
      }
      const baseLineY = (padT + plotH).toFixed(1);
      const dArea = `${dLine} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLineY} L ${coords[0].x.toFixed(1)} ${baseLineY} Z`;

      const areaPath = document.createElementNS(SVG_NS, 'path');
      areaPath.setAttribute('d', dArea);
      areaPath.setAttribute('fill', `url(#${gradId})`);
      svg.appendChild(areaPath);

      const linePath = document.createElementNS(SVG_NS, 'path');
      linePath.setAttribute('d', dLine);
      linePath.setAttribute('fill', 'none');
      linePath.setAttribute('class', 'krp-chart-line');
      svg.appendChild(linePath);
    } else if (coords.length === 1) {
      const baseLine = document.createElementNS(SVG_NS, 'line');
      baseLine.setAttribute('x1', String(padL));
      baseLine.setAttribute('x2', String(W - padR));
      baseLine.setAttribute('y1', coords[0].y.toFixed(1));
      baseLine.setAttribute('y2', coords[0].y.toFixed(1));
      baseLine.setAttribute('class', 'krp-chart-line krp-chart-line--dashed');
      svg.appendChild(baseLine);
    }

    // X-axis labels (up to 4 evenly spaced)
    const xLabelIdxs = coords.length <= 4
      ? coords.map((_, i) => i)
      : [0, Math.floor((coords.length - 1) * 0.33), Math.floor((coords.length - 1) * 0.66), coords.length - 1];
    const seenX = new Set();
    for (const idx of xLabelIdxs) {
      if (seenX.has(idx)) continue;
      seenX.add(idx);
      const c = coords[idx];
      const lbl = document.createElementNS(SVG_NS, 'text');
      lbl.setAttribute('x', c.x.toFixed(1));
      lbl.setAttribute('y', String(H - 8));
      lbl.setAttribute('text-anchor', idx === 0 && coords.length > 1 ? 'start' : idx === coords.length - 1 && coords.length > 1 ? 'end' : 'middle');
      lbl.setAttribute('class', 'krp-chart-axis');
      lbl.textContent = formatAxisDate(c.pt.t);
      svg.appendChild(lbl);
    }

    // Tooltip element
    const tooltip = document.createElement('div');
    tooltip.className = 'krp-chart-tooltip';
    tooltip.hidden = true;

    const minIdx = coords.findIndex((c) => c.pt === stats.minPoint);
    const lastIdx = coords.length - 1;

    // Interactive point dots & hover hit targets
    for (const c of coords) {
      const isMin = c.idx === minIdx && stats.uniqueCount >= 2;
      const isLast = c.idx === lastIdx;

      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', c.x.toFixed(1));
      dot.setAttribute('cy', c.y.toFixed(1));
      dot.setAttribute('r', isLast || isMin ? '5' : '3.2');
      dot.setAttribute(
        'class',
        isMin
          ? 'krp-chart-dot krp-chart-dot--min'
          : isLast
            ? 'krp-chart-dot krp-chart-dot--latest'
            : 'krp-chart-dot'
      );
      svg.appendChild(dot);

      const hit = document.createElementNS(SVG_NS, 'circle');
      hit.setAttribute('cx', c.x.toFixed(1));
      hit.setAttribute('cy', c.y.toFixed(1));
      hit.setAttribute('r', '14');
      hit.setAttribute('fill', 'transparent');
      hit.style.cursor = 'pointer';

      const showTip = () => {
        tooltip.hidden = false;
        tooltip.textContent = '';

        const dateEl = document.createElement('div');
        dateEl.className = 'krp-chart-tooltip__date';
        dateEl.textContent = formatFullDateRu(c.pt.t);
        tooltip.appendChild(dateEl);

        const priceLine = document.createElement('div');
        priceLine.className = 'krp-chart-tooltip__price';
        priceLine.textContent = `Цена: ${formatTenge(c.pt.p)}`;
        tooltip.appendChild(priceLine);

        if (typeof c.pt.r === 'number') {
          const rLine = document.createElement('div');
          rLine.textContent = `Рейтинг: ★ ${c.pt.r.toFixed(1)}`;
          tooltip.appendChild(rLine);
        }
        if (typeof c.pt.rv === 'number') {
          const rvLine = document.createElement('div');
          rvLine.textContent = `Отзывы: ${c.pt.rv.toLocaleString('ru-RU')}`;
          tooltip.appendChild(rvLine);
        }

        const pctX = (c.x / W) * 100;
        const pctY = (c.y / H) * 100;
        tooltip.style.left = `${Math.max(14, Math.min(82, pctX))}%`;
        tooltip.style.top = `${Math.max(8, pctY - 12)}%`;
      };

      hit.addEventListener('mouseenter', showTip);
      hit.addEventListener('click', showTip);
      svg.appendChild(hit);
    }

    svg.addEventListener('mouseleave', () => {
      tooltip.hidden = true;
    });

    wrap.appendChild(svg);
    wrap.appendChild(tooltip);

    if (coords.length === 1) {
      const hint = document.createElement('div');
      hint.className = 'krp-chart-hint';
      hint.textContent = '1 точка в истории · Листайте каталог или возвращайтесь к товару позже — линия построится автоматически.';
      wrap.appendChild(hint);
    }

    return wrap;
  }

  // --- Shareable PNG Price Card Generator (100% Local Canvas, CORS-safe) ---

  function loadCorsSafeImage(url) {
    return new Promise((resolve) => {
      if (!isSafeHttpUrl(url)) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 3200);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 ? img : null);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  }

  function canvasRoundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = w;
        if (lines.length >= maxLines - 1) break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
      lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:\s]+$/, '')}…`;
    }
    return lines;
  }

  async function renderShareCardBlob(entry, stats) {
    const W = 900;
    const H = 1040;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Outer background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#f3f6fb');
    bgGrad.addColorStop(1, '#e8eef7');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Main white card
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.10)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    canvasRoundRect(ctx, 44, 44, W - 88, H - 88, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    canvasRoundRect(ctx, 44, 44, W - 88, H - 88, 28);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();

    const cx = 92;
    const cw = W - 184;

    // Header: Kaspi Plus brand + Verdict badge
    canvasRoundRect(ctx, cx, 88, 42, 42, 11);
    ctx.fillStyle = '#f14635';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('K+', cx + 21, 117);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 28px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Kaspi Plus', cx + 56, 108);
    ctx.fillStyle = '#64748b';
    ctx.font = '500 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Локальная проверка цены на Kaspi.kz', cx + 56, 132);

    // Verdict Pill top-right
    const toneColors = {
      great: { bg: '#e6f9ef', border: '#9ce2be', text: '#0f7a44' },
      good: { bg: '#e9f4fe', border: '#a8d5f7', text: '#0369a1' },
      wait: { bg: '#fff4e0', border: '#f7d288', text: '#b45309' },
      neutral: { bg: '#f1f5f9', border: '#cbd5e1', text: '#475569' },
    };
    const tc = toneColors[stats.verdict.tone] || toneColors.neutral;
    const badgeLabel = `${stats.verdict.icon} ${stats.verdict.title}`;
    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
    const bw = Math.min(310, ctx.measureText(badgeLabel).width + 32);
    const bx = W - 92 - bw;
    canvasRoundRect(ctx, bx, 88, bw, 40, 12);
    ctx.fillStyle = tc.bg;
    ctx.fill();
    ctx.strokeStyle = tc.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = tc.text;
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, bx + bw / 2, 114);
    ctx.textAlign = 'left';

    // Big hero delta / price headline
    let heroMain = formatTenge(stats.effectivePrice);
    let heroSub = `Текущая цена · ${entry.city || 'Kaspi.kz'}`;
    let heroColor = '#0f172a';

    if (stats.uniqueCount >= 2 && stats.diffFromMin > 0) {
      heroMain = `+${stats.pctFromMin}%`;
      heroSub = `выше зафиксированного минимума (+${formatTenge(stats.diffFromMin)})`;
      heroColor = stats.verdict.tone === 'wait' ? '#d97706' : '#0369a1';
    } else if (stats.uniqueCount >= 2 && stats.diffFromMin <= 0) {
      heroMain = 'Минимум!';
      heroSub = `Ниже максимума на ${formatTenge(stats.maxPoint.p - stats.effectivePrice)}`;
      heroColor = '#10b981';
    }

    ctx.fillStyle = heroColor;
    ctx.font = '800 68px "Segoe UI", Arial, sans-serif';
    ctx.fillText(heroMain, cx, 232);
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
    ctx.fillText(heroSub, cx, 268);

    // Product info row (photo + title)
    const prodY = 304;
    canvasRoundRect(ctx, cx, prodY, cw, 162, 18);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Product thumbnail
    const thumbX = cx + 18;
    const thumbY = prodY + 18;
    const thumbS = 126;
    canvasRoundRect(ctx, thumbX, thumbY, thumbS, thumbS, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    const loadedImg = await loadCorsSafeImage(entry.img || '');
    if (loadedImg) {
      const scale = Math.min((thumbS - 16) / loadedImg.naturalWidth, (thumbS - 16) / loadedImg.naturalHeight);
      const dw = loadedImg.naturalWidth * scale;
      const dh = loadedImg.naturalHeight * scale;
      ctx.drawImage(loadedImg, thumbX + (thumbS - dw) / 2, thumbY + (thumbS - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🛍️', thumbX + thumbS / 2, thumbY + thumbS / 2 + 15);
      ctx.textAlign = 'left';
    }

    // Product title & rating
    const textX = thumbX + thumbS + 24;
    const textW = cw - (textX - cx) - 20;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    const titleLines = wrapCanvasText(ctx, entry.title || 'Товар на Kaspi.kz', textW, 3);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, textX, prodY + 48 + i * 31);
    });

    if (stats.latestRating !== null || stats.latestReviews !== null) {
      const metaParts = [];
      if (stats.latestRating !== null) metaParts.push(`★ ${stats.latestRating.toFixed(1)}`);
      if (stats.latestReviews !== null) metaParts.push(`${stats.latestReviews.toLocaleString('ru-RU')} отзывов`);
      ctx.fillStyle = '#64748b';
      ctx.font = '600 18px "Segoe UI", Arial, sans-serif';
      ctx.fillText(metaParts.join('  •  '), textX, prodY + 144);
    }

    // 3 KPI boxes
    const kpiY = 492;
    const kpiGap = 16;
    const kpiW = (cw - kpiGap * 2) / 3;
    const kpiH = 114;
    const kpis = [
      { label: 'СЕЙЧАС', value: formatTenge(stats.effectivePrice), sub: formatFullDateRu(stats.lastDate), highlight: false },
      { label: 'МИН. ЗА ПЕРИОД', value: formatTenge(stats.minPoint.p), sub: formatFullDateRu(stats.minPoint.t), highlight: true },
      { label: 'ОБЫЧНО (МЕДИАНА)', value: formatTenge(stats.medianPrice), sub: `Наблюдений: ${stats.pts.length}`, highlight: false },
    ];
    kpis.forEach((k, idx) => {
      const kx = cx + idx * (kpiW + kpiGap);
      canvasRoundRect(ctx, kx, kpiY, kpiW, kpiH, 16);
      ctx.fillStyle = k.highlight ? '#ecfdf5' : '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = k.highlight ? '#a7f3d0' : '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = k.highlight ? '#047857' : '#64748b';
      ctx.font = 'bold 14px "Segoe UI", Arial, sans-serif';
      ctx.fillText(k.label, kx + 18, kpiY + 30);

      ctx.fillStyle = k.highlight ? '#065f46' : '#0f172a';
      ctx.font = '800 28px "Segoe UI", Arial, sans-serif';
      ctx.fillText(k.value, kx + 18, kpiY + 68);

      ctx.fillStyle = '#64748b';
      ctx.font = '500 14px "Segoe UI", Arial, sans-serif';
      ctx.fillText(k.sub, kx + 18, kpiY + 95);
    });

    // Mini step chart box
    const chartBoxY = 632;
    const chartBoxH = 224;
    canvasRoundRect(ctx, cx, chartBoxY, cw, chartBoxH, 18);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    const periodLabel = state.pricePeriodDays === 30 ? '30 дней' : state.pricePeriodDays === 90 ? '90 дней' : 'всё время';
    ctx.fillText(`Динамика цены (${periodLabel})`, cx + 22, chartBoxY + 34);

    const pLeft = cx + 24;
    const pRight = cx + cw - 24;
    const pTop = chartBoxY + 56;
    const pBottom = chartBoxY + chartBoxH - 28;
    const pts = stats.pts;
    const pVals = pts.map((pt) => pt.p);
    let cMin = Math.min(...pVals);
    let cMax = Math.max(...pVals);
    if (cMin === cMax) {
      const m = Math.max(500, Math.round(cMin * 0.08));
      cMin = Math.max(0, cMin - m);
      cMax += m;
    }
    const cyFor = (v) => pBottom - ((v - cMin) / Math.max(1, cMax - cMin)) * (pBottom - pTop);
    const t0 = pts[0]?.t || 0;
    const t1 = pts[pts.length - 1]?.t || t0;
    const cxFor = (pt, i) => pts.length === 1
      ? (pLeft + pRight) / 2
      : t1 > t0
        ? pLeft + ((pt.t - t0) / (t1 - t0)) * (pRight - pLeft)
        : pLeft + (i / (pts.length - 1)) * (pRight - pLeft);

    // Subtle chart grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 2; g++) {
      const gy = pTop + ((pBottom - pTop) * g) / 2;
      ctx.beginPath();
      ctx.moveTo(pLeft, gy);
      ctx.lineTo(pRight, gy);
      ctx.stroke();
    }

    const cPts = pts.map((pt, i) => ({ x: cxFor(pt, i), y: cyFor(pt.p), pt, i }));
    if (cPts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(cPts[0].x, cPts[0].y);
      for (let i = 1; i < cPts.length; i++) {
        ctx.lineTo(cPts[i].x, cPts[i - 1].y);
        ctx.lineTo(cPts[i].x, cPts[i].y);
      }
      ctx.lineTo(cPts[cPts.length - 1].x, pBottom);
      ctx.lineTo(cPts[0].x, pBottom);
      ctx.closePath();
      const areaG = ctx.createLinearGradient(0, pTop, 0, pBottom);
      areaG.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
      areaG.addColorStop(1, 'rgba(37, 99, 235, 0.01)');
      ctx.fillStyle = areaG;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cPts[0].x, cPts[0].y);
      for (let i = 1; i < cPts.length; i++) {
        ctx.lineTo(cPts[i].x, cPts[i - 1].y);
        ctx.lineTo(cPts[i].x, cPts[i].y);
      }
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (cPts.length === 1) {
      ctx.beginPath();
      ctx.setLineDash([8, 6]);
      ctx.moveTo(pLeft, cPts[0].y);
      ctx.lineTo(pRight, cPts[0].y);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Min & latest markers on canvas
    const cMinIdx = cPts.findIndex((c) => c.pt === stats.minPoint);
    if (cMinIdx >= 0 && stats.uniqueCount >= 2) {
      ctx.beginPath();
      ctx.arc(cPts[cMinIdx].x, cPts[cMinIdx].y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#10b981';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const cLast = cPts[cPts.length - 1];
    if (cLast) {
      ctx.beginPath();
      ctx.arc(cLast.x, cLast.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#f14635';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Footer
    const footY = 894;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, footY);
    ctx.lineTo(cx + cw, footY);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '500 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Данные: ${entry.city || 'Kaspi.kz'} · обновлено ${formatFullDateRu(Date.now())}`, cx, footY + 34);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Kaspi Plus · github.com/nedostupen/kaspi-plus · @the_nedostup', cx, footY + 62);

    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob || null), 'image/png');
      } catch {
        resolve(null);
      }
    });
  }

  // --- Rich Price Analytics Modal ---

  let priceModalRoot = null;

  function closePriceModal() {
    state.priceModalOpen = false;
    if (priceModalRoot) {
      priceModalRoot.hidden = true;
    }
    document.documentElement?.classList?.remove('krp-price-modal-open');
  }

  function openPriceModal() {
    if (!state.priceHistoryEntry) return;
    state.priceModalOpen = true;
    ensurePriceModal();
    renderPriceModalContent();
    priceModalRoot.hidden = false;
    document.documentElement?.classList?.add('krp-price-modal-open');
  }

  function ensurePriceModal() {
    if (priceModalRoot) return;
    const root = document.createElement('div');
    root.className = 'krp-price-modal';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'История и динамика цены');

    const backdrop = document.createElement('div');
    backdrop.className = 'krp-price-modal__backdrop';
    backdrop.addEventListener('click', closePriceModal);

    const dialog = document.createElement('div');
    dialog.className = 'krp-price-modal__dialog';

    root.appendChild(backdrop);
    root.appendChild(dialog);
    document.body.appendChild(root);
    priceModalRoot = root;

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.priceModalOpen) {
        closePriceModal();
      }
    });
  }

  function renderPriceModalContent() {
    if (!priceModalRoot || !state.priceHistoryEntry) return;
    const dialog = priceModalRoot.querySelector('.krp-price-modal__dialog');
    if (!dialog) return;

    const entry = state.priceHistoryEntry;
    const currentPrice = state.priceCurrentValue || entry.points[entry.points.length - 1]?.p || 0;
    const stats = computePriceAnalytics(entry, currentPrice, state.pricePeriodDays);

    dialog.textContent = '';

    // 1. Header
    const header = document.createElement('div');
    header.className = 'krp-pm__header';
    const headText = document.createElement('div');
    headText.className = 'krp-pm__head-text';
    const titleEl = document.createElement('h3');
    titleEl.className = 'krp-pm__title';
    titleEl.textContent = entry.title || 'История цены товара';
    const subEl = document.createElement('div');
    subEl.className = 'krp-pm__subtitle';
    const subParts = [];
    if (entry.city) subParts.push(entry.city);
    subParts.push(`Локальных записей: ${stats.allCount}`);
    subParts.push(`обновлено ${formatFullDateRu(stats.lastDate)}`);
    subEl.textContent = subParts.join(' · ');
    headText.appendChild(titleEl);
    headText.appendChild(subEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'krp-pm__close';
    closeBtn.setAttribute('aria-label', 'Закрыть');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', closePriceModal);

    header.appendChild(headText);
    header.appendChild(closeBtn);
    dialog.appendChild(header);

    // 2. Verdict banner
    const verdictBox = document.createElement('div');
    verdictBox.className = `krp-pm__verdict is-${stats.verdict.tone}`;
    const vTitle = document.createElement('div');
    vTitle.className = 'krp-pm__verdict-title';
    vTitle.textContent = `${stats.verdict.icon} ${stats.verdict.title}`;
    const vDesc = document.createElement('div');
    vDesc.className = 'krp-pm__verdict-desc';
    vDesc.textContent = stats.verdict.desc;
    verdictBox.appendChild(vTitle);
    verdictBox.appendChild(vDesc);
    dialog.appendChild(verdictBox);

    // 3. 3 KPI Cards (Сейчас / Мин. за период / Обычно - медиана)
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'krp-pm__kpis';

    const kpiNow = document.createElement('div');
    kpiNow.className = 'krp-pm__kpi';
    const kpiNowLabel = document.createElement('div');
    kpiNowLabel.className = 'krp-pm__kpi-label';
    kpiNowLabel.textContent = 'СЕЙЧАС';
    const kpiNowVal = document.createElement('div');
    kpiNowVal.className = 'krp-pm__kpi-val';
    kpiNowVal.textContent = formatTenge(stats.effectivePrice);
    kpiNow.appendChild(kpiNowLabel);
    kpiNow.appendChild(kpiNowVal);
    if (stats.uniqueCount >= 2 && stats.diffFromMin > 0) {
      const pill = document.createElement('span');
      pill.className = 'krp-pm__kpi-pill is-warn';
      pill.textContent = `▲ +${stats.pctFromMin}% от минимума`;
      kpiNow.appendChild(pill);
    } else if (stats.prevDistinct && stats.diffFromPrev < 0) {
      const pill = document.createElement('span');
      pill.className = 'krp-pm__kpi-pill is-good';
      pill.textContent = `▼ ${Math.abs(stats.pctFromPrev)}% (упала)`;
      kpiNow.appendChild(pill);
    } else {
      const sub = document.createElement('div');
      sub.className = 'krp-pm__kpi-sub';
      sub.textContent = formatFullDateRu(stats.lastDate);
      kpiNow.appendChild(sub);
    }

    const kpiMin = document.createElement('div');
    kpiMin.className = 'krp-pm__kpi krp-pm__kpi--min';
    const kpiMinLabel = document.createElement('div');
    kpiMinLabel.className = 'krp-pm__kpi-label';
    kpiMinLabel.textContent = state.pricePeriodDays ? `МИН. ЗА ${state.pricePeriodDays} ДНЕЙ` : 'МИН. ЗА ВСЁ ВРЕМЯ';
    const kpiMinVal = document.createElement('div');
    kpiMinVal.className = 'krp-pm__kpi-val';
    kpiMinVal.textContent = formatTenge(stats.minPoint.p);
    const kpiMinSub = document.createElement('div');
    kpiMinSub.className = 'krp-pm__kpi-sub';
    kpiMinSub.textContent = formatFullDateRu(stats.minPoint.t);
    kpiMin.appendChild(kpiMinLabel);
    kpiMin.appendChild(kpiMinVal);
    kpiMin.appendChild(kpiMinSub);

    const kpiMed = document.createElement('div');
    kpiMed.className = 'krp-pm__kpi';
    const kpiMedLabel = document.createElement('div');
    kpiMedLabel.className = 'krp-pm__kpi-label';
    kpiMedLabel.textContent = 'ОБЫЧНО (МЕДИАНА)';
    const kpiMedVal = document.createElement('div');
    kpiMedVal.className = 'krp-pm__kpi-val';
    kpiMedVal.textContent = formatTenge(stats.medianPrice);
    const kpiMedSub = document.createElement('div');
    kpiMedSub.className = 'krp-pm__kpi-sub';
    kpiMedSub.textContent = `Макс: ${formatTenge(stats.maxPoint.p)}`;
    kpiMed.appendChild(kpiMedLabel);
    kpiMed.appendChild(kpiMedVal);
    kpiMed.appendChild(kpiMedSub);

    kpiGrid.appendChild(kpiNow);
    kpiGrid.appendChild(kpiMin);
    kpiGrid.appendChild(kpiMed);
    dialog.appendChild(kpiGrid);

    // 4. Period switcher tabs
    const periodRow = document.createElement('div');
    periodRow.className = 'krp-pm__periods';
    for (const [days, label] of [[30, '30 дней'], [90, '90 дней'], [0, 'Всё время']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `krp-pm__period-btn${state.pricePeriodDays === days ? ' is-active' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        state.pricePeriodDays = days;
        renderPriceModalContent();
      });
      periodRow.appendChild(btn);
    }
    const localNote = document.createElement('span');
    localNote.className = 'krp-pm__local-note';
    localNote.textContent = 'Локальные данные вашего браузера (без серверов)';
    periodRow.appendChild(localNote);
    dialog.appendChild(periodRow);

    // 5. Interactive SVG Step Chart
    dialog.appendChild(buildPriceSvgChart(stats));

    // 6. Rating & Reviews snapshot bar (if recorded)
    if (stats.latestRating !== null || stats.latestReviews !== null) {
      const revRow = document.createElement('div');
      revRow.className = 'krp-pm__stats-row';
      if (stats.latestRating !== null) {
        const s = document.createElement('span');
        s.textContent = `★ Рейтинг: ${stats.latestRating.toFixed(1)}`;
        revRow.appendChild(s);
      }
      if (stats.latestReviews !== null) {
        const s = document.createElement('span');
        const deltaTxt = stats.reviewsDelta !== null && stats.reviewsDelta !== 0
          ? ` (${stats.reviewsDelta > 0 ? '+' : ''}${stats.reviewsDelta} за период)`
          : '';
        s.textContent = `💬 Отзывы: ${stats.latestReviews.toLocaleString('ru-RU')}${deltaTxt}`;
        revRow.appendChild(s);
      }
      dialog.appendChild(revRow);
    }

    // 7. Share Price Check Card Bar (Download PNG / Copy Image / Telegram)
    const shareBar = document.createElement('div');
    shareBar.className = 'krp-pm__share';

    const shareInfo = document.createElement('div');
    shareInfo.className = 'krp-pm__share-info';
    const shareTitle = document.createElement('strong');
    shareTitle.textContent = 'Поделиться карточкой цены';
    const shareSub = document.createElement('span');
    shareSub.textContent = 'Красивая PNG-карточка для друзей и чатов — генерируется локально';
    shareInfo.appendChild(shareTitle);
    shareInfo.appendChild(shareSub);

    const shareActions = document.createElement('div');
    shareActions.className = 'krp-pm__share-actions';

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'krp-pm__btn krp-pm__btn--primary';
    dlBtn.textContent = '🖼 Скачать PNG';
    dlBtn.addEventListener('click', async () => {
      dlBtn.disabled = true;
      dlBtn.textContent = 'Готовим PNG…';
      const blob = await renderShareCardBlob(entry, stats);
      dlBtn.disabled = false;
      if (!blob) {
        dlBtn.textContent = 'Ошибка PNG';
        setTimeout(() => { dlBtn.textContent = '🖼 Скачать PNG'; }, 1800);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kaspi-price-${state.productCode || 'card'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      dlBtn.textContent = '✓ Скачано';
      setTimeout(() => { dlBtn.textContent = '🖼 Скачать PNG'; }, 1800);
    });

    const copyImgBtn = document.createElement('button');
    copyImgBtn.type = 'button';
    copyImgBtn.className = 'krp-pm__btn';
    copyImgBtn.textContent = '📋 Копировать';
    copyImgBtn.title = 'Скопировать PNG-карточку в буфер обмена (Ctrl+V в Telegram/WhatsApp)';
    copyImgBtn.addEventListener('click', async () => {
      copyImgBtn.disabled = true;
      copyImgBtn.textContent = 'Копируем…';
      const blob = await renderShareCardBlob(entry, stats);
      copyImgBtn.disabled = false;
      try {
        if (blob && navigator.clipboard && typeof window.ClipboardItem === 'function') {
          await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
          copyImgBtn.textContent = '✓ Скопировано';
        } else {
          copyImgBtn.textContent = 'Скачайте PNG';
        }
      } catch {
        copyImgBtn.textContent = 'Скачайте PNG';
      }
      setTimeout(() => { copyImgBtn.textContent = '📋 Копировать'; }, 1900);
    });

    const tgBtn = document.createElement('button');
    tgBtn.type = 'button';
    tgBtn.className = 'krp-pm__btn';
    tgBtn.textContent = '✈️ Telegram';
    tgBtn.addEventListener('click', () => {
      const cleanUrl = buildCleanProductUrl();
      const summaryLines = [
        `${entry.title || 'Товар на Kaspi.kz'}`,
        `Цена сейчас: ${formatTenge(stats.effectivePrice)}`,
      ];
      if (stats.uniqueCount >= 2) {
        summaryLines.push(`Минимум: ${formatTenge(stats.minPoint.p)} (${formatFullDateRu(stats.minPoint.t)}) · Медиана: ${formatTenge(stats.medianPrice)}`);
      }
      const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(cleanUrl)}&text=${encodeURIComponent(summaryLines.join('\n'))}`;
      window.open(tgUrl, '_blank', 'noopener,noreferrer');
    });

    shareActions.appendChild(dlBtn);
    shareActions.appendChild(copyImgBtn);
    shareActions.appendChild(tgBtn);

    shareBar.appendChild(shareInfo);
    shareBar.appendChild(shareActions);
    dialog.appendChild(shareBar);

    // 8. Recent observations list (collapsible details)
    const details = document.createElement('details');
    details.className = 'krp-pm__history-details';
    const summaryEl = document.createElement('summary');
    summaryEl.textContent = `Журнал наблюдений (${stats.pts.length})`;
    details.appendChild(summaryEl);

    const list = document.createElement('ul');
    list.className = 'krp-price-popover__list';
    for (const pt of stats.pts.slice(-12).reverse()) {
      const li = document.createElement('li');
      const dSpan = document.createElement('span');
      dSpan.textContent = formatFullDateRu(pt.t);
      const vSpan = document.createElement('strong');
      vSpan.textContent = formatTenge(pt.p);
      li.appendChild(dSpan);
      li.appendChild(vSpan);
      list.appendChild(li);
    }
    details.appendChild(list);
    dialog.appendChild(details);
  }

  function jumpToReviewsSection(openPictureMode = false) {
    const reviewsTab = document.querySelector('li.tabs-content__tab[data-tab="reviews"]');
    if (reviewsTab) {
      if (!reviewsTab.classList.contains('_active')) {
        reviewsTab.click();
      }
      if (openPictureMode) {
        // Wait until Kaspi's initial reviews XHR finishes & .reviews__panels renders!
        if (state.initialReviewsLoaded && document.querySelector('.reviews__panels')) {
          setCustomMode('PICTURE');
        } else {
          state.pendingJumpToPicture = true;
        }
      }
      const tabsEl = document.querySelector('.tabs-content');
      if (tabsEl && typeof tabsEl.scrollIntoView === 'function') {
        tabsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  function findProductBarAnchor() {
    const desc = document.querySelector('.item__description');
    if (desc) {
      const buttons = desc.querySelectorAll('button, a');
      for (const btn of buttons) {
        const txt = (btn.textContent || '').trim();
        if (/открыть в приложении|қосымшасында ашу/i.test(txt)) {
          return { parent: btn.parentNode || desc, afterEl: btn };
        }
      }
      const appBtn = desc.querySelector('button.button._red._white, .item__app-link');
      if (appBtn) {
        return { parent: appBtn.parentNode || desc, afterEl: appBtn };
      }
      return { parent: desc, afterEl: null };
    }
    const rightCol = document.querySelector('.item__inner-right') || document.querySelector('.item__rating');
    return rightCol ? { parent: rightCol, afterEl: null } : null;
  }

  function enhanceProductHeader() {
    const existingBar = document.querySelector('.krp-product-bar');
    if (!state.settings.productTools) {
      if (existingBar) existingBar.remove();
      return;
    }

    const anchor = findProductBarAnchor();
    if (!anchor || !anchor.parent) return;

    const productCode = state.productCode || extractProductCodeFromUrl(window.location.href);
    const titleEl = document.querySelector('h1.item__heading');
    const priceEl = document.querySelector('.item__price-once');
    const currentPrice = priceEl ? parsePriceNumber(priceEl.textContent) : null;

    let bar = existingBar;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'krp-product-bar';

      if (productCode) {
        const skuBtn = document.createElement('button');
        skuBtn.type = 'button';
        skuBtn.className = 'krp-pbar__btn krp-pbar__sku';
        skuBtn.textContent = `📋 ${productCode}`;
        skuBtn.title = `Скопировать код товара: ${productCode}`;
        skuBtn.addEventListener('click', () => {
          navigator.clipboard?.writeText(productCode).then(() => {
            skuBtn.textContent = '✓ Скопирован';
            setTimeout(() => {
              skuBtn.textContent = `📋 ${productCode}`;
            }, 1400);
          }).catch(() => {});
        });
        bar.appendChild(skuBtn);
      }

      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'krp-pbar__btn';
      linkBtn.textContent = '🔗 Чистая ссылка';
      linkBtn.title = 'Скопировать короткую ссылку на товар без лишних параметров';
      linkBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(buildCleanProductUrl()).then(() => {
          linkBtn.textContent = '✓ Скопирована';
          setTimeout(() => {
            linkBtn.textContent = '🔗 Чистая ссылка';
          }, 1400);
        }).catch(() => {});
      });
      bar.appendChild(linkBtn);

      const photoJumpBtn = document.createElement('button');
      photoJumpBtn.type = 'button';
      photoJumpBtn.className = 'krp-pbar__btn krp-pbar__btn--accent';
      photoJumpBtn.textContent = '📷 Фото из отзывов';
      photoJumpBtn.title = 'Перейти сразу к отзывам с фотографиями';
      photoJumpBtn.addEventListener('click', () => {
        jumpToReviewsSection(true);
      });
      bar.appendChild(photoJumpBtn);

      const priceBtn = document.createElement('button');
      priceBtn.type = 'button';
      priceBtn.className = 'krp-pbar__btn krp-pbar__price';
      priceBtn.hidden = true;
      priceBtn.addEventListener('click', () => {
        openPriceModal();
      });
      bar.appendChild(priceBtn);

      const verdictBtn = document.createElement('button');
      verdictBtn.type = 'button';
      verdictBtn.className = 'krp-pbar__verdict';
      verdictBtn.hidden = true;
      verdictBtn.addEventListener('click', () => {
        openPriceModal();
      });
      bar.appendChild(verdictBtn);

      if (anchor.afterEl && anchor.afterEl.nextSibling) {
        anchor.parent.insertBefore(bar, anchor.afterEl.nextSibling);
      } else {
        anchor.parent.appendChild(bar);
      }
    } else if (bar.parentNode !== anchor.parent) {
      if (anchor.afterEl && anchor.afterEl.nextSibling) {
        anchor.parent.insertBefore(bar, anchor.afterEl.nextSibling);
      } else {
        anchor.parent.appendChild(bar);
      }
    }

    if (productCode && currentPrice) {
      trackLocalPrice(productCode, currentPrice, titleEl ? titleEl.textContent.trim() : '');
      updatePriceBadgeInProductBar(currentPrice);
    }
  }

  function handleAutoJumpHash() {
    if (state.autoJumpHandled) return;
    if (window.location.hash !== '#krp-open-reviews') return;
    const reviewsTab = document.querySelector('li.tabs-content__tab[data-tab="reviews"]');
    if (!reviewsTab) return;
    state.autoJumpHandled = true;
    jumpToReviewsSection(true);
  }

  // --- Cinema Lightbox & Photo Presentation Studio (Slideshow, Fullscreen, Zoom/Pan, Rotate, Grid Wall) ---

  const lightbox = {
    root: null,
    dialogEl: null,
    stageEl: null,
    ambientEl: null,
    progressEl: null,
    imgEl: null,
    spinnerEl: null,
    counterEl: null,
    authorEl: null,
    metaEl: null,
    commentEl: null,
    originalLink: null,
    prevBtn: null,
    nextBtn: null,
    thumbsEl: null,
    gridEl: null,
    playBtn: null,
    speedSelect: null,
    gridBtn: null,
    zoomLabelEl: null,
    fsBtn: null,
    loadMoreBtn: null,
    /** @type {Array<{img: object, review: object}>} */
    slides: [],
    index: 0,
    isOpen: false,
    isAllPhotos: false,
    isPlaying: false,
    intervalMs: 3500,
    playTimer: null,
    gridMode: false,
    zoom: 1,
    rotation: 0,
    panX: 0,
    panY: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    loadingMore: false,
  };

  function resetLightboxTransform() {
    lightbox.zoom = 1;
    lightbox.rotation = 0;
    lightbox.panX = 0;
    lightbox.panY = 0;
    applyLightboxTransform();
  }

  function applyLightboxTransform() {
    if (!lightbox.imgEl) return;
    lightbox.imgEl.style.transform =
      `translate3d(${lightbox.panX}px, ${lightbox.panY}px, 0) scale(${lightbox.zoom}) rotate(${lightbox.rotation}deg)`;
    lightbox.imgEl.classList.toggle('is-zoomed', lightbox.zoom > 1);
    if (lightbox.zoomLabelEl) {
      lightbox.zoomLabelEl.textContent = `${Math.round(lightbox.zoom * 100)}%`;
    }
  }

  function setLightboxZoom(nextZoom) {
    const clamped = Math.max(1, Math.min(3.5, Math.round(nextZoom * 100) / 100));
    lightbox.zoom = clamped;
    if (clamped <= 1) {
      lightbox.panX = 0;
      lightbox.panY = 0;
    }
    applyLightboxTransform();
  }

  function rotateLightboxImage() {
    lightbox.rotation = (lightbox.rotation + 90) % 360;
    applyLightboxTransform();
  }

  function restartProgressBar() {
    if (!lightbox.progressEl) return;
    lightbox.progressEl.style.transition = 'none';
    lightbox.progressEl.style.width = '0%';
    if (!lightbox.isPlaying) return;
    // Force layout reflow so CSS transition restarts cleanly
    void lightbox.progressEl.offsetWidth;
    lightbox.progressEl.style.transition = `width ${lightbox.intervalMs}ms linear`;
    lightbox.progressEl.style.width = '100%';
  }

  function updatePlayButtonUi() {
    if (!lightbox.playBtn) return;
    lightbox.playBtn.classList.toggle('is-active', lightbox.isPlaying);
    lightbox.playBtn.textContent = lightbox.isPlaying ? '⏸ Пауза' : '▶ Слайд-шоу';
    lightbox.playBtn.setAttribute('aria-pressed', lightbox.isPlaying ? 'true' : 'false');
  }

  function startSlideshow() {
    if (lightbox.slides.length < 2) return;
    if (lightbox.gridMode) setLightboxGridMode(false);
    stopSlideshow();
    lightbox.isPlaying = true;
    updatePlayButtonUi();
    restartProgressBar();
    lightbox.playTimer = setInterval(() => {
      if (!lightbox.isOpen || !lightbox.isPlaying) {
        stopSlideshow();
        return;
      }
      stepLightbox(1, true);
    }, lightbox.intervalMs);
  }

  function stopSlideshow() {
    if (lightbox.playTimer) {
      clearInterval(lightbox.playTimer);
      lightbox.playTimer = null;
    }
    lightbox.isPlaying = false;
    updatePlayButtonUi();
    if (lightbox.progressEl) {
      lightbox.progressEl.style.transition = 'none';
      lightbox.progressEl.style.width = '0%';
    }
  }

  function toggleSlideshow() {
    if (lightbox.isPlaying) stopSlideshow();
    else startSlideshow();
  }

  function toggleFullscreen() {
    if (!lightbox.root) return;
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen?.();
      } else {
        lightbox.root.requestFullscreen?.();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  }

  function setLightboxGridMode(enabled) {
    lightbox.gridMode = Boolean(enabled);
    if (lightbox.gridMode && lightbox.isPlaying) {
      stopSlideshow();
    }
    if (lightbox.dialogEl) {
      lightbox.dialogEl.classList.toggle('is-grid-mode', lightbox.gridMode);
    }
    if (lightbox.gridBtn) {
      lightbox.gridBtn.classList.toggle('is-active', lightbox.gridMode);
    }
    if (lightbox.gridEl) {
      lightbox.gridEl.hidden = !lightbox.gridMode;
      if (lightbox.gridMode) {
        renderLightboxGrid();
      }
    }
  }

  function renderLightboxGrid() {
    if (!lightbox.gridEl) return;
    lightbox.gridEl.textContent = '';

    const gridWrap = document.createElement('div');
    gridWrap.className = 'krp-lightbox__grid-items';

    lightbox.slides.forEach((slide, idx) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'krp-lightbox__grid-card';
      if (idx === lightbox.index) tile.classList.add('is-active');

      const img = document.createElement('img');
      img.src = [slide.img.medium, slide.img.small, slide.img.large].find(isSafeHttpUrl) || '';
      img.alt = `Фото ${idx + 1}`;
      img.loading = 'lazy';
      tile.appendChild(img);

      const overlay = document.createElement('div');
      overlay.className = 'krp-lightbox__grid-meta';
      const stars = Math.max(0, Math.min(5, Math.round(Number(slide.review?.rating) || 0)));
      const author = slide.review?.author || 'Покупатель';
      const shop = slide.review?.merchant?.name || '';
      const topLine = document.createElement('span');
      topLine.className = 'krp-lightbox__grid-author';
      topLine.textContent = `${stars ? '★'.repeat(stars) + ' ' : ''}${author}`;
      overlay.appendChild(topLine);
      if (shop) {
        const shopLine = document.createElement('span');
        shopLine.className = 'krp-lightbox__grid-shop';
        shopLine.textContent = shop;
        overlay.appendChild(shopLine);
      }
      tile.appendChild(overlay);

      tile.addEventListener('click', () => {
        lightbox.index = idx;
        setLightboxGridMode(false);
        updateLightboxSlide();
      });

      gridWrap.appendChild(tile);
    });

    lightbox.gridEl.appendChild(gridWrap);
  }

  function updateLightboxLoadMoreBtn() {
    if (!lightbox.loadMoreBtn) return;
    const picState = state.customViews.PICTURE;
    const morePossible =
      lightbox.isAllPhotos &&
      (!picState.loaded || picState.hasMore ||
        (typeof state.imagesSummaryCount === 'number' && state.imagesSummaryCount > lightbox.slides.length));
    lightbox.loadMoreBtn.hidden = !morePossible;
    lightbox.loadMoreBtn.disabled = lightbox.loadingMore;
    lightbox.loadMoreBtn.textContent = lightbox.loadingMore ? 'Загрузка...' : '+ Ещё фото';
  }

  async function loadMorePhotosForLightbox(maxPages = 2) {
    if (lightbox.loadingMore) return;
    lightbox.loadingMore = true;
    updateLightboxLoadMoreBtn();

    const picState = state.customViews.PICTURE;
    for (let step = 0; step < maxPages; step++) {
      if (!lightbox.isOpen) break;
      const shouldReset = !picState.loaded;
      if (!shouldReset && !picState.hasMore) break;
      await loadCustomReviews('PICTURE', shouldReset);
      const updated = collectAllLoadedPhotoSlides();
      if (updated.length > lightbox.slides.length) {
        lightbox.slides = updated;
        renderLightboxThumbs();
        if (lightbox.gridMode) renderLightboxGrid();
        lightbox.counterEl.textContent = `${lightbox.index + 1} / ${lightbox.slides.length}`;
      }
      if (picState.usedFallback || !picState.hasMore) break;
    }

    lightbox.loadingMore = false;
    updateLightboxLoadMoreBtn();
  }

  async function openPresentation({ autoplay = true, gridMode = false, autoLoadMore = true } = {}) {
    let slides = collectAllLoadedPhotoSlides();

    // If no photos loaded yet in reviewsById, fetch first page of PICTURE reviews first
    if (slides.length === 0 && !state.customViews.PICTURE.loaded) {
      await loadCustomReviews('PICTURE', true);
      slides = collectAllLoadedPhotoSlides();
    }

    if (slides.length === 0) return;

    openLightboxSlides(slides, 0, {
      isAllPhotos: true,
      autoplay: autoplay && slides.length > 1,
      gridMode,
    });

    if (autoLoadMore) {
      loadMorePhotosForLightbox(3);
    }
  }

  function ensureLightbox() {
    if (lightbox.root) return;

    const root = document.createElement('div');
    root.className = 'krp-lightbox';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Презентация фото отзывов');

    root.innerHTML = `
      <div class="krp-lightbox__backdrop"></div>
      <div class="krp-lightbox__dialog">
        <div class="krp-lightbox__progress"><div class="krp-lightbox__progress-fill"></div></div>
        <div class="krp-lightbox__topbar">
          <div class="krp-lightbox__left">
            <div class="krp-lightbox__counter"></div>
            <button type="button" class="krp-lb-btn krp-lb-btn--play" title="Автоперелистывание (Пробел)">▶ Слайд-шоу</button>
            <select class="krp-lb-select" aria-label="Скорость слайд-шоу" title="Интервал показа слайдов">
              <option value="2000">2с</option>
              <option value="3500" selected>3.5с</option>
              <option value="5000">5с</option>
              <option value="8000">8с</option>
            </select>
            <button type="button" class="krp-lb-btn krp-lb-btn--grid" title="Сетка всех фото (G)">⊞ Сетка</button>
            <button type="button" class="krp-lb-btn krp-lb-btn--loadmore" hidden>+ Ещё фото</button>
          </div>
          <div class="krp-lightbox__actions">
            <div class="krp-lb-zoom-group">
              <button type="button" class="krp-lb-icon" data-act="zoom-out" title="Уменьшить">−</button>
              <button type="button" class="krp-lb-zoom-val" data-act="zoom-reset" title="Сбросить масштаб">100%</button>
              <button type="button" class="krp-lb-icon" data-act="zoom-in" title="Увеличить">+</button>
              <button type="button" class="krp-lb-icon" data-act="rotate" title="Повернуть на 90° (R)">↻</button>
              <button type="button" class="krp-lb-icon" data-act="fullscreen" title="Во весь экран (F)">⛶</button>
            </div>
            <a class="krp-lightbox__original" target="_blank" rel="noopener noreferrer">Оригинал ↗</a>
            <button type="button" class="krp-lightbox__close" aria-label="Закрыть (Esc)">×</button>
          </div>
        </div>
        <div class="krp-lightbox__stage">
          <div class="krp-lightbox__ambient" aria-hidden="true"></div>
          <button type="button" class="krp-lightbox__nav krp-lightbox__nav--prev" aria-label="Предыдущее фото">‹</button>
          <div class="krp-lightbox__img-wrap">
            <span class="krp-spinner krp-lightbox__spinner"></span>
            <img class="krp-lightbox__img" alt="Фотография из отзыва" draggable="false">
          </div>
          <button type="button" class="krp-lightbox__nav krp-lightbox__nav--next" aria-label="Следующее фото">›</button>
        </div>
        <div class="krp-lightbox__grid" hidden></div>
        <div class="krp-lightbox__thumbs"></div>
        <div class="krp-lightbox__caption">
          <div class="krp-lightbox__author-row">
            <span class="krp-lightbox__author"></span>
            <span class="krp-lightbox__meta"></span>
            <span class="krp-lightbox__keys">← → листать · Пробел слайд-шоу · G сетка · R поворот · F весь экран</span>
          </div>
          <div class="krp-lightbox__comment"></div>
        </div>
      </div>
    `;

    lightbox.root = root;
    lightbox.dialogEl = root.querySelector('.krp-lightbox__dialog');
    lightbox.stageEl = root.querySelector('.krp-lightbox__stage');
    lightbox.ambientEl = root.querySelector('.krp-lightbox__ambient');
    lightbox.progressEl = root.querySelector('.krp-lightbox__progress-fill');
    lightbox.imgEl = root.querySelector('.krp-lightbox__img');
    lightbox.spinnerEl = root.querySelector('.krp-lightbox__spinner');
    lightbox.counterEl = root.querySelector('.krp-lightbox__counter');
    lightbox.authorEl = root.querySelector('.krp-lightbox__author');
    lightbox.metaEl = root.querySelector('.krp-lightbox__meta');
    lightbox.commentEl = root.querySelector('.krp-lightbox__comment');
    lightbox.originalLink = root.querySelector('.krp-lightbox__original');
    lightbox.prevBtn = root.querySelector('.krp-lightbox__nav--prev');
    lightbox.nextBtn = root.querySelector('.krp-lightbox__nav--next');
    lightbox.thumbsEl = root.querySelector('.krp-lightbox__thumbs');
    lightbox.gridEl = root.querySelector('.krp-lightbox__grid');
    lightbox.playBtn = root.querySelector('.krp-lb-btn--play');
    lightbox.speedSelect = root.querySelector('.krp-lb-select');
    lightbox.gridBtn = root.querySelector('.krp-lb-btn--grid');
    lightbox.zoomLabelEl = root.querySelector('.krp-lb-zoom-val');
    lightbox.fsBtn = root.querySelector('[data-act="fullscreen"]');
    lightbox.loadMoreBtn = root.querySelector('.krp-lb-btn--loadmore');

    root.querySelector('.krp-lightbox__backdrop').addEventListener('click', closeLightbox);
    root.querySelector('.krp-lightbox__close').addEventListener('click', closeLightbox);
    lightbox.prevBtn.addEventListener('click', () => stepLightbox(-1));
    lightbox.nextBtn.addEventListener('click', () => stepLightbox(1));
    lightbox.playBtn.addEventListener('click', toggleSlideshow);
    lightbox.gridBtn.addEventListener('click', () => setLightboxGridMode(!lightbox.gridMode));
    lightbox.loadMoreBtn.addEventListener('click', () => loadMorePhotosForLightbox(2));

    lightbox.speedSelect.addEventListener('change', () => {
      const ms = Number(lightbox.speedSelect.value);
      if (Number.isFinite(ms) && ms >= 1000) {
        lightbox.intervalMs = ms;
        if (lightbox.isPlaying) startSlideshow();
      }
    });

    root.querySelector('[data-act="zoom-in"]').addEventListener('click', () => setLightboxZoom(lightbox.zoom + 0.5));
    root.querySelector('[data-act="zoom-out"]').addEventListener('click', () => setLightboxZoom(lightbox.zoom - 0.5));
    root.querySelector('[data-act="zoom-reset"]').addEventListener('click', resetLightboxTransform);
    root.querySelector('[data-act="rotate"]').addEventListener('click', rotateLightboxImage);
    lightbox.fsBtn.addEventListener('click', toggleFullscreen);

    // Double-click to zoom in/out; mouse wheel to zoom smoothly
    lightbox.imgEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      setLightboxZoom(lightbox.zoom > 1 ? 1 : 2.2);
    });

    lightbox.stageEl.addEventListener('wheel', (e) => {
      if (!lightbox.isOpen || lightbox.gridMode) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setLightboxZoom(lightbox.zoom + delta);
    }, { passive: false });

    // Drag to pan while zoomed
    lightbox.imgEl.addEventListener('mousedown', (e) => {
      if (lightbox.zoom <= 1) return;
      e.preventDefault();
      lightbox.dragging = true;
      lightbox.dragStartX = e.clientX - lightbox.panX;
      lightbox.dragStartY = e.clientY - lightbox.panY;
      lightbox.imgEl.classList.add('is-dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!lightbox.dragging) return;
      lightbox.panX = e.clientX - lightbox.dragStartX;
      lightbox.panY = e.clientY - lightbox.dragStartY;
      applyLightboxTransform();
    });

    window.addEventListener('mouseup', () => {
      if (!lightbox.dragging) return;
      lightbox.dragging = false;
      lightbox.imgEl?.classList.remove('is-dragging');
    });

    lightbox.imgEl.addEventListener('load', () => {
      lightbox.spinnerEl.hidden = true;
      lightbox.imgEl.classList.add('is-loaded');
    });
    lightbox.imgEl.addEventListener('error', () => {
      lightbox.spinnerEl.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (!lightbox.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (lightbox.gridMode) {
          setLightboxGridMode(false);
        } else {
          closeLightbox();
        }
      } else if (e.key === 'ArrowLeft' && !lightbox.gridMode) {
        e.preventDefault();
        stepLightbox(-1);
      } else if (e.key === 'ArrowRight' && !lightbox.gridMode) {
        e.preventDefault();
        stepLightbox(1);
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        toggleSlideshow();
      } else if (e.key === 'g' || e.key === 'G' || e.key === 'п' || e.key === 'П') {
        e.preventDefault();
        setLightboxGridMode(!lightbox.gridMode);
      } else if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
        e.preventDefault();
        rotateLightboxImage();
      } else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setLightboxZoom(lightbox.zoom + 0.35);
      } else if (e.key === '-') {
        e.preventDefault();
        setLightboxZoom(lightbox.zoom - 0.35);
      }
    });

    document.body.appendChild(root);
  }

  function openLightboxSlides(slides, startIndex, options = {}) {
    if (!slides || !slides.length) return;
    ensureLightbox();
    stopSlideshow();

    lightbox.slides = slides;
    lightbox.index = Math.max(0, Math.min(startIndex, slides.length - 1));
    lightbox.isAllPhotos = Boolean(options.isAllPhotos);
    lightbox.isOpen = true;

    resetLightboxTransform();
    renderLightboxThumbs();
    updateLightboxSlide();
    updateLightboxLoadMoreBtn();
    setLightboxGridMode(Boolean(options.gridMode));

    lightbox.root.hidden = false;
    document.documentElement.classList.add('krp-lightbox-open');

    if (options.autoplay && slides.length > 1) {
      startSlideshow();
    }
  }

  function closeLightbox() {
    if (!lightbox.isOpen || !lightbox.root) return;
    stopSlideshow();
    setLightboxGridMode(false);
    resetLightboxTransform();
    if (document.fullscreenElement) {
      try {
        document.exitFullscreen?.();
      } catch {
        // ignore
      }
    }
    lightbox.isOpen = false;
    lightbox.root.hidden = true;
    document.documentElement.classList.remove('krp-lightbox-open');
  }

  function stepLightbox(delta, fromTimer = false) {
    if (!lightbox.slides.length) return;
    lightbox.index = (lightbox.index + delta + lightbox.slides.length) % lightbox.slides.length;
    resetLightboxTransform();
    updateLightboxSlide();
    if (lightbox.isPlaying) {
      if (fromTimer) {
        restartProgressBar();
      } else {
        // Manual step during playback resets countdown timer smoothly
        startSlideshow();
      }
    }
  }

  function renderLightboxCaption(review) {
    const author = (review && review.author) || 'Покупатель';
    const starsCount = Math.max(0, Math.min(5, Math.round(Number(review && review.rating) || 0)));
    const stars = starsCount > 0 ? `${'★'.repeat(starsCount)}${'☆'.repeat(5 - starsCount)} ` : '';
    lightbox.authorEl.textContent = `${stars}${author}`;

    lightbox.metaEl.textContent = '';
    if (review && review.date) {
      const dateSpan = document.createElement('span');
      dateSpan.textContent = review.date;
      lightbox.metaEl.appendChild(dateSpan);
    }

    if (review && review.merchant && review.merchant.name) {
      const sep = document.createElement('span');
      sep.className = 'krp-lightbox__sep';
      sep.textContent = '•';
      lightbox.metaEl.appendChild(sep);

      const url = buildMerchantUrl(review.merchant.code);
      const shopNode = document.createElement(url ? 'a' : 'span');
      shopNode.className = 'krp-lightbox__shop';
      shopNode.textContent = `Магазин: ${review.merchant.name}`;
      if (url) {
        shopNode.href = url;
        shopNode.target = '_blank';
        shopNode.rel = 'noopener noreferrer';
      }
      lightbox.metaEl.appendChild(shopNode);
    }

    const parts = [];
    if (review && review.comment) {
      if (review.comment.plus) parts.push(`Достоинства: ${review.comment.plus}`);
      if (review.comment.minus) parts.push(`Недостатки: ${review.comment.minus}`);
      if (review.comment.text) parts.push(review.comment.text);
    }
    const snippet = parts.join(' · ');
    lightbox.commentEl.textContent = snippet;
    lightbox.commentEl.hidden = !snippet;
  }

  function renderLightboxThumbs() {
    lightbox.thumbsEl.textContent = '';
    const multi = lightbox.slides.length > 1;
    lightbox.thumbsEl.hidden = !multi;
    lightbox.prevBtn.hidden = !multi;
    lightbox.nextBtn.hidden = !multi;
    if (lightbox.playBtn) lightbox.playBtn.hidden = !multi;
    if (lightbox.speedSelect) lightbox.speedSelect.hidden = !multi;
    if (lightbox.gridBtn) lightbox.gridBtn.hidden = !multi;

    if (!multi) return;

    lightbox.slides.forEach((slide, idx) => {
      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'krp-lightbox__thumb';
      thumbBtn.setAttribute('aria-label', `Фото ${idx + 1}`);

      const thumbImg = document.createElement('img');
      thumbImg.src = [slide.img.small, slide.img.medium, slide.img.large].find(isSafeHttpUrl) || '';
      thumbImg.alt = `Миниатюра ${idx + 1}`;
      thumbBtn.appendChild(thumbImg);

      thumbBtn.addEventListener('click', () => {
        lightbox.index = idx;
        resetLightboxTransform();
        updateLightboxSlide();
        if (lightbox.isPlaying) startSlideshow();
      });

      lightbox.thumbsEl.appendChild(thumbBtn);
    });
  }

  function updateLightboxSlide() {
    const slide = lightbox.slides[lightbox.index];
    if (!slide || !slide.img) return;

    const imgObj = slide.img;
    const fullUrl = [imgObj.large, imgObj.medium, imgObj.small].find(isSafeHttpUrl) || '';
    const previewUrl = [imgObj.small, imgObj.medium, imgObj.large].find(isSafeHttpUrl) || fullUrl;

    lightbox.counterEl.textContent = `${lightbox.index + 1} / ${lightbox.slides.length}`;
    lightbox.originalLink.href = fullUrl;

    if (lightbox.ambientEl && previewUrl) {
      lightbox.ambientEl.style.backgroundImage = `url("${previewUrl}")`;
    }

    renderLightboxCaption(slide.review);

    if (lightbox.imgEl.src === fullUrl && lightbox.imgEl.complete && lightbox.imgEl.naturalWidth > 0) {
      lightbox.spinnerEl.hidden = true;
      lightbox.imgEl.classList.add('is-loaded');
    } else {
      lightbox.spinnerEl.hidden = false;
      lightbox.imgEl.classList.remove('is-loaded');
      lightbox.imgEl.src = fullUrl;
      if (lightbox.imgEl.complete && lightbox.imgEl.naturalWidth > 0) {
        lightbox.spinnerEl.hidden = true;
        lightbox.imgEl.classList.add('is-loaded');
      }
    }

    const thumbButtons = lightbox.thumbsEl.querySelectorAll('.krp-lightbox__thumb');
    thumbButtons.forEach((btn, idx) => {
      const isActive = idx === lightbox.index;
      btn.classList.toggle('is-active', isActive);
      if (isActive && typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  // --- Sync Loop & MutationObserver ---

  function syncDom() {
    state.syncScheduled = false;

    const urlCode = extractProductCodeFromUrl(window.location.href);
    if (urlCode && state.productCode && urlCode !== state.productCode) {
      resetProductState(urlCode);
    }

    enhanceProductHeader();
    enhanceSellersTable();
    handleAutoJumpHash();

    const reviewsRoot = document.querySelector('.reviews__inner');
    if (!reviewsRoot) return;

    ensureExtraControls();

    const wrapper = reviewsRoot.querySelector('.reviews__reviews-wrapper');
    if (wrapper) {
      const cards = Array.from(wrapper.querySelectorAll('.reviews__review'));
      if (cards.length > 0 && state.reviewsById.size > 0) {
        const matched = matchDomCardsToReviews(cards);
        cards.forEach((card, i) => {
          if (matched[i]) {
            enhanceNativeReviewCard(card, matched[i]);
          }
        });
      }
    }

    updateExtraControls();
    renderAnalyticsPanel();
    applyFiltersToActiveView();

    if (
      state.pendingJumpToPicture &&
      state.settings.reviewPhotos &&
      state.initialReviewsLoaded &&
      reviewsRoot.querySelector('.reviews__panels')
    ) {
      state.pendingJumpToPicture = false;
      const hasAnyPhotos =
        (typeof state.pictureTabTotal === 'number' && state.pictureTabTotal > 0) ||
        (typeof state.imagesSummaryCount === 'number' && state.imagesSummaryCount > 0) ||
        Array.from(state.reviewsById.values()).some((r) => getValidGalleryImages(r).length > 0);
      if (hasAnyPhotos) {
        setCustomMode('PICTURE');
      }
    }
  }

  function scheduleSync() {
    if (state.syncScheduled) return;
    state.syncScheduled = true;
    requestAnimationFrame(syncDom);
  }

  function isOwnExtensionNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    if (typeof node.className === 'string' && /\bkrp-/.test(node.className)) return true;
    if (typeof node.closest === 'function') {
      return Boolean(
        node.closest('.krp-lightbox, .krp-price-modal, .krp-custom-view, .krp-extra-panel, .krp-analytics, .krp-merchant, .krp-gallery, .krp-product-bar, .krp-price-diff')
      );
    }
    return false;
  }

  function startObserver() {
    if (state.observer || !document.documentElement) return;

    state.observer = new MutationObserver((mutations) => {
      let relevant = false;
      for (const m of mutations) {
        if (isOwnExtensionNode(m.target)) continue;
        if (m.removedNodes) {
          for (const node of m.removedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (
              node.matches?.('.krp-product-bar, .krp-extra-panel, .krp-analytics') ||
              node.querySelector?.('.krp-product-bar, .krp-extra-panel, .krp-analytics')
            ) {
              relevant = true;
              break;
            }
          }
        }
        if (relevant) break;
        if (m.addedNodes) {
          for (const node of m.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (isOwnExtensionNode(node)) continue;
            if (
              node.matches?.('.reviews, .reviews__inner, .reviews__panels, .reviews__reviews-wrapper, .reviews__review, .tab-content__el, .sellers-table, table.sellers-table__self, tr, .item__rating, .item__description, .item__inner-right, .item__price') ||
              node.querySelector?.('.reviews__review, .reviews__panels, .reviews__reviews-wrapper, table.sellers-table__self, .item__rating, .item__description')
            ) {
              relevant = true;
              break;
            }
          }
        }
        if (relevant) break;
      }

      if (relevant) {
        scheduleSync();
      }
    });

    state.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  // --- Settings Sync (chrome.storage.sync) ---

  function initSettings() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.sync) {
      return;
    }

    chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
      state.settings = { ...DEFAULT_SETTINGS, ...(stored || {}) };
      scheduleSync();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      let changed = false;
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (changes[key]) {
          state.settings[key] = changes[key].newValue;
          changed = true;
        }
      }
      if (changed) {
        scheduleSync();
      }
    });
  }

  // --- Bootstrap Messaging ---

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const msg = event.data;
    if (!msg || msg.source !== MSG_SOURCE_MAIN) return;

    if (msg.type === 'REVIEWS_DATA') {
      handleReviewsPayload(msg.payload);
      return;
    }

    if (msg.type === 'FETCH_PICTURE_REVIEWS_RESULT' || msg.type === 'FETCH_CUSTOM_REVIEWS_RESULT') {
      const resolver = state.pendingRequests.get(msg.requestId);
      if (resolver) {
        state.pendingRequests.delete(msg.requestId);
        resolver(msg);
      }
    }
  });

  function announceReady() {
    try {
      window.postMessage(
        {
          source: MSG_SOURCE_CONTENT,
          type: 'CONTENT_READY',
        },
        window.location.origin
      );
    } catch {
      // ignore
    }
  }

  initSettings();
  announceReady();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      startObserver();
      announceReady();
      scheduleSync();
    });
  } else {
    startObserver();
    scheduleSync();
  }
})();
