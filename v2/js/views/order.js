/*
 * 제품 발주표 — 전지점(regular) / 둔곡점 단독(dungok) 공용 뷰
 * ------------------------------------------------------------
 * 기존 운영 포털(main)의 통합 발주표와 같은 데이터를 그대로 사용합니다.
 *   · 제품·지점·발주 설정 : hareharePortal/shared/catalog
 *   · 일자별 발주 기록     : hareharePortal/shared/orders/{YYYY-MM-DD}/{storeId}/{pushKey}
 *       { savedAt, rows: { productId: qty }, author, deleted }
 *     → 같은 날짜·매장의 레코드 중 savedAt 이 가장 최신인 것(삭제 아님)을 읽습니다.
 *   · 저장은 새 레코드를 push() 로 추가하는 방식(기존 레코드를 덮어쓰지 않음).
 *   · 둔곡점 단독 화면은 같은 DB에서 지점을 dungok 하나만 필터한 화면입니다.
 *     (별도 DB 경로가 아니며 저장도 .../orders/{date}/dungok 으로 같습니다.)
 *   · 실제 저장은 사용자가 [발주 저장]을 누를 때만 일어납니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var productsLayer = WS.products;
  var cfg = WS.config;
  var esc = util.esc;

  var MAX_QTY = 1000000;
  var ORDERS_PATH = cfg.paths.orders;
  var CATALOG_PATH = cfg.paths.catalog;

  var ROLE_LABELS = { staff: '직원', manager: '매니저', admin: '관리자', super: '최고관리자' };
  var SHORT_STORE = { dunsan: '둔', galleria: '갤', doan: '도', yuseong: '유', kundae: '건' };

  /* ---------------- 순수 계산 헬퍼 ---------------- */

  function isFiniteNumber(n) {
    return typeof n === 'number' && isFinite(n) && !isNaN(n);
  }

  function isSafeInt(n) {
    return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= 9007199254740991;
  }

  function sanitizeQty(value) {
    var n = Number(value);
    if (!isFinite(n) || isNaN(n)) n = 0;
    n = Math.floor(n);
    if (n < 0) n = 0;
    if (n > MAX_QTY) n = MAX_QTY;
    return n;
  }

  function isValidQty(value) {
    return typeof value === 'number' && isSafeInt(value) && value >= 0 && value <= MAX_QTY;
  }

  function fmtInt(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function shiftDate(dateStr, delta) {
    if (!util.isValidDateString(dateStr)) return util.todayKST();
    var parts = dateStr.split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + Number(delta || 0)));
    return d.getUTCFullYear() + '-' + util.pad2(d.getUTCMonth() + 1) + '-' + util.pad2(d.getUTCDate());
  }

  function toObjectList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.filter(function (x) { return x && typeof x === 'object'; });
    }
    if (typeof raw !== 'object') return [];
    return Object.keys(raw).map(function (k) { return raw[k]; }).filter(function (x) { return x && typeof x === 'object'; });
  }

  function normalizeCatalog(raw) {
    var c = (raw && typeof raw === 'object') ? raw : {};
    var stores = toObjectList(c.stores).filter(function (s) { return s && typeof s.id === 'string' && s.id; });
    if (!stores.length) {
      stores = cfg.stores.map(function (s) { return { id: s.id, name: s.name }; });
    }
    var products = toObjectList(c.products).filter(function (p) { return p && typeof p.id === 'string' && p.id; });
    var orderCategories = Array.isArray(c.orderCategories) ? c.orderCategories.slice() : [];
    return {
      raw: c,
      stores: stores,
      products: products,
      orderCategories: orderCategories
    };
  }

  /*
   * 일자 노드(hareharePortal/shared/orders/{date})를 읽어
   * 매장별 최신 rows 와 author/savedAt 으로 정리합니다. (기존 orderRecords 와 동일 규칙)
   */
  function parseDateRecords(dayNode) {
    var latest = {};
    if (dayNode && typeof dayNode === 'object') {
      Object.keys(dayNode).forEach(function (storeId) {
        var records = dayNode[storeId];
        if (!records || typeof records !== 'object') return;
        Object.keys(records).forEach(function (key) {
          var row = records[key];
          if (!row || typeof row !== 'object' || !row.savedAt) return;
          var stamp = String(row.savedAt);
          if (latest[storeId] && latest[storeId].savedAt >= stamp) return;
          latest[storeId] = { savedAt: stamp, row: row };
        });
      });
    }
    var orders = {};
    var authors = {};
    Object.keys(latest).forEach(function (storeId) {
      var item = latest[storeId];
      if (item.row.deleted === true) return;
      var rows = {};
      var rawRows = item.row.rows;
      if (rawRows && typeof rawRows === 'object') {
        Object.keys(rawRows).forEach(function (pid) {
          var n = Number(rawRows[pid]);
          if (isFinite(n) && n > 0) rows[pid] = Math.floor(n);
          else rows[pid] = 0;
        });
      }
      orders[storeId] = rows;
      authors[storeId] = Object.assign({}, item.row.author || {}, { savedAt: item.savedAt });
    });
    return { orders: orders, authors: authors };
  }

  function orderRank(p) {
    if (!p || !p.orderRanks || typeof p.orderRanks !== 'object') return Number.MAX_SAFE_INTEGER;
    var r = p.orderRanks;
    var value = (r.common !== undefined && r.common !== null) ? r.common
      : (r.regular !== undefined && r.regular !== null) ? r.regular
      : (r.dungok !== undefined && r.dungok !== null) ? r.dungok
      : undefined;
    return isSafeInt(value) && value >= 0 ? value : Number.MAX_SAFE_INTEGER;
  }

  function categoryIndexOf(categoryOrder, cat) {
    if (categoryOrder && Object.prototype.hasOwnProperty.call(categoryOrder, cat)) {
      return Number(categoryOrder[cat]);
    }
    return 999;
  }

  function orderCompare(board, categoryOrder) {
    var map = categoryOrder || {};
    return function (a, b) {
      var ac = String(a.category || '');
      var bc = String(b.category || '');
      var d = categoryIndexOf(map, ac) - categoryIndexOf(map, bc);
      if (d) return d;
      d = ac.localeCompare(bc, 'ko');
      if (d) return d;
      d = orderRank(a) - orderRank(b);
      if (d) return d;
      return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    };
  }

  function isEligible(p, storeId) {
    return !!(p && p.active !== false && p.orderListed !== false &&
      Array.isArray(p.storeIds) && p.storeIds.indexOf(storeId) >= 0);
  }

  function isHiddenFor(p, storeId) {
    return !!(p && Array.isArray(p.hiddenStoreIds) && p.hiddenStoreIds.indexOf(storeId) >= 0);
  }

  /*
   * 기존 통합 포털 order() 의 제품 필터와 정렬을 그대로 옮겼습니다.
   *   separate(둔곡): hasOrder || (active && orderListed!==false && !hidden(dungok) && storeIds includes dungok)
   *   regular: store 선택 시 hidden(store) 제외, hasOrder(선택 지점) || (active && orderListed!==false && boardStores 중 하나에 속함)
   */
  function filterProducts(products, boardStores, visibleStores, orders, storeId, separate, categoryOrder) {
    var list = (products || []).filter(function (p) {
      if (!p || typeof p.id !== 'string') return false;
      var hasOrder = visibleStores.some(function (s) {
        return Number(orders && orders[s.id] && orders[s.id][p.id]) > 0;
      });
      if (separate) {
        return hasOrder || (p.active !== false && p.orderListed !== false &&
          !isHiddenFor(p, 'dungok') && Array.isArray(p.storeIds) && p.storeIds.indexOf('dungok') >= 0);
      }
      if (storeId && isHiddenFor(p, storeId)) return false;
      return hasOrder || (p.active !== false && p.orderListed !== false &&
        boardStores.some(function (s) { return Array.isArray(p.storeIds) && p.storeIds.indexOf(s.id) >= 0; }));
    });
    list.sort(orderCompare(separate ? 'dungok' : 'regular', categoryOrder));
    return list;
  }

  /* 선택 매장에서 수량 입력이 가능한 제품(저장 대상) */
  function getEditableProducts(products, storeId) {
    return (products || []).filter(function (p) {
      return isEligible(p, storeId) && !isHiddenFor(p, storeId);
    });
  }

  /* 선택 매장의 초기 입력 draft/baseline (저장된 값, 없으면 0) */
  function makeEditableDraft(products, savedRows, storeId) {
    var draft = {};
    var baseline = {};
    getEditableProducts(products, storeId).forEach(function (p) {
      var n = Number(savedRows && savedRows[p.id]);
      if (!isFinite(n) || n < 0) n = 0;
      n = Math.min(MAX_QTY, Math.floor(n));
      draft[p.id] = n;
      baseline[p.id] = n;
    });
    return { draft: draft, baseline: baseline };
  }

  function countDirty(draft, baseline) {
    if (!draft || !baseline) return 0;
    var count = 0;
    Object.keys(draft).forEach(function (pid) {
      if (sanitizeQty(draft[pid]) !== sanitizeQty(baseline[pid])) count++;
    });
    return count;
  }

  /*
   * 저장할 rows 구성: 기존 최신 rows 를 바탕으로, 입력 가능한 제품의 현재 draft 값을 덮어씁니다.
   * (기존 통합 포털 updateOrders 와 같은 규칙: 0 값도 숫자로 기록합니다.)
   */
  function buildOrderRows(catalog, orders, storeId, draft) {
    var rows = {};
    var prev = (orders && orders[storeId]) || {};
    Object.keys(prev).forEach(function (pid) {
      var n = Number(prev[pid]);
      if (isFinite(n) && n >= 0) rows[pid] = Math.min(MAX_QTY, Math.floor(n));
    });
    getEditableProducts(catalog && catalog.products, storeId).forEach(function (p) {
      rows[p.id] = sanitizeQty(draft && draft[p.id]);
    });
    return rows;
  }

  function makeAuthor(account) {
    if (!account) {
      return { userId: null, name: '', role: '', department: '', displayName: '비로그인' };
    }
    var role = account.isRoot || account.role === 'super'
      ? '관리자'
      : (ROLE_LABELS[account.role] || account.role || '');
    return {
      userId: account.id || account.uid || null,
      name: account.name || account.displayName || account.id || '',
      role: role,
      department: account.department || '',
      displayName: account.displayName || account.name || account.id || ''
    };
  }

  /* 기존 orderDiff 레코드 형식과 동일: { savedAt, rows, author, deleted } */
  function buildOrderRecord(params) {
    var p = params || {};
    var now = Number(p.now) || Date.now();
    var prev = Number(p.previousSavedAt) || 0;
    var stamp = Math.max(now, prev + 1);
    var iso = new Date(stamp).toISOString();
    var author = Object.assign({}, p.author || {}, { savedAt: iso });
    return {
      savedAt: iso,
      rows: p.rows || {},
      author: author,
      deleted: false
    };
  }

  function computeBoardTotals(products, stores, getQty) {
    var perStore = {};
    var perProduct = {};
    var total = 0;
    var filledProducts = 0;
    (stores || []).forEach(function (s) { perStore[s.id] = 0; });
    (products || []).forEach(function (p) {
      var rowTotal = 0;
      (stores || []).forEach(function (s) {
        var q = sanitizeQty(getQty(s.id, p.id));
        rowTotal += q;
        perStore[s.id] += q;
      });
      perProduct[p.id] = rowTotal;
      total += rowTotal;
      if (rowTotal > 0) filledProducts++;
    });
    return { total: total, perStore: perStore, perProduct: perProduct, filledProducts: filledProducts };
  }

  function shortStoreName(s) {
    if (!s) return '';
    if (SHORT_STORE[s.id]) return SHORT_STORE[s.id];
    return String(s.name || s.id || '').slice(0, 1);
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container, item) {
    var separate = !!(item && (item.mode === 'dungok' || item.id === 'dungok'));
    var modeLabel = separate ? '제품발주표 (둔곡)' : '제품 발주표';

    var state = {
      date: util.todayKST(),
      store: '',
      catalog: null,
      index: null,
      catalogLoading: true,
      catalogError: '',
      dayLoading: true,
      dayError: '',
      saveError: '',
      orders: {},
      authors: {},
      draft: null,
      baseline: null,
      draftStore: '',
      dirtyCount: 0,
      search: '',
      saving: false,
      destroyed: false
    };

    var catalogUnsub = null;
    var dayUnsub = null;
    var currentDayDate = '';

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">' + (separate ? 'ORDER · DUNGOK' : 'ORDER · ALL STORES') + '</span>' +
          '<h2>' + esc(modeLabel) + '</h2>' +
          '<p>' + (separate
            ? '둔곡점 자체 생산 수량만 따로 입력하고 확인합니다. 같은 발주 데이터에서 둔곡점만 필터한 화면입니다.'
            : '매장을 선택해 수량을 입력하고, 전체 매장의 품목별 합계를 한눈에 확인합니다.') + '</p>' +
        '</div>' +
        '<div class="page-actions" id="order-head-action"></div>' +
      '</div>' +
      '<div id="order-kpis" class="kpi-grid" aria-live="polite"></div>' +
      '<section class="card data-card">' +
        '<div class="data-card-head" id="order-toolbar"></div>' +
        '<div id="order-banners" class="banner-wrap"></div>' +
        '<div id="order-table"></div>' +
        '<div class="data-table-foot" id="order-foot"></div>' +
      '</section>' +
      '<div id="order-actionbar"></div>' +
      '<dialog id="order-product-dialog" class="ws-dialog product-dialog" aria-label="제품 정보"></dialog>';

    var headHost = container.querySelector('#order-head-action');
    var kpiHost = container.querySelector('#order-kpis');
    var toolbarHost = container.querySelector('#order-toolbar');
    var bannerHost = container.querySelector('#order-banners');
    var tableHost = container.querySelector('#order-table');
    var footHost = container.querySelector('#order-foot');
    var actionBarHost = container.querySelector('#order-actionbar');
    var productDialog = container.querySelector('#order-product-dialog');

    function getCatalog() {
      if (state.catalog) return state.catalog;
      return normalizeCatalog(null);
    }

    function getBoardStores() {
      var stores = getCatalog().stores;
      return separate
        ? stores.filter(function (s) { return s.id === 'dungok'; })
        : stores.filter(function (s) { return s.id !== 'dungok'; });
    }

    function getVisibleStores() {
      var board = getBoardStores();
      if (state.store) return board.filter(function (s) { return s.id === state.store; });
      return board;
    }

    function getCategoryOrder() {
      var map = {};
      var cats = getCatalog().orderCategories || [];
      cats.forEach(function (c, i) { map[c] = i; });
      return map;
    }

    /* 검색과 무관한, 현재 화면 기준 제품 목록 (선택 매장 문맥 포함) */
    function getBaseProducts() {
      var cat = getCatalog();
      return filterProducts(cat.products, getBoardStores(), getVisibleStores(), state.orders, state.store, separate, getCategoryOrder());
    }

    /* KPI·전체 합계용: 매장 선택과 무관하게 보드 전체(전지점 또는 둔곡) 기준 제품 목록 */
    function getBoardProducts() {
      var cat = getCatalog();
      var board = getBoardStores();
      return filterProducts(cat.products, board, board, state.orders, '', separate, getCategoryOrder());
    }

    function getFilteredProducts() {
      var list = getBaseProducts();
      var q = String(state.search || '').trim().toLowerCase();
      if (!q) return list;
      return list.filter(function (p) {
        return String(p.name || '').toLowerCase().indexOf(q) >= 0 ||
          String(p.category || '').toLowerCase().indexOf(q) >= 0;
      });
    }

    function currentQty(storeId, pid) {
      if (state.store && state.store === storeId && state.draft &&
        Object.prototype.hasOwnProperty.call(state.draft, pid)) {
        return sanitizeQty(state.draft[pid]);
      }
      var v = state.orders[storeId] && state.orders[storeId][pid];
      return sanitizeQty(v);
    }

    function storeName(storeId) {
      var list = getCatalog().stores;
      for (var i = 0; i < list.length; i++) if (list[i].id === storeId) return list[i].name;
      return storeId;
    }

    function previewForEntry(entry) {
      if (!productsLayer || !state.index || !entry) return null;
      var resolved = productsLayer.resolveProduct(state.index, entry.name || entry.id);
      if (!resolved || !resolved.found) {
        resolved = {
          found: true, match: 'exact', id: entry.id, name: entry.name, price: entry.price,
          category: entry.category, origin: entry.origin || '', origins: entry.origins || [],
          allergens: entry.allergens || '', stores: entry.stores || [], storeIds: entry.storeIds || []
        };
      }
      return productsLayer.getPreview(resolved);
    }

    function renderSearchPreview() {
      var strip = toolbarHost.querySelector('#order-preview-strip');
      if (!strip) return;
      var q = String(state.search || '').trim();
      if (!q || !productsLayer || !state.index) {
        strip.hidden = true;
        strip.innerHTML = '';
        return;
      }
      var results = productsLayer.searchProducts(state.index, q, { limit: 1 });
      if (!results.length) {
        strip.hidden = true;
        strip.innerHTML = '';
        return;
      }
      var pv = previewForEntry(results[0].entry);
      if (!pv) { strip.hidden = true; return; }
      strip.hidden = false;
      strip.innerHTML =
        '<span class="badge badge-accent">' + esc(pv.badge) + '</span>' +
        '<strong class="preview-name">' + esc(pv.title) + '</strong>' +
        '<span class="preview-item">' + esc(pv.priceText) + '</span>' +
        '<span class="preview-item">' + esc(pv.categoryText) + '</span>' +
        (pv.originLabel ? '<span class="preview-item preview-origin-version">원산지 버전 · ' + esc(pv.originLabel) + '</span>' : '') +
        '<span class="preview-item preview-origin">원산지 · ' + esc(pv.originText) + '</span>' +
        '<span class="preview-item">지점 · ' + esc(pv.storesText) + '</span>';
    }

    function closeProductDialog() {
      if (!productDialog) return;
      if (productDialog.open && typeof productDialog.close === 'function') productDialog.close();
      else productDialog.removeAttribute('open');
    }

    function openProductDialog(pid) {
      if (!productDialog || !state.index) return;
      var entry = state.index.byId[pid];
      if (!entry) return;
      var pv = previewForEntry(entry);
      if (!pv) return;
      var resolved = productsLayer.resolveProduct(state.index, entry.name);
      var activeStores = (entry.stores || []).filter(function (name, idx) {
        var sid = entry.storeIds[idx];
        return true;
      });
      var storeChips = (entry.stores || []).length
        ? entry.stores.map(function (name) {
            return '<span class="info-chip">' + esc(name) + '</span>';
          }).join('')
        : '<span class="info-muted">지정된 지점 없음</span>';
      var statusChips = '<span class="info-chip' + (entry.active ? '' : ' is-off') + '">' + (entry.active ? '판매 중' : '중단') + '</span>' +
        '<span class="info-chip' + (entry.orderListed ? '' : ' is-off') + '">' + (entry.orderListed ? '발주표 표시' : '발주표 숨김') + '</span>';
      var originOptionChips = (pv.originOptions && pv.originOptions.length > 1)
        ? '<span class="info-chips">' + pv.originOptions.map(function (o) {
            return '<span class="info-chip' + (o.key === pv.originOptionKey ? ' is-current' : '') + '">' + esc(o.shortLabel || o.label) + '</span>';
          }).join('') + '</span>'
        : '';
      productDialog.innerHTML =
        '<div class="dialog-head">' +
          '<div>' +
            '<span class="eyebrow">PRODUCT MASTER</span>' +
            '<h3>' + esc(pv.title) + '</h3>' +
            '<p class="dialog-sub">' + esc(pv.badge) + ' · 제품 ID ' + esc(entry.id) + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-order-action="close-preview" aria-label="닫기">✕</button>' +
        '</div>' +
        '<dl class="info-list">' +
          '<div><dt>가격</dt><dd>' + esc(pv.priceText) + '</dd></div>' +
          '<div><dt>분류</dt><dd>' + esc(pv.categoryText) + '</dd></div>' +
          (pv.originLabel ? '<div><dt>원산지 버전</dt><dd><span class="badge badge-accent">' + esc(pv.originLabel) + '</span> ' + originOptionChips + '</dd></div>' : '') +
          '<div><dt>원산지</dt><dd>' + esc(pv.originText) + '</dd></div>' +
          '<div><dt>알레르기</dt><dd>' + esc(pv.allergensText) + '</dd></div>' +
          (entry.name !== pv.title ? '<div><dt>원본 표기</dt><dd>' + esc(entry.name) + ' → 대표 제품 ' + esc(pv.title) + '</dd></div>' : '') +
          '<div><dt>상태</dt><dd><span class="info-chips">' + statusChips + '</span></dd></div>' +
          '<div><dt>지점</dt><dd><span class="info-chips">' + storeChips + '</span></dd></div>' +
        '</dl>' +
        '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-sm" data-order-action="close-preview">닫기</button></div>';
      if (typeof productDialog.showModal === 'function') {
        if (!productDialog.open) productDialog.showModal();
      } else {
        productDialog.setAttribute('open', '');
      }
    }

    function initDraftForStore() {
      if (!state.store) {
        state.draft = null;
        state.baseline = null;
        state.draftStore = '';
        state.dirtyCount = 0;
        return;
      }
      var made = makeEditableDraft(getCatalog().products, state.orders[state.store] || {}, state.store);
      state.draft = made.draft;
      state.baseline = made.baseline;
      state.draftStore = state.store;
      state.dirtyCount = 0;
    }

    function saveStatusInfo() {
      if (!state.store) {
        var board = getBoardStores();
        var savedCount = 0;
        board.forEach(function (s) {
          if (state.authors[s.id] && state.authors[s.id].savedAt) savedCount++;
        });
        return {
          kind: savedCount >= board.length && board.length > 0 ? 'ok' : 'muted',
          text: savedCount + ' / ' + board.length + '곳 저장됨',
          sub: '매장을 선택하면 수량을 입력할 수 있습니다.'
        };
      }
      var author = state.authors[state.store];
      if (state.saving) return { kind: 'accent', text: '저장 중…', sub: storeName(state.store) + ' 발주를 저장하고 있습니다.' };
      if (state.dirtyCount > 0) return { kind: 'warn', text: '변경 ' + state.dirtyCount + '건', sub: '아직 저장되지 않은 변경사항이 있습니다.' };
      if (author && author.savedAt) {
        return {
          kind: 'ok',
          text: '저장됨',
          sub: util.formatDateTime(author.savedAt) + (author.displayName ? ' · ' + author.displayName : '')
        };
      }
      return { kind: 'muted', text: '아직 저장 전', sub: storeName(state.store) + ' 수량을 입력하고 저장하세요.' };
    }

    function dotClass(kind) {
      return kind === 'ok' ? 'is-ok' : kind === 'warn' ? 'is-warn' : kind === 'accent' ? 'is-accent' : kind === 'danger' ? 'is-danger' : '';
    }

    function badgeClass(kind) {
      return kind === 'ok' ? 'is-ok' : kind === 'warn' ? 'is-warn' : kind === 'accent' ? 'is-accent' : kind === 'danger' ? 'is-danger' : '';
    }

    function renderKpis() {
      var boardStores = getBoardStores();
      var boardProducts = getBoardProducts();
      var totals = computeBoardTotals(boardProducts, boardStores, currentQty);
      var filledStores = boardStores.filter(function (s) {
        return boardProducts.some(function (p) { return currentQty(s.id, p.id) > 0; });
      }).length;
      var savedStores = boardStores.filter(function (s) {
        return !!(state.authors[s.id] && state.authors[s.id].savedAt);
      }).length;
      var status = saveStatusInfo();

      kpiHost.innerHTML =
        '<article class="kpi-card">' +
          '<p class="kpi-label">총 발주 수량</p>' +
          '<p class="kpi-value">' + fmtInt(totals.total) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + esc(util.formatDateLong(state.date)) + ' 기준</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">입력 완료 매장</p>' +
          '<p class="kpi-value">' + filledStores + '<small> / ' + boardStores.length + '곳</small></p>' +
          '<p class="kpi-sub">저장 기록 ' + savedStores + '곳</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">발주 품목</p>' +
          '<p class="kpi-value">' + totals.filledProducts + '<small> / ' + boardProducts.length + '개</small></p>' +
          '<p class="kpi-sub">수량 1개 이상 입력된 품목</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">저장 상태</p>' +
          '<p class="kpi-value is-text">' + esc(status.text) + '</p>' +
          '<p class="kpi-sub">' + esc(status.sub) + '</p>' +
        '</article>';
    }

    function renderHeadAction() {
      if (state.store) {
        var disabled = (!state.dirtyCount || state.saving) ? ' disabled' : '';
        headHost.innerHTML = '<button type="button" class="btn btn-primary" data-order-action="save"' + disabled + '>' +
          (state.saving ? '저장 중…' : '발주 저장') + '</button>';
      } else {
        headHost.innerHTML = '<button type="button" class="btn btn-primary" data-order-action="start-entry">매장별 입력</button>';
      }
    }

    function renderToolbar() {
      var board = getBoardStores();
      var pills = '<button type="button" class="pill' + (state.store === '' ? ' is-active' : '') + '" data-order-action="store" data-store="" aria-pressed="' + (state.store === '' ? 'true' : 'false') + '">전체</button>' +
        board.map(function (s) {
          var active = state.store === s.id;
          return '<button type="button" class="pill' + (active ? ' is-active' : '') + '" data-order-action="store" data-store="' + esc(s.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(s.name) + '</button>';
        }).join('');

      toolbarHost.innerHTML =
        '<div class="data-card-title">' +
          '<div>' +
            '<h3>' + (state.store ? esc(storeName(state.store)) + ' 발주 입력' : (separate ? '둔곡점 발주 현황' : '전 지점 발주 현황')) + '</h3>' +
            '<p>기준일을 고르고 매장을 선택해 수량을 입력하세요. 전체 화면은 조회 전용입니다.</p>' +
          '</div>' +
          '<span class="status-badge ' + badgeClass(saveStatusInfo().kind) + '"><span class="status-dot ' + dotClass(saveStatusInfo().kind) + '"></span>' + esc(saveStatusInfo().text) + '</span>' +
        '</div>' +
        '<div class="ws-toolbar">' +
          '<div class="ws-toolbar-group">' +
            '<div class="date-nav" role="group" aria-label="발주 날짜">' +
              '<button type="button" class="icon-btn" data-order-action="date-prev" aria-label="이전 날짜">‹</button>' +
              '<input type="date" class="date-input" data-order-date value="' + esc(state.date) + '" aria-label="발주 날짜 선택">' +
              '<button type="button" class="icon-btn" data-order-action="date-next" aria-label="다음 날짜">›</button>' +
              '<button type="button" class="btn btn-sm btn-ghost" data-order-action="date-today">오늘</button>' +
            '</div>' +
            '<div class="pill-group" role="group" aria-label="매장 선택">' + pills + '</div>' +
          '</div>' +
          '<div class="ws-toolbar-group">' +
            '<label class="search-box"><span class="sr-only">품목 검색</span>' +
              '<input type="search" class="search-input" data-order-search placeholder="품목 · 분류 검색" value="' + esc(state.search) + '" autocomplete="off">' +
            '</label>' +
          '</div>' +
        '</div>' +
        '<div id="order-preview-strip" class="preview-strip" hidden></div>';
    }

    function renderBanners() {
      var html = '';
      if (state.catalogError) {
        html += '<div class="banner banner-danger" role="alert"><span>' + esc(state.catalogError) + '</span></div>';
      }
      if (state.dayError) {
        html += '<div class="banner banner-danger" role="alert"><span>' + esc(state.dayError) + '</span></div>';
      }
      if (state.saveError) {
        html += '<div class="banner banner-danger" role="alert"><span>' + esc(state.saveError) + '</span>' +
          '<span class="banner-actions"><button type="button" class="btn btn-sm btn-ghost" data-order-action="dismiss-error">닫기</button></span></div>';
      }
      if (!separate && !state.store && !state.catalogLoading && !state.catalogError) {
        html += '<div class="banner banner-info"><span>전체 현황은 조회 전용입니다. 위에서 매장을 선택하면 수량을 입력하고 저장할 수 있습니다.</span></div>';
      }
      bannerHost.innerHTML = html;
      bannerHost.hidden = !html;
    }

    function rowQtyHtml(p, s, showInput) {
      var value = currentQty(s.id, p.id);
      var eligible = isEligible(p, s.id);
      if (showInput) {
        var editable = eligible && !isHiddenFor(p, s.id);
        if (editable) {
          var dirty = state.draft && state.baseline &&
            sanitizeQty(state.draft[p.id]) !== sanitizeQty(state.baseline[p.id]);
          return '<td><input type="number" class="qty-input' + (dirty ? ' is-dirty' : '') + '"' +
            ' min="0" max="' + MAX_QTY + '" step="1" inputmode="numeric" placeholder="0"' +
            ' value="' + (value > 0 ? value : '') + '"' +
            ' data-order-input data-pid="' + esc(p.id) + '"' +
            ' aria-label="' + esc(p.name + ' ' + s.name + ' 수량') + '"></td>';
        }
        if (value > 0) return '<td><span class="num-cell">' + fmtInt(value) + '</span></td>';
        return '<td><span class="num-cell is-na" title="이 매장 발주 대상이 아닙니다">–</span></td>';
      }
      if (value > 0) return '<td class="num-cell">' + fmtInt(value) + '</td>';
      if (!eligible) return '<td><span class="num-cell is-na" title="발주 대상 아님">–</span></td>';
      return '<td class="num-cell is-zero">0</td>';
    }

    function renderTable() {
      if (state.catalogLoading) {
        tableHost.innerHTML = '<div class="loading-state">발주표를 불러오는 중입니다…</div>';
        return;
      }
      if (state.catalogError) {
        tableHost.innerHTML = '<div class="empty is-error">' + esc(state.catalogError) + '</div>';
        return;
      }
      var cat = getCatalog();
      if (!cat.products.length) {
        tableHost.innerHTML = '<div class="empty">공통 제품 목록이 비어 있습니다. 기존 운영 포털에서 제품을 먼저 등록해 주세요.</div>';
        return;
      }
      if (state.dayLoading) {
        tableHost.innerHTML = '<div class="loading-state">' + esc(util.formatDateLong(state.date)) + ' 발주 자료를 불러오는 중입니다…</div>';
        return;
      }
      var products = getFilteredProducts();
      var visibleStores = getVisibleStores();
      var showInput = !!state.store;
      if (!visibleStores.length) {
        tableHost.innerHTML = '<div class="empty">표시할 매장이 없습니다.</div>';
        return;
      }
      if (!products.length) {
        tableHost.innerHTML = '<div class="empty">' + (state.search ? '검색 결과가 없습니다. 검색어를 지워보세요.' : '표시할 제품이 없습니다.') + '</div>';
        return;
      }

      var colspan = showInput ? 2 : (visibleStores.length + 2);
      var thead = '<tr><th class="col-name">품목</th>' +
        (showInput
          ? '<th>수량</th>'
          : visibleStores.map(function (s) {
              return '<th title="' + esc(s.name) + '">' + esc(shortStoreName(s)) + '</th>';
            }).join('') + '<th>합계</th>') +
        '</tr>';

      var tbody = '';
      var lastCat = null;
      products.forEach(function (p) {
        var category = String(p.category || '미분류');
        if (category !== lastCat) {
          lastCat = category;
          tbody += '<tr class="cat-row"><th colspan="' + colspan + '">' + esc(category) + '</th></tr>';
        }
        tbody += '<tr data-row="' + esc(p.id) + '">';
        tbody += '<th scope="row" class="col-name' + (p.active === false ? ' is-inactive' : '') + '">' +
          '<button type="button" class="product-link" data-order-action="preview" data-pid="' + esc(p.id) + '" title="가격 · 원산지 · 지점 정보 보기">' +
          esc(p.name) + '</button>' + (p.active === false ? '<span class="tag-inactive">중단</span>' : '') + '</th>';
        if (showInput) {
          tbody += rowQtyHtml(p, visibleStores[0], true);
        } else {
          visibleStores.forEach(function (s) { tbody += rowQtyHtml(p, s, false); });
          var rowTotal = 0;
          visibleStores.forEach(function (s) { rowTotal += currentQty(s.id, p.id); });
          tbody += '<td class="is-total' + (rowTotal === 0 ? ' is-zero' : '') + '" data-row-total="' + esc(p.id) + '">' +
            (rowTotal > 0 ? fmtInt(rowTotal) : '–') + '</td>';
        }
        tbody += '</tr>';
      });

      var totals = computeBoardTotals(products, visibleStores, currentQty);
      var foot = '<tr><th scope="row">표시 합계</th>' +
        (showInput
          ? '<td data-col-total="' + esc(visibleStores[0].id) + '">' + fmtInt(totals.perStore[visibleStores[0].id] || 0) + '</td>'
          : visibleStores.map(function (s) {
              return '<td data-col-total="' + esc(s.id) + '">' + fmtInt(totals.perStore[s.id] || 0) + '</td>';
            }).join('') + '<td class="is-total" data-grand-total>' + fmtInt(totals.total) + '</td>') +
        '</tr>';

      tableHost.innerHTML =
        '<div class="table-scroll" data-order-scroll>' +
          '<table class="data-table order-table">' +
            '<thead>' + thead + '</thead>' +
            '<tbody>' + tbody + '</tbody>' +
            '<tfoot>' + foot + '</tfoot>' +
          '</table>' +
        '</div>';
    }

    function renderFoot() {
      var hint = '새 날짜의 수량은 0부터 시작하며 전날 수량은 다음 날로 이월하지 않습니다.';
      if (state.store) hint += ' 선택한 매장에 표시된 제품만 저장됩니다.';
      else hint += ' 전체 현황은 조회 전용입니다.';
      footHost.innerHTML =
        '<span>' + esc(hint) + '</span>' +
        '<a class="link-quiet" href="' + esc(cfg.mainPortalUrl) + '" target="_blank" rel="noopener noreferrer">기존 운영 포털 열기 ↗</a>';
    }

    function renderActionBar() {
      if (!state.store) {
        actionBarHost.innerHTML = '';
        return;
      }
      var status = saveStatusInfo();
      var canSave = state.dirtyCount > 0 && !state.saving;
      actionBarHost.innerHTML =
        '<div class="action-bar' + (state.dirtyCount > 0 ? ' is-dirty' : '') + '">' +
          '<div class="action-bar-info">' +
            '<span class="status-badge ' + badgeClass(status.kind) + '"><span class="status-dot ' + dotClass(status.kind) + '"></span>' + esc(status.text) + '</span>' +
            '<span><strong>' + esc(storeName(state.store)) + '</strong> · ' + esc(util.formatDateLong(state.date)) + '</span>' +
          '</div>' +
          '<div class="action-bar-actions">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-order-action="discard"' + (canSave ? '' : ' disabled') + '>변경 취소</button>' +
            '<button type="button" class="btn btn-primary" data-order-action="save"' + (canSave ? '' : ' disabled') + '>' + (state.saving ? '저장 중…' : '발주 저장') + '</button>' +
          '</div>' +
        '</div>';
    }

    function renderAll() {
      if (state.destroyed) return;
      renderHeadAction();
      renderKpis();
      renderToolbar();
      renderSearchPreview();
      renderBanners();
      renderTable();
      renderFoot();
      renderActionBar();
    }

    /* 입력 중에는 표와 포커스를 유지한 채 숫자·상태만 갱신 */
    function updateLive() {
      state.dirtyCount = countDirty(state.draft, state.baseline);
      renderKpis();

      var inputs = tableHost.querySelectorAll('input[data-order-input]');
      for (var i = 0; i < inputs.length; i++) {
        var inp = inputs[i];
        var pid = inp.getAttribute('data-pid');
        var dirty = sanitizeQty(state.draft[pid]) !== sanitizeQty(state.baseline[pid]);
        if (dirty) inp.classList.add('is-dirty');
        else inp.classList.remove('is-dirty');
        var tr = inp.closest ? inp.closest('tr') : null;
        if (tr) tr.classList.toggle('row-dirty', dirty);
      }

      if (state.store) {
        var visibleStores = getVisibleStores();
        var products = getFilteredProducts();
        if (state.store && visibleStores.length) {
          var totals = computeBoardTotals(products, visibleStores, currentQty);
          var sid = visibleStores[0].id;
          var colCell = tableHost.querySelector('tfoot td[data-col-total="' + sid + '"]');
          if (colCell) colCell.textContent = fmtInt(totals.perStore[sid] || 0);
        }
      } else {
        var pList = getFilteredProducts();
        var stores = getVisibleStores();
        var totals2 = computeBoardTotals(pList, stores, currentQty);
        for (var p = 0; p < pList.length; p++) {
          var pid2 = pList[p].id;
          var cell = tableHost.querySelector('td[data-row-total="' + pid2 + '"]');
          if (cell) {
            var val = totals2.perProduct[pid2] || 0;
            cell.textContent = val > 0 ? fmtInt(val) : '–';
            cell.classList.toggle('is-zero', val === 0);
          }
        }
        for (var s = 0; s < stores.length; s++) {
          var c2 = tableHost.querySelector('tfoot td[data-col-total="' + stores[s].id + '"]');
          if (c2) c2.textContent = fmtInt(totals2.perStore[stores[s].id] || 0);
        }
        var gt = tableHost.querySelector('[data-grand-total]');
        if (gt) gt.textContent = fmtInt(totals2.total);
      }

      renderHeadAction();
      renderActionBar();
      // 툴바의 상태 배지만 갱신
      var badge = toolbarHost.querySelector('.status-badge');
      if (badge) {
        var st = saveStatusInfo();
        badge.className = 'status-badge ' + badgeClass(st.kind);
        badge.innerHTML = '<span class="status-dot ' + dotClass(st.kind) + '"></span>' + esc(st.text);
      }
    }

    function confirmDiscard() {
      if (state.dirtyCount === 0) return true;
      return window.confirm('저장하지 않은 변경사항이 있습니다. 버리고 이동할까요?');
    }

    function subscribeDay(date) {
      if (dayUnsub) {
        try { dayUnsub(); } catch (e) { /* ignore */ }
        dayUnsub = null;
      }
      currentDayDate = date;
      dayUnsub = store.onValue(ORDERS_PATH + '/' + date, function (raw) {
        if (state.destroyed || currentDayDate !== date) return;
        var parsed = parseDateRecords(raw);
        state.orders = parsed.orders;
        state.authors = parsed.authors;
        state.dayLoading = false;
        state.dayError = '';
        if (state.store) {
          if (state.dirtyCount === 0) { initDraftForStore(); renderAll(); }
          /* 입력 중에는 원격 갱신으로 표를 다시 그리지 않아 포커스를 보호합니다. */
        } else {
          renderAll();
        }
      }, function (err) {
        if (state.destroyed || currentDayDate !== date) return;
        state.dayLoading = false;
        state.dayError = '발주 자료를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        renderAll();
      });
    }

    function changeDate(nextDate) {
      if (!util.isValidDateString(nextDate) || nextDate === state.date) { renderToolbar(); return; }
      if (!confirmDiscard()) { renderToolbar(); return; }
      state.date = nextDate;
      state.orders = {};
      state.authors = {};
      state.dayLoading = true;
      state.dayError = '';
      state.saveError = '';
      if (state.store) initDraftForStore();
      renderAll();
      subscribeDay(nextDate);
    }

    function changeStore(nextStore) {
      if (nextStore === state.store) return;
      if (!confirmDiscard()) return;
      state.store = nextStore;
      state.saveError = '';
      initDraftForStore();
      renderAll();
      var scroller = tableHost.querySelector('[data-order-scroll]');
      if (scroller) scroller.scrollTop = 0;
    }

    function discardDraft() {
      if (!state.store || state.dirtyCount === 0) return;
      state.draft = Object.assign({}, state.baseline);
      state.dirtyCount = 0;
      renderTable();
      updateLive();
      util.toast('변경사항을 되돌렸습니다.');
    }

    function doSave() {
      if (state.saving || !state.store || state.dirtyCount === 0) return;
      var storeId = state.store;
      var date = state.date;
      var rows;
      try {
        rows = buildOrderRows(getCatalog(), state.orders, storeId, state.draft);
      } catch (e) {
        util.toast('저장할 수량을 계산하지 못했습니다.', 'error');
        return;
      }
      var keys = Object.keys(rows);
      if (!keys.length) {
        util.toast('저장할 제품이 없습니다.', 'error');
        return;
      }
      for (var i = 0; i < keys.length; i++) {
        if (!isValidQty(rows[keys[i]])) {
          util.toast('수량은 0~1,000,000 사이의 정수여야 합니다.', 'error');
          return;
        }
      }
      var prevAuthor = state.authors[storeId];
      var prevStamp = prevAuthor && prevAuthor.savedAt ? Date.parse(prevAuthor.savedAt) : 0;
      var record = buildOrderRecord({
        rows: rows,
        author: makeAuthor(auth.getAccount()),
        previousSavedAt: isFinite(prevStamp) ? prevStamp : 0,
        now: Date.now()
      });

      state.saving = true;
      state.saveError = '';
      renderHeadAction();
      renderKpis();
      renderActionBar();

      var ref;
      try {
        ref = store.push(ORDERS_PATH + '/' + date + '/' + storeId);
      } catch (err) {
        state.saving = false;
        state.saveError = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
        renderBanners();
        updateLive();
        return;
      }

      ref.set(record).then(function () {
        if (state.destroyed) return;
        state.saving = false;
        state.orders = Object.assign({}, state.orders);
        state.orders[storeId] = Object.assign({}, record.rows);
        state.authors = Object.assign({}, state.authors);
        state.authors[storeId] = Object.assign({}, record.author);
        state.baseline = Object.assign({}, state.draft);
        state.dirtyCount = 0;
        util.toast(storeName(storeId) + ' 발주를 저장했습니다.');
        renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') {
          msg = 'Firebase 쓰기 권한이 없습니다. FIREBASE-IDENTITY-RULES.md의 shared/orders 규칙을 확인해 주세요.';
        }
        state.saveError = '저장하지 못했습니다. ' + msg;
        util.toast('발주를 저장하지 못했습니다.', 'error');
        renderBanners();
        updateLive();
      });
    }

    /* ---------------- 이벤트 ---------------- */

    function handleClick(e) {
      if (e.target === productDialog) { closeProductDialog(); return; }
      var btn = e.target.closest ? e.target.closest('[data-order-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-order-action');
      if (action === 'preview') { openProductDialog(btn.getAttribute('data-pid')); return; }
      if (action === 'close-preview') { closeProductDialog(); return; }
      if (action === 'date-prev') changeDate(shiftDate(state.date, -1));
      else if (action === 'date-next') changeDate(shiftDate(state.date, 1));
      else if (action === 'date-today') changeDate(util.todayKST());
      else if (action === 'store') changeStore(btn.getAttribute('data-store') || '');
      else if (action === 'start-entry') {
        var board = getBoardStores();
        if (board.length) changeStore(board[0].id);
      } else if (action === 'save') doSave();
      else if (action === 'discard') discardDraft();
      else if (action === 'dismiss-error') { state.saveError = ''; renderBanners(); }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-order-input]')) {
        var pid = t.getAttribute('data-pid');
        if (!state.draft) return;
        var raw = t.value;
        var n = raw === '' ? 0 : sanitizeQty(raw);
        if (raw !== '' && Number(raw) !== n) t.value = String(n);
        state.draft[pid] = n;
        updateLive();
      } else if (t.matches('[data-order-search]')) {
        state.search = t.value;
        renderTable();
        renderSearchPreview();
        updateLive();
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (t && t.matches && t.matches('[data-order-date]')) {
        changeDate(t.value);
      }
    }

    function handleKeydown(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-order-input]')) return;
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var inputs = tableHost.querySelectorAll('input[data-order-input]');
      for (var i = 0; i < inputs.length; i++) {
        if (inputs[i] === t) {
          var next = inputs[i + 1];
          if (next) { next.focus(); try { next.select(); } catch (err) { /* ignore */ } }
          break;
        }
      }
    }

    function handleBeforeUnload(e) {
      if (state.dirtyCount > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    }

    /* ---------------- 시작 ---------------- */

    renderAll();

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    window.addEventListener('beforeunload', handleBeforeUnload);

    catalogUnsub = store.onValue(CATALOG_PATH, function (raw) {
      if (state.destroyed) return;
      state.catalog = normalizeCatalog(raw);
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.catalogLoading = false;
      state.catalogError = '';
      var board = getBoardStores();
      if (state.store && !board.some(function (s) { return s.id === state.store; })) {
        state.store = '';
        initDraftForStore();
      }
      if (state.store && state.dirtyCount === 0) initDraftForStore();
      if (state.store && state.dirtyCount > 0) return; // 입력 중에는 표를 다시 그리지 않음
      renderAll();
    }, function (err) {
      if (state.destroyed) return;
      state.catalogLoading = false;
      state.catalog = normalizeCatalog(null);
      state.index = productsLayer ? productsLayer.buildProductIndex({ stores: state.catalog.stores, products: [] }) : null;
      state.catalogError = '제품·지점 설정을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      renderAll();
    });

    subscribeDay(state.date);

    return function cleanup() {
      state.destroyed = true;
      if (catalogUnsub) { try { catalogUnsub(); } catch (e) { /* ignore */ } }
      if (dayUnsub) { try { dayUnsub(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }

  WS.views.order = {
    mount: mount,
    helpers: {
      MAX_QTY: MAX_QTY,
      sanitizeQty: sanitizeQty,
      isValidQty: isValidQty,
      shiftDate: shiftDate,
      normalizeCatalog: normalizeCatalog,
      parseDateRecords: parseDateRecords,
      orderRank: orderRank,
      orderCompare: orderCompare,
      isEligible: isEligible,
      isHiddenFor: isHiddenFor,
      filterProducts: filterProducts,
      getEditableProducts: getEditableProducts,
      makeEditableDraft: makeEditableDraft,
      countDirty: countDirty,
      buildOrderRows: buildOrderRows,
      makeAuthor: makeAuthor,
      buildOrderRecord: buildOrderRecord,
      computeBoardTotals: computeBoardTotals,
      shortStoreName: shortStoreName
    }
  };
})();
