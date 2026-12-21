/*! Kaspi Plus — Copyright (c) 2026 nedostupen | GitHub: github.com/nedostupen/kaspi-plus | Threads: @the_nedostup | Non-Commercial License */
(() => {
  'use strict';

  if (window.__KRP_INTERCEPTOR_INSTALLED__) {
    return;
  }
  window.__KRP_INTERCEPTOR_INSTALLED__ = true;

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

  const MSG_SOURCE_MAIN = 'krp-main';
  const MSG_SOURCE_CONTENT = 'krp-content';
  const REVIEWS_URL_RE = /\/yml\/review-view\/api\/v1\/reviews\/product\/([^/?#]+)/;
  const MAX_BUFFER_SIZE = 60;

  /** @type {Array<object>} */
  const bufferedPayloads = [];
  let lastCityHeader = null;
  let lastBaseProductCode = '';
  let lastProductCode = '';

  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;
  const origXhrSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  function safeParseUrl(rawUrl) {
    try {
      return new URL(rawUrl, window.location.origin);
    } catch {
      return null;
    }
  }

  function extractReviewPayload(rawUrl, json) {
    if (!json || typeof json !== 'object' || !Array.isArray(json.data)) {
      return null;
    }
    const parsedUrl = safeParseUrl(rawUrl);
    if (!parsedUrl) {
      return null;
    }
    const match = parsedUrl.pathname.match(REVIEWS_URL_RE);
    if (!match) {
      return null;
    }

    const params = parsedUrl.searchParams;
    const pageRaw = params.get('page');
    const page = pageRaw !== null && pageRaw !== '' && !Number.isNaN(Number(pageRaw))
      ? Number(pageRaw)
      : 0;
    const limitRaw = params.get('limit');
    const limit = limitRaw !== null && limitRaw !== '' && !Number.isNaN(Number(limitRaw))
      ? Number(limitRaw)
      : null;

    const productCode = decodeURIComponent(match[1]);
    const baseProductCode = params.get('baseProductCode') || '';
    if (productCode !== lastProductCode) {
      lastProductCode = productCode;
      lastBaseProductCode = baseProductCode;
    } else if (baseProductCode) {
      lastBaseProductCode = baseProductCode;
    }

    return {
      productCode,
      baseProductCode,
      url: parsedUrl.href,
      filter: params.get('filter') || '',
      sort: params.get('sort') || '',
      merchantCodes: params.get('merchantCodes') || '',
      page,
      limit,
      withAgg: params.get('withAgg') === 'true',
      data: json.data,
      summary: json.summary || null,
      groupSummary: Array.isArray(json.groupSummary) ? json.groupSummary : null,
      imagesSummaryCount: typeof json.imagesSummaryCount === 'number' ? json.imagesSummaryCount : null,
      timestamp: Date.now(),
    };
  }

  function postReviewsPayload(payload) {
    if (!payload) return;

    bufferedPayloads.push(payload);
    if (bufferedPayloads.length > MAX_BUFFER_SIZE) {
      bufferedPayloads.shift();
    }

    try {
      window.postMessage(
        {
          source: MSG_SOURCE_MAIN,
          type: 'REVIEWS_DATA',
          payload,
        },
        window.location.origin
      );
    } catch {
      // Ignore cross-origin or serialization errors
    }
  }

  function detectCityCode() {
    if (lastCityHeader) {
      return lastCityHeader;
    }

    try {
      const urlCity = new URLSearchParams(window.location.search).get('c');
      if (urlCity && /^\d+$/.test(urlCity)) {
        return urlCity;
      }
    } catch {
      // ignore
    }

    try {
      const cookies = document.cookie ? document.cookie.split(';') : [];
      for (const pair of cookies) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const key = pair.slice(0, eqIdx).trim();
        if (key === 'kaspi.storefront.cookie.city') {
          const val = decodeURIComponent(pair.slice(eqIdx + 1).trim());
          if (/^\d+$/.test(val)) {
            return val;
          }
        }
      }
    } catch {
      // ignore
    }

    return '750000000';
  }

  function buildReviewsQueryUrl(productCode, filterParam, page, limit, sortParam, bareStyle) {
    const base = `${window.location.origin}/yml/review-view/api/v1/reviews/product/${encodeURIComponent(productCode)}`;
    const bpc = productCode === lastProductCode ? lastBaseProductCode : '';

    if (bareStyle) {
      // Exact Mithril desktop serialization: bare keys for undefined params (no trailing "=")
      const parts = [
        bpc ? `baseProductCode=${encodeURIComponent(bpc)}` : 'baseProductCode',
        limit ? `limit=${encodeURIComponent(String(limit))}` : 'limit',
        `page=${encodeURIComponent(String(page || 0))}`,
        `filter=${encodeURIComponent(filterParam)}`,
        'withAgg',
        sortParam ? `sort=${encodeURIComponent(sortParam)}` : 'sort',
        'merchantCodes',
      ];
      return `${base}?${parts.join('&')}`;
    }

    // Clean query string omitting empty optional parameters
    const params = new URLSearchParams();
    if (bpc) params.set('baseProductCode', bpc);
    if (limit) params.set('limit', String(limit));
    params.set('page', String(page || 0));
    params.set('filter', filterParam);
    if (sortParam) params.set('sort', sortParam);
    if (page === 0) params.set('withAgg', 'true');
    return `${base}?${params.toString()}`;
  }

  function fetchReviewsInternal(productCode, filterParam, page, limit, sortParam = '', bareStyle = false) {
    return new Promise((resolve) => {
      try {
        const xhr = new XMLHttpRequest();
        const url = buildReviewsQueryUrl(productCode, filterParam, page, limit, sortParam, bareStyle);

        origXhrOpen.call(xhr, 'GET', url, true);
        origXhrSetRequestHeader.call(xhr, 'Accept', 'application/json, text/*');
        const city = detectCityCode();
        if (city) {
          origXhrSetRequestHeader.call(xhr, 'X-KS-City', city);
        }

        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const json = JSON.parse(xhr.responseText);
              const payload = extractReviewPayload(url, json);
              resolve({ ok: true, status: xhr.status, payload, filterUsed: filterParam, bareStyle });
            } catch (err) {
              resolve({ ok: false, status: xhr.status, error: String(err) });
            }
          } else {
            resolve({ ok: false, status: xhr.status, error: `HTTP ${xhr.status}` });
          }
        };

        xhr.onerror = function () {
          resolve({ ok: false, status: 0, error: 'Network error' });
        };

        origXhrSend.call(xhr, null);
      } catch (err) {
        resolve({ ok: false, status: 0, error: String(err) });
      }
    });
  }

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (typeof name === 'string' && name.toLowerCase() === 'x-ks-city' && value) {
        lastCityHeader = String(value);
      }
    } catch {
      // ignore
    }
    return origXhrSetRequestHeader.apply(this, arguments);
  };

  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      this.__krpUrl = typeof url === 'string' ? url : String(url || '');
      this.__krpMethod = typeof method === 'string' ? method.toUpperCase() : 'GET';
    } catch {
      this.__krpUrl = '';
    }
    return origXhrOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    try {
      const targetUrl = this.__krpUrl;
      if (targetUrl && REVIEWS_URL_RE.test(targetUrl)) {
        this.addEventListener('load', function () {
          try {
            if (this.status < 200 || this.status >= 300) return;
            let json = null;
            if (this.responseType === 'json' && this.response && typeof this.response === 'object') {
              json = this.response;
            } else if ((!this.responseType || this.responseType === 'text') && typeof this.responseText === 'string') {
              json = JSON.parse(this.responseText);
            }
            const payload = extractReviewPayload(this.responseURL || targetUrl, json);
            postReviewsPayload(payload);
          } catch {
            // Never interfere with page XHR
          }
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

      try {
        if (init && init.headers) {
          if (init.headers instanceof Headers) {
            const c = init.headers.get('x-ks-city');
            if (c) lastCityHeader = c;
          } else if (typeof init.headers === 'object') {
            for (const [k, v] of Object.entries(init.headers)) {
              if (k.toLowerCase() === 'x-ks-city' && v) {
                lastCityHeader = String(v);
              }
            }
          }
        }
      } catch {
        // ignore
      }

      const promise = origFetch(input, init);
      if (rawUrl && REVIEWS_URL_RE.test(rawUrl)) {
        promise.then((response) => {
          try {
            if (!response || !response.ok) return;
            response.clone().json().then((json) => {
              const payload = extractReviewPayload(response.url || rawUrl, json);
              postReviewsPayload(payload);
            }).catch(() => {});
          } catch {
            // ignore
          }
        }).catch(() => {});
      }
      return promise;
    };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const msg = event.data;
    if (!msg || msg.source !== MSG_SOURCE_CONTENT) {
      return;
    }

    if (msg.type === 'CONTENT_READY') {
      for (const payload of bufferedPayloads) {
        try {
          window.postMessage(
            {
              source: MSG_SOURCE_MAIN,
              type: 'REVIEWS_DATA',
              payload,
            },
            window.location.origin
          );
        } catch {
          // ignore
        }
      }
      return;
    }

    if (msg.type === 'FETCH_PICTURE_REVIEWS' || msg.type === 'FETCH_CUSTOM_REVIEWS') {
      const {
        requestId,
        productCode,
        page = 0,
        limit = null,
        preferredFilter = 'PICTURE,COMMENT',
        fallbackFilter = null,
        sort = '',
      } = msg;

      // 1. Primary request using exact Mithril desktop bare-key contract
      let result = await fetchReviewsInternal(productCode, preferredFilter, page, limit, sort, true);

      // 2. If user-specified sort caused non-200, retry without sort
      if (!result.ok && sort) {
        result = await fetchReviewsInternal(productCode, preferredFilter, page, limit, '', true);
      }

      // 3. If bare-key format failed, try clean URLSearchParams format
      if (!result.ok) {
        const cleanAttempt = await fetchReviewsInternal(productCode, preferredFilter, page, limit || 10, '', false);
        if (cleanAttempt.ok) result = cleanAttempt;
      }

      // 4. On page 0, if fallbackFilter differs (e.g. PICTURE vs PICTURE,COMMENT) and empty/error, try it
      const altFilter = fallbackFilter || (preferredFilter === 'PICTURE,COMMENT' ? 'PICTURE' : 'PICTURE,COMMENT');
      if (
        page === 0 &&
        altFilter &&
        altFilter !== preferredFilter &&
        (!result.ok || (result.payload && result.payload.data.length === 0))
      ) {
        const alt = await fetchReviewsInternal(productCode, altFilter, page, limit, '', true);
        if (alt.ok && alt.payload && (alt.payload.data.length > 0 || !result.ok)) {
          result = alt;
        }
      }

      const replyType = msg.type === 'FETCH_PICTURE_REVIEWS'
        ? 'FETCH_PICTURE_REVIEWS_RESULT'
        : 'FETCH_CUSTOM_REVIEWS_RESULT';

      try {
        window.postMessage(
          {
            source: MSG_SOURCE_MAIN,
            type: replyType,
            requestId,
            ...result,
          },
          window.location.origin
        );
      } catch {
        // ignore
      }
    }
  });
})();
