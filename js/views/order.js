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
  /* 전지점 발주표 헤더 표기: 둔산 · 갤러리아 · 도안 · 유성 · 건양대 · 둔곡 (PC 한 줄 고정) */
  var SHORT_STORE = { dunsan: '둔산', galleria: '갤러리아', doan: '도안', yuseong: '유성', kundae: '건양대', dungok: '둔곡' };
  /* 모바일(≤700px) 전지점 발주표 헤더 2글자 약칭: 둔산 · 갤러 · 도안 · 유성 · 건양 · 둔곡 (한 화면 8열 맞춤, root-v9) */
  var MOBILE_SHORT_STORE = { dunsan: '둔산', galleria: '갤러', doan: '도안', yuseong: '유성', kundae: '건양', dungok: '둔곡' };
  /* 품목 관리 모달의 지점 pill 라벨 (6곳) — 표 헤더와 동일 표기 */
  var MANAGE_STORE_LABELS = { dunsan: '둔산', galleria: '갤러리아', doan: '도안', yuseong: '유성', kundae: '건양대', dungok: '둔곡' };
  /* 품목 관리 · 현재 발주 품목 탭의 보기 모드 3종 (store: 점포별로 보기 / matrix: 한눈에 표 보기 / cards: 제품별 편집) */
  var MANAGE_VIEW_MODES = ['store', 'matrix', 'cards'];
  var MANAGE_VIEW_STORAGE_KEY = 'hare-ws-omg-view';
  /* 제품 추가 탭의 기본 발주 지점 프리셋 3종 */
  var ADD_STORE_PRESETS = [
    { id: 'all', label: '전체 6곳' },
    { id: 'noDungok', label: '둔곡 제외 5곳' },
    { id: 'dungok', label: '둔곡만' }
  ];
  /* 한눈에 표 보기: 왼쪽 드래그 손잡이(⋮⋮) inline SVG (2열 × 3점) */
  var MATRIX_GRIP_SVG = '<svg viewBox="0 0 12 16" width="12" height="16" aria-hidden="true" focusable="false">' +
    '<circle cx="3.5" cy="3" r="1.5" fill="currentColor"></circle>' +
    '<circle cx="8.5" cy="3" r="1.5" fill="currentColor"></circle>' +
    '<circle cx="3.5" cy="8" r="1.5" fill="currentColor"></circle>' +
    '<circle cx="8.5" cy="8" r="1.5" fill="currentColor"></circle>' +
    '<circle cx="3.5" cy="13" r="1.5" fill="currentColor"></circle>' +
    '<circle cx="8.5" cy="13" r="1.5" fill="currentColor"></circle>' +
    '</svg>';
  /* 한눈에 표 보기 상단 안내 (기본 / 검색 중 드래그 잠금) */
  var MATRIX_HINT_BASE = '셀을 누르면 보임(✓) ↔ 숨김(–) 이 바로 바뀝니다. 왼쪽 손잡이(⋮⋮)를 끌어 같은 카테고리 안에서 순서를 바꿀 수 있습니다. 카테고리 헤더의 손잡이(⋮⋮)·▲▼로 큰 카테고리 순서도 바꿀 수 있습니다. 변경은 [변경사항 저장]을 눌러야 반영됩니다.';
  var MATRIX_HINT_SEARCH = '검색어가 입력된 동안에는 드래그로 순서를 바꿀 수 없습니다. 검색어를 지우면 같은 카테고리 안에서 다시 순서를 바꿀 수 있습니다. 카테고리 순서(⋮⋮·▲▼)도 검색 중에는 잠깁니다.';
  /* 카테고리 순서 오프라인/테스트 fallback 저장 키 (온라인 저장은 shared/catalog/categoryOrder) */
  var CATEGORY_ORDER_STORAGE_KEY = 'hare-ws-category-order';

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

  function normalizeCategoryOrderList(source) {
    var list = [];
    if (Array.isArray(source)) {
      list = source.slice();
    } else if (source && typeof source === 'object') {
      list = Object.keys(source).sort(function (a, b) { return Number(source[a]) - Number(source[b]); });
    }
    var out = [];
    list.forEach(function (c) {
      if (typeof c === 'string' && c.trim() && out.indexOf(c.trim()) < 0) out.push(c.trim());
    });
    return out;
  }

  /* 오프라인·테스트 fallback: localStorage('hare-ws-category-order') 에 저장된 카테고리 순서 */
  function readLocalCategoryOrder() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage || typeof localStorage.getItem !== 'function') return [];
      var raw = localStorage.getItem(CATEGORY_ORDER_STORAGE_KEY);
      if (!raw) return [];
      var parsed = null;
      try { parsed = JSON.parse(raw); } catch (e) { return []; }
      return normalizeCategoryOrderList(parsed);
    } catch (e) { return []; }
  }

  function writeLocalCategoryOrder(list) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage || typeof localStorage.setItem !== 'function') return false;
      localStorage.setItem(CATEGORY_ORDER_STORAGE_KEY, JSON.stringify(normalizeCategoryOrderList(list)));
      return true;
    } catch (e) { return false; }
  }

  /* catalog 루트에 저장된 카테고리 순서: categoryOrder(신규) 또는 orderCategories(기존) 둘 다 읽습니다.
     저장값이 없으면(오프라인·첫 사용) 이 기기의 localStorage fallback 을 사용합니다. */
  function storedCategoryOrder(rawCatalog) {
    var c = (rawCatalog && typeof rawCatalog === 'object') ? rawCatalog : {};
    if (c.categoryOrder !== undefined && c.categoryOrder !== null) return normalizeCategoryOrderList(c.categoryOrder);
    if (c.orderCategories !== undefined && c.orderCategories !== null) return normalizeCategoryOrderList(c.orderCategories);
    return readLocalCategoryOrder();
  }

  /* 저장된 순서 + 아직 순서에 없는 제품 분류(가나다순)를 합친 실제 표시 순서 */
  function effectiveCategoryOrder(products, baseOrder) {
    var list = normalizeCategoryOrderList(baseOrder);
    var rest = [];
    (products || []).forEach(function (p) {
      var c = String((p && p.category) || '미분류');
      if (list.indexOf(c) < 0 && rest.indexOf(c) < 0) rest.push(c);
    });
    rest.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    return list.concat(rest);
  }

  function categoryOrderMap(list) {
    var map = {};
    normalizeCategoryOrderList(list).forEach(function (c, i) { map[c] = i; });
    return map;
  }

  function sameOrderedStrings(a, b) {
    var x = a || [], y = b || [];
    if (x.length !== y.length) return false;
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  /* 카테고리 순서 목록에서 cat을 dir(-1 위 / +1 아래)로 이웃 카테고리과 맞바꿉니다. */
  function moveCategoryInOrder(orderList, cat, dir) {
    var arr = normalizeCategoryOrderList(orderList).slice();
    var idx = arr.indexOf(cat);
    if (idx < 0) return null;
    var target = idx + (dir < 0 ? -1 : 1);
    if (target < 0 || target >= arr.length) return null;
    var tmp = arr[idx];
    arr[idx] = arr[target];
    arr[target] = tmp;
    return arr;
  }

  /* 화면에 보이는 이웃(otherCat) 기준으로 cat을 바로 위/아래에 배치합니다. (빈 카테고리가 끼어도 안정적) */
  function moveCategoryRelative(orderList, cat, otherCat, dir) {
    var arr = normalizeCategoryOrderList(orderList).slice();
    var from = arr.indexOf(cat);
    if (from < 0 || arr.indexOf(otherCat) < 0 || cat === otherCat) return null;
    arr.splice(from, 1);
    var insertAt = arr.indexOf(otherCat) + (dir < 0 ? 0 : 1);
    arr.splice(insertAt, 0, cat);
    return arr;
  }

  /*
   * 큰 카테고리 드래그 드롭 허용 판정:
   *   · 검색 중이면 불가 (검색 중 부분 목록으로 전체 순서가 꼬이지 않도록)
   *   · 자기 자신 위/아래에는 드롭 불가
   */
  function categoryDropAllowed(fromCategory, targetCategory, search) {
    if (matrixDragLocked(search)) return false;
    var a = String(fromCategory === undefined || fromCategory === null ? '' : fromCategory);
    var b = String(targetCategory === undefined || targetCategory === null ? '' : targetCategory);
    if (!a || !b || a === b) return false;
    return true;
  }

  /*
   * orderedCats(현재 카테고리 순서)에서 fromCat 을 targetCat 의 앞(before)/뒤(after)로 옮긴
   * 새 순서 배열을 돌려줍니다. 옮겼는데 순서가 그대로면 null(no-op).
   */
  function computeCategoryMove(orderedCats, fromCat, targetCat, position) {
    var orig = normalizeCategoryOrderList(orderedCats);
    if (!orig.length || !fromCat || !targetCat || fromCat === targetCat) return null;
    var from = orig.indexOf(fromCat);
    if (from < 0 || orig.indexOf(targetCat) < 0) return null;
    var arr = orig.slice();
    arr.splice(from, 1);
    var at = arr.indexOf(targetCat);
    if (at < 0) return null;
    arr.splice(normalizeDropPosition(position) === 'after' ? at + 1 : at, 0, fromCat);
    if (sameOrderedStrings(orig, arr)) return null;
    return arr;
  }

  /* 새 카테고리 추가: 빈 이름/중복이면 added:false 와 reason 반환 */
  function addCategoryToOrder(orderList, name) {
    var n = String(name || '').trim();
    var arr = normalizeCategoryOrderList(orderList).slice();
    if (!n) return { list: arr, added: false, reason: 'empty' };
    if (arr.indexOf(n) >= 0) return { list: arr, added: false, reason: 'duplicate' };
    arr.push(n);
    return { list: arr, added: true, reason: '' };
  }

  function effectiveCategory(p) {
    return String((p && p.category) || '미분류');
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
      orderCategories: orderCategories,
      categoryOrder: storedCategoryOrder(c)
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

  /*
   * 발주 순서값: 현재 모드(regular/dungok)의 순서를 우선하고, 없으면 common → 다른 모드 순으로
   * 대체합니다. (품목 관리의 ▲/▼ 는 orderRanks.regular 또는 orderRanks.dungok 을 수정합니다.)
   */
  function orderRank(p, board) {
    if (!p || !p.orderRanks || typeof p.orderRanks !== 'object') return Number.MAX_SAFE_INTEGER;
    var r = p.orderRanks;
    var primary = board === 'dungok' ? r.dungok : r.regular;
    var secondary = board === 'dungok' ? r.regular : r.dungok;
    var value = (primary !== undefined && primary !== null) ? primary
      : (r.common !== undefined && r.common !== null) ? r.common
      : (secondary !== undefined && secondary !== null) ? secondary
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
      d = orderRank(a, board) - orderRank(b, board);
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

  /* 선택 매장에서 수량 입력이 가능한(발주 대상) 제품인지: 활성·발주표 표시 + 해당 매장 storeIds 포함 + 숨김 아님 */
  function isEditableFor(p, storeId) {
    return isEligible(p, storeId) && !isHiddenFor(p, storeId);
  }

  /*
   * 기존 통합 포털 order() 의 제품 필터와 정렬을 옮겼습니다.
   *   separate(둔곡 단독): hasOrder || isEditableFor(dungok)
   *   regular(전지점): boardStores 가 6개 지점(둔곡 포함)이므로 둔곡 전용 발주 품목과
   *     기존 둔곡 발주 수량도 다른 지점과 함께 그대로 표시·합계에 반영됩니다.
   *     · 개별 점포 입력(storeId 있음): 그 점포에서 발주 받지 않는 품목(!isEditableFor)은 목록에서 숨김.
   *       단, 이미 그 날짜·점포에 실제 발주 수량 > 0 이 저장된 품목(hasStoreOrder)은
   *       실수로 안 보이지 않도록 안전 가드로 그대로 표시.
   *     · 전체 현황 표(storeId 없음): 6곳 비교용으로 boardStores 중 한 곳이라도 발주 대상인 품목을
   *       그대로 표시하고, 비대상 지점 셀은 – 로 표시.
   */
  function filterProducts(products, boardStores, visibleStores, orders, storeId, separate, categoryOrder) {
    var list = (products || []).filter(function (p) {
      if (!p || typeof p.id !== 'string') return false;
      var hasOrder = visibleStores.some(function (s) {
        return Number(orders && orders[s.id] && orders[s.id][p.id]) > 0;
      });
      if (separate) {
        return hasOrder || isEditableFor(p, 'dungok');
      }
      if (storeId) {
        var hasStoreOrder = Number(orders && orders[storeId] && orders[storeId][p.id]) > 0;
        return hasStoreOrder || isEditableFor(p, storeId);
      }
      return hasOrder || (p.active !== false && p.orderListed !== false &&
        boardStores.some(function (s) { return Array.isArray(p.storeIds) && p.storeIds.indexOf(s.id) >= 0; }));
    });
    list.sort(orderCompare(separate ? 'dungok' : 'regular', categoryOrder));
    return list;
  }

  /* ---------------- 품목 관리 도우미 (순수 함수) ---------------- */

  /*
   * 품목 관리([품목 관리] 버튼·저장) 권한.
   * FIREBASE-IDENTITY-RULES.md 기준 shared/catalog 는 .write: true 라 DB 규칙 자체에는 계정 제한이 없습니다.
   * 따라서 앱에서 auth.isAdmin 과 같은 기준(최고관리자 hare01 = isRoot 또는 승인된 role==='admin' && active)으로만
   * 버튼과 저장을 허용하고, 일반 직원/비로그인에게는 버튼을 숨깁니다.
   */
  function canManageCatalog(account) {
    if (!account || account.active !== true) return false;
    return account.isRoot === true || account.role === 'admin';
  }

  /* 현재 모드의 발주표 지점 목록: regular → 6개 지점 전부(둔곡 포함), dungok 단독 → 둔곡만 */
  function boardStoresFrom(stores, separate) {
    var list = Array.isArray(stores) ? stores : [];
    return separate
      ? list.filter(function (s) { return s && s.id === 'dungok'; })
      : list.slice();
  }

  function sortStoreIds(ids) {
    var order = (cfg.stores || []).map(function (s) { return s.id; });
    var out = [];
    (ids || []).forEach(function (id) {
      if (order.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
    });
    out.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    return out;
  }

  function storeLabel(storeId, stores) {
    if (MANAGE_STORE_LABELS[storeId]) return MANAGE_STORE_LABELS[storeId];
    var list = stores || cfg.stores || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === storeId) return String(list[i].name || storeId).replace(/점$/, '');
    }
    return storeId;
  }

  /* 품목 관리의 '현재 발주 품목' 기준: 활성·발주표 표시 제품이면서 현재 모드 지점에 발주 대상 */
  function isBoardProduct(p, separate, stores) {
    if (!p || p.active === false || p.orderListed === false) return false;
    var storeIds = Array.isArray(p.storeIds) ? p.storeIds : [];
    if (separate) return !isHiddenFor(p, 'dungok') && storeIds.indexOf('dungok') >= 0;
    var ids = boardStoresFrom(stores, separate).map(function (s) { return s.id; });
    return storeIds.some(function (id) { return ids.indexOf(id) >= 0; });
  }

  /* 초안 변경(fields)을 제품 사본에 적용 */
  function applyChange(p, change) {
    if (!p || !change) return p;
    var next = Object.assign({}, p);
    if (typeof change.orderListed === 'boolean') next.orderListed = change.orderListed;
    if (Array.isArray(change.storeIds)) next.storeIds = change.storeIds.slice();
    if (Array.isArray(change.hiddenStoreIds)) next.hiddenStoreIds = change.hiddenStoreIds.slice();
    if (change.orderRanks && typeof change.orderRanks === 'object') {
      next.orderRanks = Object.assign({}, p.orderRanks || {}, change.orderRanks);
    }
    if (typeof change.category === 'string' && change.category.trim()) next.category = change.category.trim();
    if (typeof change.name === 'string' && change.name.trim()) next.name = change.name.trim();
    if (typeof change.orderName === 'string') next.orderName = change.orderName.trim();
    if (typeof change.productionName === 'string') next.productionName = change.productionName.trim();
    return next;
  }

  function effectiveStoreIds(p, change) {
    if (change && Array.isArray(change.storeIds)) return change.storeIds;
    return (p && Array.isArray(p.storeIds)) ? p.storeIds : [];
  }

  function effectiveHidden(p, change) {
    if (change && Array.isArray(change.hiddenStoreIds)) return change.hiddenStoreIds;
    return (p && Array.isArray(p.hiddenStoreIds)) ? p.hiddenStoreIds : [];
  }

  function isStoreVisibleFor(p, change, storeId) {
    return effectiveStoreIds(p, change).indexOf(storeId) >= 0 &&
      effectiveHidden(p, change).indexOf(storeId) < 0;
  }

  /*
   * 지점별 표시 상태를 원하는 값(visible)으로 맞춥니다.
   *   visible true  → storeIds 에 지점 추가 + hiddenStoreIds 에서 제거
   *   visible false → 발주 대상 지점이면 hiddenStoreIds 에 추가
   *                   (원본에 없던 지점을 초안에서 켰다가 다시 끄면 storeIds 에서 제거해 원상복구 → no-op)
   * 반환된 { storeIds, hiddenStoreIds } 는 mergeChange 로 초안에 합쳐집니다.
   */
  function setStoreVisibility(p, change, storeId, visible) {
    var storeIds = effectiveStoreIds(p, change).slice();
    var hidden = effectiveHidden(p, change).slice();
    var inStores = storeIds.indexOf(storeId) >= 0;
    if (visible) {
      if (!inStores) storeIds.push(storeId);
      hidden = hidden.filter(function (id) { return id !== storeId; });
    } else if (inStores && hidden.indexOf(storeId) < 0) {
      var baseHadStore = !!(p && Array.isArray(p.storeIds) && p.storeIds.indexOf(storeId) >= 0);
      if (baseHadStore) hidden.push(storeId);
      else storeIds = storeIds.filter(function (id) { return id !== storeId; });
    }
    return { storeIds: sortStoreIds(storeIds), hiddenStoreIds: sortStoreIds(hidden) };
  }

  /*
   * 현재 발주 품목 탭의 지점 pill · 점포별로 보기 토글 · 표 셀 토글:
   * 표시 중이면 hiddenStoreIds 에 추가(숨김), 숨김이면 해제, 발주 대상 지점이 아니면 storeIds 에 추가해 표시합니다.
   */
  function toggleStoreVisibility(p, change, storeId) {
    return setStoreVisibility(p, change, storeId, !isStoreVisibleFor(p, change, storeId));
  }

  /* 점포별로 보기 상단 요약: 현재 목록 중 그 지점에서 보이는 품목 수 / 숨긴 품목 수 */
  function storeVisibilitySummary(products, changes, storeId) {
    var visible = 0;
    var hidden = 0;
    (products || []).forEach(function (p) {
      if (!p || !p.id) return;
      if (isStoreVisibleFor(p, changes && changes[p.id], storeId)) visible++;
      else hidden++;
    });
    return { total: visible + hidden, visible: visible, hidden: hidden };
  }

  /*
   * 카테고리 일괄 토글(전체 보임 / 전체 숨김): 제품 목록의 표시 상태를 visible 로 맞춘 새 changes 객체를 돌려줍니다.
   * baseProducts 는 카탈로그 원본 제품, changes 는 현재 초안이며 입력 객체는 변경하지 않습니다.
   */
  function bulkStoreVisibilityChanges(baseProducts, changes, storeId, visible) {
    var next = Object.assign({}, changes || {});
    var touched = 0;
    (baseProducts || []).forEach(function (p) {
      if (!p || !p.id) return;
      if (isStoreVisibleFor(p, next[p.id], storeId) === !!visible) return;
      var fields = setStoreVisibility(p, next[p.id], storeId, visible);
      var merged = mergeChange(p, next[p.id], fields);
      if (merged) next[p.id] = merged;
      else delete next[p.id];
      touched++;
    });
    return { changes: next, touched: touched };
  }

  /* 한눈에 표 보기 셀 기호: 보임 ✓ / 숨김 – */
  function matrixCellSymbol(visible) {
    return visible ? '✓' : '–';
  }

  /* 보기 모드 기본값: 모바일(<=700px)은 점포별로 보기, PC는 한눈에 표 보기. 저장된 선택이 있으면 그 값 우선 */
  function resolveManageViewMode(saved, isNarrow) {
    if (saved === 'store' || saved === 'matrix' || saved === 'cards') return saved;
    return isNarrow ? 'store' : 'matrix';
  }

  /* 제품 추가 탭 프리셋의 storeIds (all: 전체 / noDungok: 둔곡 제외 / dungok: 둔곡만) */
  function addPresetStoreIds(presetId, stores) {
    var list = (stores && stores.length) ? stores : (cfg.stores || []);
    var ids = sortStoreIds(list.map(function (s) { return s.id; }));
    if (presetId === 'noDungok') return ids.filter(function (id) { return id !== 'dungok'; });
    if (presetId === 'dungok') return ids.filter(function (id) { return id === 'dungok'; });
    return ids;
  }

  /* 프리셋 라벨 · 적용 지점 요약 (토스트 · 추가 탭 안내에 사용) */
  function addPresetInfo(presetId, stores) {
    var id = (presetId === 'noDungok' || presetId === 'dungok') ? presetId : 'all';
    var list = (stores && stores.length) ? stores : (cfg.stores || []);
    var ids = addPresetStoreIds(id, list);
    var labels = ids.map(function (sid) { return storeLabel(sid, list); });
    var label = id === 'noDungok' ? '둔곡 제외 5곳' : id === 'dungok' ? '둔곡만' : ('전체 ' + ids.length + '곳');
    return {
      id: id,
      label: label,
      storeIds: ids,
      labels: labels,
      summary: label + ' (' + labels.join(' · ') + ')'
    };
  }

  /* 제품 추가 탭의 storeIds 선택 pill 토글 */
  function toggleStoreSelection(p, change, storeId) {
    var storeIds = effectiveStoreIds(p, change).slice();
    var hidden = effectiveHidden(p, change).slice();
    if (storeIds.indexOf(storeId) >= 0 && hidden.indexOf(storeId) < 0) {
      storeIds = storeIds.filter(function (id) { return id !== storeId; });
      hidden = hidden.filter(function (id) { return id !== storeId; });
    } else {
      if (storeIds.indexOf(storeId) < 0) storeIds.push(storeId);
      hidden = hidden.filter(function (id) { return id !== storeId; });
    }
    return { storeIds: sortStoreIds(storeIds), hiddenStoreIds: sortStoreIds(hidden) };
  }

  function sameStringArray(a, b) {
    var x = (a || []).slice().sort();
    var y = (b || []).slice().sort();
    if (x.length !== y.length) return false;
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  /* 변경 초안이 원본 제품과 같아지면(토글 복귀 등) no-op 으로 판단해 초안에서 제거합니다. */
  function isChangeNoop(base, change) {
    if (!change) return true;
    if (typeof change.orderListed === 'boolean' && change.orderListed !== (base.orderListed !== false)) return false;
    if (Array.isArray(change.storeIds) && !sameStringArray(change.storeIds, base.storeIds || [])) return false;
    if (Array.isArray(change.hiddenStoreIds) && !sameStringArray(change.hiddenStoreIds, base.hiddenStoreIds || [])) return false;
    if (change.orderRanks && typeof change.orderRanks === 'object') {
      var keys = Object.keys(change.orderRanks);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (change.orderRanks[k] !== (base.orderRanks && base.orderRanks[k])) return false;
      }
    }
    if (typeof change.category === 'string' && change.category.trim() && change.category.trim() !== effectiveCategory(base)) return false;
    if (typeof change.name === 'string' && change.name.trim() && change.name.trim() !== String(base.name || '').trim()) return false;
    if (typeof change.orderName === 'string' && change.orderName.trim() !== String(base.orderName || '').trim()) return false;
    if (typeof change.productionName === 'string' && change.productionName.trim() !== String(base.productionName || '').trim()) return false;
    return true;
  }

  function mergeChange(base, change, fields) {
    var next = Object.assign({}, change || {});
    Object.keys(fields || {}).forEach(function (k) {
      if (k === 'orderRanks') next.orderRanks = Object.assign({}, next.orderRanks || {}, fields.orderRanks || {});
      else if (k === 'name') {
        /* 고객 판매명은 비울 수 없음: 빈 값으로 돌리면 원래 이름으로 복귀 */
        var nm = String(fields.name === undefined || fields.name === null ? '' : fields.name);
        next.name = nm.trim() ? nm : String(base.name || '');
      } else next[k] = fields[k];
    });
    return isChangeNoop(base, next) ? null : next;
  }

  /*
   * 같은 분류 안에서 index 품목을 dir(-1 위 / +1 아래)로 한 칸 이동한 뒤,
   * 분류 내 모든 품목에 0..n-1 순서값을 다시 부여합니다. (빈 순서값이 있어도 정렬이 안정적)
   */
  function reorderCategoryRanks(orderedIds, index, dir) {
    if (!Array.isArray(orderedIds) || !orderedIds.length) return null;
    var target = index + (dir < 0 ? -1 : 1);
    if (index < 0 || index >= orderedIds.length || target < 0 || target >= orderedIds.length) return null;
    var arr = orderedIds.slice();
    var tmp = arr[index];
    arr[index] = arr[target];
    arr[target] = tmp;
    var ranks = {};
    arr.forEach(function (id, i) { ranks[id] = i; });
    return ranks;
  }

  /* ---------- 한눈에 표 보기 드래그 정렬 도우미 (순수 함수) ---------- */

  /* 검색어가 입력된 동안에는 필터된 부분 목록으로 전체 순서가 꼬이지 않도록 드래그를 잠급니다. */
  function matrixDragLocked(search) {
    return !!(search && String(search).trim());
  }

  function normalizeDropPosition(position) {
    return position === 'after' ? 'after' : 'before';
  }

  /*
   * 한눈에 표 보기 드래그 드롭 허용 판정:
   *   · 검색 중이면 항상 불가
   *   · 같은 카테고리 행끼리만 허용 (다른 카테고리 행으로 떨어뜨려 분류가 바뀌는 사고 방지)
   *   · 자기 자신 위/아래에는 드롭 불가
   */
  function matrixDropAllowed(fromCategory, targetCategory, searching, fromId, targetId) {
    if (matrixDragLocked(searching)) return false;
    if (!fromId || !targetId || fromId === targetId) return false;
    var a = String(fromCategory === undefined || fromCategory === null ? '' : fromCategory);
    var b = String(targetCategory === undefined || targetCategory === null ? '' : targetCategory);
    return !!a && a === b;
  }

  /*
   * orderedIds(현재 표시 순서)에서 fromId 를 targetId 의 앞(before)/뒤(after)로 옮긴
   * 결과 순서(order)와 0..n-1 순서값(ranks)을 돌려줍니다. 옮겨도 순서가 그대로면 null(no-op).
   */
  function computeMatrixMove(orderedIds, fromId, targetId, position) {
    if (!Array.isArray(orderedIds) || !orderedIds.length) return null;
    if (!fromId || !targetId || fromId === targetId) return null;
    var ids = orderedIds.slice();
    var from = ids.indexOf(fromId);
    if (from < 0 || ids.indexOf(targetId) < 0) return null;
    ids.splice(from, 1);
    var at = ids.indexOf(targetId);
    if (at < 0) return null;
    ids.splice(normalizeDropPosition(position) === 'after' ? at + 1 : at, 0, fromId);
    var changed = false;
    for (var i = 0; i < ids.length; i++) {
      if (ids[i] !== orderedIds[i]) { changed = true; break; }
    }
    if (!changed) return null;
    var ranks = {};
    ids.forEach(function (id, i) { ranks[id] = i; });
    return { order: ids, ranks: ranks };
  }

  /*
   * 발주 목록을 카테고리 순서대로 묶어 [{ category, products }] 로 돌려줍니다.
   * (제품이 하나도 없는 카테고리는 표시하지 않습니다)
   */
  function groupProductsByCategory(products, categoryOrderList) {
    var order = effectiveCategoryOrder(products, categoryOrderList);
    var map = {};
    (products || []).forEach(function (p) {
      var c = effectiveCategory(p);
      if (!map[c]) map[c] = [];
      map[c].push(p);
    });
    var groups = [];
    order.forEach(function (c) {
      if (map[c] && map[c].length) groups.push({ category: c, products: map[c] });
    });
    return groups;
  }

  /* 제품 추가 탭 원클릭 추가 초안: orderListed true + (지정 시) 카테고리 + 프리셋 지점(기본 전체 6곳) 표시 */
  function buildBoardAddFields(base, chosenCategory, stores, presetId) {
    var presetStores = addPresetStoreIds(presetId || 'all', stores);
    var fields = { orderListed: true, storeIds: presetStores, hiddenStoreIds: [] };
    var cat = String(chosenCategory || '').trim();
    if (cat) fields.category = cat;
    return fields;
  }

  /*
   * 품목 관리 화면용 현재 발주 품목(표시 순서대로) 과 추가 가능 품목 목록을 계산합니다.
   * changes(초안)가 반영된 유효 상태 기준이며, categoryOrderDraft 가 있으면 그 순서를 우선합니다.
   */
  function buildManageLists(catalog, separate, changes, categoryOrderDraft) {
    var cat = catalog || {};
    var stores = cat.stores || [];
    var baseOrder = storedCategoryOrder(cat);
    var products = (cat.products || []).map(function (p) {
      return applyChange(p, changes && changes[p.id]);
    });
    var orderList = effectiveCategoryOrder(products, Array.isArray(categoryOrderDraft) ? categoryOrderDraft : baseOrder);
    var categoryOrder = categoryOrderMap(orderList);
    var current = products.filter(function (p) { return isBoardProduct(p, separate, stores); });
    current.sort(orderCompare(separate ? 'dungok' : 'regular', categoryOrder));
    var onBoard = {};
    current.forEach(function (p) { onBoard[p.id] = true; });
    var addable = products.filter(function (p) {
      if (!p || !p.id || p.active === false || p.mergedIntoProductId) return false;
      return !onBoard[p.id];
    });
    addable.sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
    return {
      current: current,
      addable: addable,
      stores: stores,
      categories: orderList,
      groups: groupProductsByCategory(current, orderList)
    };
  }

  /* raw catalog 의 products 배열/객체에서 제품 id → 실제 저장 키(배열 인덱스 등) 찾기 */
  function productKeyMap(rawCatalog) {
    var map = {};
    var raw = rawCatalog && rawCatalog.products;
    if (Array.isArray(raw)) {
      raw.forEach(function (p, i) {
        if (p && typeof p === 'object' && typeof p.id === 'string') map[p.id] = String(i);
      });
    } else if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach(function (k) {
        var p = raw[k];
        if (p && typeof p === 'object' && typeof p.id === 'string') map[p.id] = k;
      });
    }
    return map;
  }

  /*
   * 최소 patch payload 생성: shared/catalog 루트에 multi-path update 할 객체.
   * 전체 catalog 를 덮어쓰지 않고 바뀐 제품의 바뀐 필드(products/{key}/field)만 포함합니다.
   *   예) { 'products/12/orderListed': false, 'products/15/hiddenStoreIds': ['dunsan'] }
   * hiddenStoreIds 가 비면 null 로 보내 해당 필드를 제거합니다. (orderName/productionName 도 동일)
   * categoryOrderInfo = { baseEffective:[...], next:[...] } 가 있으면 카테고리 순서가 바뀐 경우에만
   * 루트 필드 categoryOrder 를 통째로(작은 배열 1개) 추가합니다.
   */
  function buildCatalogPatch(rawCatalog, baseProducts, changes, categoryOrderInfo) {
    var keys = productKeyMap(rawCatalog);
    var patch = {};
    var changedProducts = 0;
    (baseProducts || []).forEach(function (p) {
      if (!p || !p.id) return;
      var ch = changes && changes[p.id];
      if (!ch) return;
      var key = keys[p.id];
      if (key === undefined || key === null) return;
      var prefix = 'products/' + key + '/';
      var touched = false;
      if (typeof ch.orderListed === 'boolean' && ch.orderListed !== (p.orderListed !== false)) {
        patch[prefix + 'orderListed'] = ch.orderListed;
        touched = true;
      }
      if (Array.isArray(ch.storeIds) && !sameStringArray(ch.storeIds, p.storeIds || [])) {
        patch[prefix + 'storeIds'] = sortStoreIds(ch.storeIds);
        touched = true;
      }
      if (Array.isArray(ch.hiddenStoreIds) && !sameStringArray(ch.hiddenStoreIds, p.hiddenStoreIds || [])) {
        patch[prefix + 'hiddenStoreIds'] = ch.hiddenStoreIds.length ? sortStoreIds(ch.hiddenStoreIds) : null;
        touched = true;
      }
      if (ch.orderRanks && typeof ch.orderRanks === 'object') {
        Object.keys(ch.orderRanks).forEach(function (mk) {
          var val = ch.orderRanks[mk];
          if ((mk === 'regular' || mk === 'dungok' || mk === 'common') && isSafeInt(val) && val >= 0 &&
            val !== (p.orderRanks && p.orderRanks[mk])) {
            patch[prefix + 'orderRanks/' + mk] = val;
            touched = true;
          }
        });
      }
      if (typeof ch.name === 'string' && ch.name.trim() && ch.name.trim() !== String(p.name || '').trim()) {
        patch[prefix + 'name'] = ch.name.trim();
        touched = true;
      }
      if (typeof ch.category === 'string' && ch.category.trim() && ch.category.trim() !== effectiveCategory(p)) {
        patch[prefix + 'category'] = ch.category.trim();
        touched = true;
      }
      if (typeof ch.orderName === 'string' && ch.orderName.trim() !== String(p.orderName || '').trim()) {
        patch[prefix + 'orderName'] = ch.orderName.trim() ? ch.orderName.trim() : null;
        touched = true;
      }
      if (typeof ch.productionName === 'string' && ch.productionName.trim() !== String(p.productionName || '').trim()) {
        patch[prefix + 'productionName'] = ch.productionName.trim() ? ch.productionName.trim() : null;
        touched = true;
      }
      if (touched) changedProducts++;
    });
    if (categoryOrderInfo && Array.isArray(categoryOrderInfo.next)) {
      var baseEff = Array.isArray(categoryOrderInfo.baseEffective)
        ? categoryOrderInfo.baseEffective
        : effectiveCategoryOrder(baseProducts || [], storedCategoryOrder(rawCatalog));
      if (!sameOrderedStrings(baseEff, categoryOrderInfo.next)) {
        patch['categoryOrder'] = categoryOrderInfo.next.slice();
      }
    }
    return { patch: patch, count: changedProducts, paths: Object.keys(patch) };
  }

  /* 확인 모달용 변경 요약 */
  function summarizeChanges(baseProducts, changes, stores, categoryOrderInfo) {
    var out = [];
    (baseProducts || []).forEach(function (p) {
      var ch = changes && changes[p.id];
      if (!ch || isChangeNoop(p, ch)) return;
      var details = [];
      if (typeof ch.orderListed === 'boolean' && ch.orderListed !== (p.orderListed !== false)) {
        details.push(ch.orderListed ? '발주표에 추가' : '발주표에서 빼기');
      }
      if (Array.isArray(ch.storeIds)) {
        var baseIds = p.storeIds || [];
        ch.storeIds.filter(function (id) { return baseIds.indexOf(id) < 0; }).forEach(function (id) {
          details.push(storeLabel(id, stores) + ' 지점 대상 추가');
        });
        baseIds.filter(function (id) { return ch.storeIds.indexOf(id) < 0; }).forEach(function (id) {
          details.push(storeLabel(id, stores) + ' 지점 대상 제외');
        });
      }
      if (Array.isArray(ch.hiddenStoreIds)) {
        var baseHidden = p.hiddenStoreIds || [];
        ch.hiddenStoreIds.filter(function (id) { return baseHidden.indexOf(id) < 0; }).forEach(function (id) {
          details.push(storeLabel(id, stores) + ' 숨김');
        });
        baseHidden.filter(function (id) { return ch.hiddenStoreIds.indexOf(id) < 0; }).forEach(function (id) {
          details.push(storeLabel(id, stores) + ' 표시');
        });
      }
      if (ch.orderRanks && typeof ch.orderRanks === 'object') {
        var rankChanged = Object.keys(ch.orderRanks).some(function (k) {
          return ch.orderRanks[k] !== (p.orderRanks && p.orderRanks[k]);
        });
        if (rankChanged) details.push('발주 순서 변경');
      }
      if (typeof ch.category === 'string' && ch.category.trim() && ch.category.trim() !== effectiveCategory(p)) {
        details.push('분류 → ' + ch.category.trim());
      }
      if (typeof ch.name === 'string' && ch.name.trim() && ch.name.trim() !== String(p.name || '').trim()) {
        details.push('고객 판매명 → ' + ch.name.trim());
      }
      if (typeof ch.orderName === 'string' && ch.orderName.trim() !== String(p.orderName || '').trim()) {
        details.push('발주표 약칭 → ' + (ch.orderName.trim() || '없음(판매명 사용)'));
      }
      if (typeof ch.productionName === 'string' && ch.productionName.trim() !== String(p.productionName || '').trim()) {
        details.push('생산일지 약칭 → ' + (ch.productionName.trim() || '없음(판매명 사용)'));
      }
      if (details.length) out.push({ id: p.id, name: p.name || p.id, details: details });
    });
    if (categoryOrderInfo && Array.isArray(categoryOrderInfo.next)) {
      var baseEff = Array.isArray(categoryOrderInfo.baseEffective) ? categoryOrderInfo.baseEffective : [];
      if (!sameOrderedStrings(baseEff, categoryOrderInfo.next)) {
        var added = categoryOrderInfo.next.filter(function (c) { return baseEff.indexOf(c) < 0; });
        var catDetails = ['카테고리 순서 변경'];
        if (added.length) catDetails.push('새 카테고리 추가: ' + added.join(', '));
        out.push({ id: 'categoryOrder', name: '카테고리 순서', details: catDetails });
      }
    }
    return out;
  }

  /* 선택 매장에서 수량 입력이 가능한 제품(저장 대상) */
  function getEditableProducts(products, storeId) {
    return (products || []).filter(function (p) {
      return isEditableFor(p, storeId);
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

  /* 발주표 품목명 2단 구조: 약칭(orderName)이 있으면 진한 메인 + 은은한 판매명 보조, 없거나 같으면 name 만 */
  function orderNameParts(p) {
    var name = String((p && p.name) || '');
    var abbr = String((p && p.orderName) || '').trim();
    if (abbr && abbr !== name) return { main: abbr, sub: name, hasAbbr: true };
    return { main: name, sub: '', hasAbbr: false };
  }

  function shortStoreName(s) {
    if (!s) return '';
    if (SHORT_STORE[s.id]) return SHORT_STORE[s.id];
    return String(s.name || s.id || '').slice(0, 1);
  }

  /* 모바일 전지점 발주표 헤더용 2글자 약칭 (PC는 shortStoreName 풀네임 유지) */
  function mobileStoreName(s) {
    if (!s) return '';
    if (MOBILE_SHORT_STORE[s.id]) return MOBILE_SHORT_STORE[s.id];
    return String(shortStoreName(s) || '').slice(0, 2);
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container, item, params) {
    var separate = !!(item && (item.mode === 'dungok' || item.id === 'dungok'));
    var modeLabel = separate ? '제품발주표 (둔곡)' : '제품 발주표';

    /* 모바일 전지점 발주표 전용 화면 표시(좌우 여백 최소화 · 가로 흔들림 차단, root-v9). cleanup에서 제거합니다. */
    if (container && container.classList) container.classList.add('order-page');
    var contentEl = (container && container.closest) ? container.closest('.content') : null;
    if (contentEl && contentEl.classList) contentEl.classList.add('order-bleed');

    /* 대시보드 매장 카드에서 #/order?store=dunsan · #/order?store=dungok 로 바로 진입 가능
       (전지점 모드에도 둔곡점이 포함되므로 store=dungok 딥링크를 그대로 허용합니다.) */
    var requestedStore = (params && params.store) ? String(params.store) : '';
    if (requestedStore && !cfg.stores.some(function (s) { return s.id === requestedStore; })) requestedStore = '';
    if (requestedStore && requestedStore !== 'dungok' && separate) requestedStore = '';

    var state = {
      date: util.todayKST(),
      store: requestedStore,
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
      collapsedCats: new Set(),
      saving: false,
      destroyed: false,
      manage: {
        open: false,
        tab: 'list',
        search: '',
        category: '',
        addSearch: '',
        changes: {},
        confirm: false,
        saving: false,
        error: '',
        categoryOrder: null,
        newCategory: '',
        editingNames: {},
        addCatChoice: {},
        collapsed: {},
        viewMode: '',
        storeView: '',
        addPreset: 'all'
      }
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
      '<section class="card data-card">' +
        '<div class="data-card-head" id="order-toolbar"></div>' +
        '<div id="order-banners" class="banner-wrap"></div>' +
        '<div id="order-table"></div>' +
        '<div class="data-table-foot" id="order-foot"></div>' +
      '</section>' +
      '<div id="order-actionbar"></div>' +
      '<dialog id="order-product-dialog" class="ws-dialog product-dialog" aria-label="제품 정보"></dialog>' +
      '<dialog id="order-manage-dialog" class="ws-dialog order-manage-dialog" aria-label="품목 관리"></dialog>';

    var headHost = container.querySelector('#order-head-action');
    var toolbarHost = container.querySelector('#order-toolbar');
    var bannerHost = container.querySelector('#order-banners');
    var tableHost = container.querySelector('#order-table');
    var footHost = container.querySelector('#order-foot');
    var actionBarHost = container.querySelector('#order-actionbar');
    var productDialog = container.querySelector('#order-product-dialog');
    var manageDialog = container.querySelector('#order-manage-dialog');

    function getCatalog() {
      if (state.catalog) return state.catalog;
      return normalizeCatalog(null);
    }

    function getBoardStores() {
      /* regular(전지점) 는 둔곡점을 포함한 6개 지점 전부, separate(둔곡 단독) 는 둔곡만 */
      return boardStoresFrom(getCatalog().stores, separate);
    }

    function getVisibleStores() {
      var board = getBoardStores();
      if (state.store) return board.filter(function (s) { return s.id === state.store; });
      return board;
    }

    function getCategoryOrder() {
      var cat = getCatalog();
      return categoryOrderMap(effectiveCategoryOrder(cat.products, cat.categoryOrder || cat.orderCategories || []));
    }

    /* 검색과 무관한, 현재 화면 기준 제품 목록 (선택 매장 문맥 포함) */
    function getBaseProducts() {
      var cat = getCatalog();
      return filterProducts(cat.products, getBoardStores(), getVisibleStores(), state.orders, state.store, separate, getCategoryOrder());
    }

    function getFilteredProducts() {
      var list = getBaseProducts();
      var q = String(state.search || '').trim().toLowerCase();
      if (!q) return list;
      return list.filter(function (p) {
        return String(p.name || '').toLowerCase().indexOf(q) >= 0 ||
          String(p.orderName || '').toLowerCase().indexOf(q) >= 0 ||
          String(p.productionName || '').toLowerCase().indexOf(q) >= 0 ||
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
          (entry.orderName ? '<div><dt>발주표 약칭</dt><dd>' + esc(entry.orderName) + '</dd></div>' : '') +
          (entry.productionName ? '<div><dt>생산일지 약칭</dt><dd>' + esc(entry.productionName) + '</dd></div>' : '') +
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

    /* 헤더 우측 한 줄 요약: 표시 품목 수 · 합계 (기존 상단 KPI 카드는 대시보드로 이동) */
    function headSummaryInfo() {
      var products = getFilteredProducts();
      var stores = getVisibleStores();
      var totals = computeBoardTotals(products, stores, currentQty);
      return { count: products.length, total: totals.total };
    }

    function renderHeadAction() {
      var info = headSummaryInfo();
      var status = saveStatusInfo();
      var actionBtn;
      if (state.store) {
        var disabled = (!state.dirtyCount || state.saving) ? ' disabled' : '';
        actionBtn = '<button type="button" class="btn btn-primary" data-order-action="save"' + disabled + '>' +
          (state.saving ? '저장 중…' : '발주 저장') + '</button>';
      } else {
        actionBtn = '<button type="button" class="btn btn-primary" data-order-action="start-entry">매장별 입력</button>';
      }
      /* [품목 관리] 버튼은 관리자(최고관리자 hare01 · 승인된 admin)에게만 보입니다. */
      var manageBtn = canManageCatalog(auth.getAccount())
        ? '<button type="button" class="btn btn-ghost order-manage-btn" data-order-action="open-manage">품목 관리</button>'
        : '';
      headHost.innerHTML =
        '<span class="order-head-meta">' +
          '<span class="order-head-summary">표시 ' + fmtInt(info.count) + '품목 · 합계 ' + fmtInt(info.total) + '개</span>' +
          '<span class="status-badge ' + badgeClass(status.kind) + '" title="' + esc(status.sub) + '"><span class="status-dot ' + dotClass(status.kind) + '"></span>' + esc(status.text) + '</span>' +
        '</span>' +
        manageBtn + actionBtn;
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
            '<button type="button" class="btn btn-sm btn-ghost order-collapse-all" data-order-action="toggle-all-cats" aria-label="카테고리 전체 접기 또는 펼치기">' + esc(collapseAllLabel()) + '</button>' +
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

    /* 발주표 품목명: orderName(발주표 약칭)이 있으면 진하게 + 은은한 고객 판매명 보조, 없거나 같으면 name 만 */
    function orderRowNameHtml(p) {
      var parts = orderNameParts(p);
      if (parts.hasAbbr) {
        return '<span class="ord-name-abbr">' + esc(parts.main) + '</span><span class="ord-name-sales">' + esc(parts.sub) + '</span>';
      }
      return esc(parts.main);
    }

    function rowQtyHtml(p, s, showInput) {
      var value = currentQty(s.id, p.id);
      var eligible = isEligible(p, s.id);
      if (showInput) {
        var editable = isEditableFor(p, s.id);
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

    /* ---------------- 발주표 카테고리 아코디언 ---------------- */

    function isSearching() {
      return !!String(state.search || '').trim();
    }

    /* 표에 실제로 표시되는 카테고리 목록 (정렬 순서 유지) */
    function tableCategories() {
      var list = getFilteredProducts();
      var cats = [];
      list.forEach(function (p) {
        var c = String(p.category || '미분류');
        if (cats.indexOf(c) < 0) cats.push(c);
      });
      return cats;
    }

    /* 모든 카테고리가 접혀 있는지 (검색 중에는 자동 펼침이므로 펼침으로 간주) */
    function allCategoriesCollapsed() {
      if (isSearching()) return false;
      var cats = tableCategories();
      if (!cats.length) return false;
      for (var i = 0; i < cats.length; i++) if (!state.collapsedCats.has(cats[i])) return false;
      return true;
    }

    function collapseAllLabel() {
      return allCategoriesCollapsed() ? '전체 펼치기' : '전체 접기';
    }

    /* 현재 표 DOM에 렌더링된 카테고리 목록 (검색 필터 반영) */
    function renderedCategoryNames() {
      var out = [];
      if (!tableHost || !tableHost.querySelectorAll) return out;
      var rows = tableHost.querySelectorAll('tr.cat-row');
      for (var i = 0; i < rows.length; i++) {
        var c = rows[i].getAttribute('data-cat-row');
        if (c && out.indexOf(c) < 0) out.push(c);
      }
      return out;
    }

    function domAllCategoriesCollapsed() {
      if (!tableHost || !tableHost.querySelectorAll) return false;
      var rows = tableHost.querySelectorAll('tr.cat-row');
      if (!rows.length) return false;
      for (var i = 0; i < rows.length; i++) {
        if (!rows[i].classList.contains('is-collapsed')) return false;
      }
      return true;
    }

    function updateCollapseAllLabel() {
      var btn = toolbarHost && toolbarHost.querySelector ? toolbarHost.querySelector('[data-order-action="toggle-all-cats"]') : null;
      if (!btn) return;
      btn.textContent = domAllCategoriesCollapsed() ? '전체 펼치기' : '전체 접기';
    }

    /* 카테고리 접힘 상태를 표 DOM에 즉시 반영 (해당 카테고리 제품 행만 hidden) */
    function applyCategoryCollapseDom(cats, collapsed) {
      if (!tableHost || !tableHost.querySelectorAll) return;
      var want = {};
      (cats || []).forEach(function (c) { want[c] = true; });
      var rows = tableHost.querySelectorAll('tr[data-row]');
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        if (!want[r.getAttribute('data-cat')]) continue;
        r.classList.toggle('is-collapsed-row', !!collapsed);
        if (collapsed) r.setAttribute('hidden', '');
        else r.removeAttribute('hidden');
      }
      var catRows = tableHost.querySelectorAll('tr.cat-row');
      for (var j = 0; j < catRows.length; j++) {
        var cr = catRows[j];
        if (!want[cr.getAttribute('data-cat-row')]) continue;
        cr.classList.toggle('is-collapsed', !!collapsed);
        var b = cr.querySelector('.order-cat-toggle');
        if (b) {
          b.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
          b.setAttribute('title', collapsed ? '분류 펼치기' : '분류 접기');
        }
      }
      updateCollapseAllLabel();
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
        updateCollapseAllLabel();
        return;
      }

      var colspan = showInput ? 2 : (visibleStores.length + 2);
      var thead = '<tr><th class="col-name">품목</th>' +
        (showInput
          ? '<th>수량</th>'
          : visibleStores.map(function (s) {
              /* PC: 풀네임(둔산·갤러리아·건양대…) / 모바일(≤700px): 2글자 약칭(둔산·갤러·건양…) */
              return '<th title="' + esc(s.name) + '">' +
                '<span class="col-full">' + esc(shortStoreName(s)) + '</span>' +
                '<span class="col-short" aria-hidden="true">' + esc(mobileStoreName(s)) + '</span></th>';
            }).join('') + '<th>합계</th>') +
        '</tr>';

      /* 카테고리별 묶음 (검색 중에는 결과가 있는 카테고리를 자동 펼침) */
      var searching = isSearching();
      var groups = [];
      products.forEach(function (p) {
        var category = String(p.category || '미분류');
        var last = groups.length ? groups[groups.length - 1] : null;
        if (!last || last.category !== category) {
          last = { category: category, products: [] };
          groups.push(last);
        }
        last.products.push(p);
      });

      var tbody = '';
      groups.forEach(function (g) {
        var catName = g.category;
        var collapsed = !searching && state.collapsedCats.has(catName);
        tbody += '<tr class="cat-row' + (collapsed ? ' is-collapsed' : '') + '" data-cat-row="' + esc(catName) + '">' +
          '<th colspan="' + colspan + '">' +
            '<button type="button" class="order-cat-toggle" data-order-action="toggle-cat" data-cat="' + esc(catName) + '" aria-expanded="' + (collapsed ? 'false' : 'true') + '" title="' + (collapsed ? '분류 펼치기' : '분류 접기') + '">' +
              '<span class="order-cat-chevron" aria-hidden="true">▾</span>' +
              '<span class="order-cat-name">' + esc(catName) + '</span>' +
              '<span class="order-cat-count">' + fmtInt(g.products.length) + '품목</span>' +
            '</button>' +
          '</th>' +
        '</tr>';
        g.products.forEach(function (p) {
          tbody += '<tr class="order-item-row' + (collapsed ? ' is-collapsed-row' : '') + '" data-row="' + esc(p.id) + '" data-cat="' + esc(catName) + '"' + (collapsed ? ' hidden' : '') + '>';
          tbody += '<th scope="row" class="col-name' + (p.active === false ? ' is-inactive' : '') + '">' +
            '<button type="button" class="product-link" data-order-action="preview" data-pid="' + esc(p.id) + '" title="가격 · 원산지 · 지점 정보 보기">' +
            orderRowNameHtml(p) + '</button>' + (p.active === false ? '<span class="tag-inactive">중단</span>' : '') + '</th>';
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
      });

      /* is-all: 품목 + 6개 점포 + 합계 = 8열 전지점 조회 표 (모바일 한 화면 맞춤 CSS 대상) */
      var isAllStores = !showInput && visibleStores.length >= 6;
      tableHost.innerHTML =
        '<div class="table-scroll" data-order-scroll>' +
          '<table class="data-table order-table' + (showInput ? ' is-entry' : '') + (isAllStores ? ' is-all' : '') + '">' +
            '<thead>' + thead + '</thead>' +
            '<tbody>' + tbody + '</tbody>' +
          '</table>' +
        '</div>';
      updateCollapseAllLabel();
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

    /* ---------------- 품목 관리 모달 ---------------- */

    function baseProductById(pid) {
      var list = getCatalog().products || [];
      for (var i = 0; i < list.length; i++) if (list[i].id === pid) return list[i];
      return null;
    }

    /* 품목 관리 모달의 보기 모드 기억(세션) — 모바일은 점포별로 보기, PC는 한눈에 표 보기 기본 */
    function isNarrowViewport() {
      try {
        return typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth <= 700;
      } catch (e) { return false; }
    }
    function readManageViewMode() {
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage) return sessionStorage.getItem(MANAGE_VIEW_STORAGE_KEY) || '';
      } catch (e) { /* ignore */ }
      return '';
    }
    function writeManageViewMode(mode) {
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage) sessionStorage.setItem(MANAGE_VIEW_STORAGE_KEY, mode);
      } catch (e) { /* ignore */ }
    }

    /* 품목 관리 모달에서 다루는 지점 목록: regular → 6곳, dungok 단독 → 둔곡만 */
    function manageBoardStores() {
      var cat = getCatalog();
      var stores = cat.stores.length ? cat.stores : (cfg.stores || []);
      return boardStoresFrom(stores, separate);
    }

    /* 점포별로 보기 · 한눈에 표 보기의 현재 선택 점포 (dungok 단독 모드면 둔곡 고정) */
    function manageActiveStoreId(boardStores, m) {
      if (separate) return 'dungok';
      var saved = m.storeView;
      for (var i = 0; i < boardStores.length; i++) if (boardStores[i].id === saved) return saved;
      return boardStores.length ? boardStores[0].id : '';
    }

    function setManageChange(pid, fields) {
      var base = baseProductById(pid);
      if (!base) return;
      var next = mergeChange(base, state.manage.changes[pid], fields);
      if (next) state.manage.changes[pid] = next;
      else delete state.manage.changes[pid];
    }

    function renderManageShell() {
      if (!manageDialog) return;
      manageDialog.innerHTML =
        '<div class="omg-head">' +
          '<div>' +
            '<span class="eyebrow">ORDER ITEMS</span>' +
            '<h3>품목 관리</h3>' +
            '<p class="dialog-sub">카테고리 → 제품 구조로 발주 품목 · 카테고리 순서 · 이름·약칭 · 지점별 표시 · 순서를 설정합니다. 변경은 [변경사항 저장]을 눌러야 반영됩니다.</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-order-action="manage-close" aria-label="닫기">✕</button>' +
        '</div>' +
        '<div class="omg-tabs" role="tablist">' +
          '<button type="button" class="omg-tab" role="tab" data-order-action="manage-tab" data-tab="list" id="omg-tab-list">현재 발주 품목 <span class="omg-tab-count" id="omg-tab-count">0</span></button>' +
          '<button type="button" class="omg-tab" role="tab" data-order-action="manage-tab" data-tab="add" id="omg-tab-add">제품 추가</button>' +
        '</div>' +
        '<div class="omg-body">' +
          '<div class="omg-pane" data-manage-pane="list">' +
            '<div class="omg-viewmode" role="tablist" aria-label="현재 발주 품목 보기 방식">' +
              '<button type="button" class="omg-viewmode-btn" role="tab" data-order-action="manage-view-mode" data-view="store" id="omg-view-store">점포별로 보기</button>' +
              '<button type="button" class="omg-viewmode-btn" role="tab" data-order-action="manage-view-mode" data-view="matrix" id="omg-view-matrix">한눈에 표 보기</button>' +
              '<button type="button" class="omg-viewmode-btn" role="tab" data-order-action="manage-view-mode" data-view="cards" id="omg-view-cards">제품별 편집</button>' +
            '</div>' +
            '<div class="omg-filters">' +
              '<label class="search-box omg-search"><span class="sr-only">품목 검색</span>' +
                '<input type="search" class="search-input" data-order-manage-search="list" placeholder="품목명 · 약칭 · 분류 검색" autocomplete="off"></label>' +
            '</div>' +
            '<div class="omg-cat-add" data-manage-cat-add>' +
              '<input type="text" class="omg-cat-add-input" data-order-new-category placeholder="새 카테고리 이름 (예: 시즌 빵)" aria-label="새 카테고리 이름" autocomplete="off">' +
              '<button type="button" class="btn btn-sm" data-order-action="manage-add-category">+ 카테고리 추가</button>' +
            '</div>' +
            '<div class="omg-storebar" id="omg-storebar" hidden></div>' +
            '<div class="omg-list" id="omg-list"></div>' +
          '</div>' +
          '<div class="omg-pane" data-manage-pane="add" hidden>' +
            '<div class="omg-filters">' +
              '<label class="search-box omg-search"><span class="sr-only">추가할 제품 검색</span>' +
                '<input type="search" class="search-input" data-order-manage-search="add" placeholder="발주표에 빠진 제품 검색 (이름 · 약칭 · 분류)" autocomplete="off"></label>' +
            '</div>' +
            '<div class="omg-preset-row" role="group" aria-label="추가할 기본 발주 지점 프리셋">' +
              '<span class="omg-preset-label">추가할 지점</span>' +
              ADD_STORE_PRESETS.map(function (pr) {
                return '<button type="button" class="omg-preset-pill" data-order-action="manage-add-preset" data-preset="' + esc(pr.id) + '">' + esc(pr.label) + '</button>';
              }).join('') +
              '<span class="omg-preset-hint" id="omg-preset-hint"></span>' +
            '</div>' +
            '<div class="omg-list" id="omg-add-list"></div>' +
            '<div class="omg-add-note">' +
              '<span>완전히 새로운 제품은 <strong>신제품 등록</strong>에서 추가해 주세요.</span>' +
              '<a class="btn btn-sm" href="#/new-product">신제품 등록 →</a>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="omg-foot">' +
          '<span class="omg-foot-info" id="omg-foot-info">변경사항 없음</span>' +
          '<div class="omg-foot-actions">' +
            '<button type="button" class="btn btn-ghost omg-foot-reset" data-order-action="manage-cat-order-reset" id="omg-cat-reset-btn" hidden title="저장 전 카테고리 순서를 원래대로 되돌립니다">카테고리 순서 되돌리기</button>' +
            '<button type="button" class="btn btn-ghost" data-order-action="manage-close">닫기</button>' +
            '<button type="button" class="btn btn-primary" data-order-action="manage-save" id="omg-save-btn" disabled>변경사항 저장</button>' +
          '</div>' +
        '</div>' +
        '<div class="omg-confirm-layer" id="omg-confirm" hidden></div>';
    }

    function manageStorePillsHtml(p, change, action, isOnFn, stores) {
      return (stores || []).map(function (s) {
        var on = isOnFn(p, change, s.id);
        var label = storeLabel(s.id, stores);
        var title = label + (on ? ' 표시 중 (누르면 숨김)' : ' 숨김 (누르면 표시)');
        return '<button type="button" class="omg-store-pill' + (on ? ' is-on' : '') + '"' +
          ' data-order-action="' + action + '" data-pid="' + esc(p.id) + '" data-store="' + esc(s.id) + '"' +
          ' aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(title) + '">' + esc(label) + '</button>';
      }).join('');
    }

    /* 제품명 옆 은은한 약칭 배지 (orderName / productionName) */
    function abbrBadgesHtml(p) {
      var name = String((p && p.name) || '');
      var out = '';
      var o = String((p && p.orderName) || '').trim();
      var pr = String((p && p.productionName) || '').trim();
      if (o && o !== name) out += '<span class="omg-abbr" title="발주표 약칭">발주 ' + esc(o) + '</span>';
      if (pr && pr !== name) out += '<span class="omg-abbr" title="생산일지 약칭">생산 ' + esc(pr) + '</span>';
      return out;
    }

    function manageCategorySelectHtml(p, categories, selectedValue, attrs) {
      var current = effectiveCategory(p);
      var selected = selectedValue === undefined || selectedValue === null ? current : selectedValue;
      var opts = (categories || []).map(function (c) {
        return '<option value="' + esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('');
      return '<select class="omg-cat-select" ' + (attrs || '') + ' aria-label="카테고리 선택">' + opts + '</select>';
    }

    function manageNameEditHtml(p, change) {
      var nameVal = change && typeof change.name === 'string' ? change.name : String(p.name || '');
      var orderVal = change && typeof change.orderName === 'string' ? change.orderName : String(p.orderName || '');
      var prodVal = change && typeof change.productionName === 'string' ? change.productionName : String(p.productionName || '');
      return '<div class="omg-name-edit" data-name-edit="' + esc(p.id) + '">' +
        '<label class="omg-field"><span>고객 판매명</span>' +
          '<input type="text" class="omg-input" data-order-manage-field="name" data-pid="' + esc(p.id) + '" value="' + esc(nameVal) + '" placeholder="쇼카드 · 원라벨 · 메뉴판 표시"></label>' +
        '<label class="omg-field"><span>발주표 약칭</span>' +
          '<input type="text" class="omg-input" data-order-manage-field="orderName" data-pid="' + esc(p.id) + '" value="' + esc(orderVal) + '" placeholder="비우면 판매명 사용"></label>' +
        '<label class="omg-field"><span>생산일지 약칭</span>' +
          '<input type="text" class="omg-input" data-order-manage-field="productionName" data-pid="' + esc(p.id) + '" value="' + esc(prodVal) + '" placeholder="비우면 판매명 사용"></label>' +
        '<button type="button" class="btn btn-sm omg-name-done" data-order-action="manage-name-done" data-pid="' + esc(p.id) + '">완료</button>' +
      '</div>';
    }

    /* 이름·약칭 편집 중에는 목록을 다시 그리지 않고 해당 행 이름/배지와 푸터만 갱신 (포키스 유지) */
    function updateManageFooter() {
      if (!manageDialog) return;
      var m = state.manage;
      var cat = getCatalog();
      var info = manageCategoryOrderInfo(cat, m);
      var built = buildCatalogPatch(cat.raw, cat.products, m.changes, info);
      var footInfo = manageDialog.querySelector('#omg-foot-info');
      if (footInfo) footInfo.textContent = built.paths.length
        ? ('변경 ' + (built.count ? '제품 ' + built.count + '개 · ' : '') + '필드 ' + built.paths.length + '개')
        : '변경사항 없음';
      var saveBtn = manageDialog.querySelector('#omg-save-btn');
      if (saveBtn) {
        saveBtn.disabled = !built.paths.length || m.saving;
        saveBtn.textContent = m.saving ? '저장 중…' : ('변경사항 저장' + (built.count ? ' (' + built.count + ')' : ''));
      }
      var resetBtn = manageDialog.querySelector('#omg-cat-reset-btn');
      if (resetBtn) resetBtn.hidden = !categoryOrderChanged(m);
    }

    function refreshManageRowMeta(pid) {
      if (!manageDialog) return;
      var m = state.manage;
      var base = baseProductById(pid);
      var row = manageDialog.querySelector('.omg-row[data-mid="' + pid + '"]');
      if (!base || !row) { updateManageFooter(); return; }
      var applied = applyChange(base, m.changes[pid]);
      var changed = !!(m.changes[pid] && !isChangeNoop(base, m.changes[pid]));
      row.classList.toggle('is-changed', changed);
      var nameLine = row.querySelector('.omg-name-line');
      if (nameLine) nameLine.innerHTML = '<strong class="omg-name">' + esc(applied.name || applied.id) + '</strong>' + abbrBadgesHtml(applied);
      var metaEl = row.querySelector('.omg-meta');
      if (metaEl) metaEl.innerHTML = esc(effectiveCategory(applied)) + ' · ' + esc(applied.id) + (changed ? ' · <em class="omg-changed">변경됨</em>' : '');
      updateManageFooter();
    }

    function manageRowHtml(p, change, categories, stores, editing) {
      var base = baseProductById(p.id);
      var changed = !!(change && base && !isChangeNoop(base, change));
      var catName = effectiveCategory(p);
      var ids = [];
      var canMove = false;
      var canUp = false;
      var canDown = false;
      var sectionIds = (state.manage._sectionIds && state.manage._sectionIds[catName]) || [];
      var idx = sectionIds.indexOf(p.id);
      canMove = idx >= 0;
      canUp = idx > 0;
      canDown = idx >= 0 && idx < sectionIds.length - 1;
      var pills = manageStorePillsHtml(p, change, 'manage-store-toggle', isStoreVisibleFor, stores);
      var catSelect = manageCategorySelectHtml(p, categories, catName, 'data-order-cat data-pid="' + esc(p.id) + '"');
      return '<div class="omg-row' + (changed ? ' is-changed' : '') + '" data-mid="' + esc(p.id) + '">' +
        '<div class="omg-row-head">' +
          '<div class="omg-row-title">' +
            '<div class="omg-name-line"><strong class="omg-name">' + esc(p.name || p.id) + '</strong>' + abbrBadgesHtml(p) + '</div>' +
            '<span class="omg-meta">' + esc(catName) + ' · ' + esc(p.id) + (changed ? ' · <em class="omg-changed">변경됨</em>' : '') + '</span>' +
          '</div>' +
          '<div class="omg-move">' +
            '<button type="button" class="omg-icon-btn" data-order-action="manage-move" data-pid="' + esc(p.id) + '" data-dir="-1" aria-label="위로 이동"' + (canUp ? '' : ' disabled') + '>▲</button>' +
            '<button type="button" class="omg-icon-btn" data-order-action="manage-move" data-pid="' + esc(p.id) + '" data-dir="1" aria-label="아래로 이동"' + (canDown ? '' : ' disabled') + '>▼</button>' +
            '<button type="button" class="btn btn-sm omg-name-btn" data-order-action="manage-name-edit" data-pid="' + esc(p.id) + '" aria-expanded="' + (editing ? 'true' : 'false') + '">이름·약칭</button>' +
            '<button type="button" class="btn btn-sm btn-danger omg-remove" data-order-action="manage-remove" data-pid="' + esc(p.id) + '">발주표에서 빼기</button>' +
          '</div>' +
        '</div>' +
        '<div class="omg-row-controls">' +
          '<label class="omg-cat-field"><span>분류</span>' + catSelect + '</label>' +
        '</div>' +
        (editing ? manageNameEditHtml(p, change) : '') +
        '<div class="omg-store-pills" role="group" aria-label="지점별 표시">' + pills + '</div>' +
      '</div>';
    }

    function manageCategorySectionHtml(category, products, visibleIndex, visibleCount, m, categories, stores) {
      var collapsed = !!m.collapsed[category];
      var idx = visibleIndex;
      var rows = products.map(function (p) { return manageRowHtml(p, m.changes[p.id], categories, stores, !!m.editingNames[p.id]); }).join('');
      return '<details class="omg-cat-section" data-cat="' + esc(category) + '"' + (collapsed ? '' : ' open') + '>' +
        '<summary class="omg-cat-head">' +
          '<span class="omg-cat-title"><span class="omg-cat-caret" aria-hidden="true">▾</span>' +
            '<span class="omg-cat-name">' + esc(category) + '</span>' +
            '<span class="omg-cat-count">' + products.length + '품목</span></span>' +
          '<span class="omg-cat-actions">' +
            '<button type="button" class="omg-icon-btn" data-order-action="manage-cat-move" data-cat="' + esc(category) + '" data-dir="-1" aria-label="카테고리 위로 이동"' + (idx > 0 ? '' : ' disabled') + '>▲</button>' +
            '<button type="button" class="omg-icon-btn" data-order-action="manage-cat-move" data-cat="' + esc(category) + '" data-dir="1" aria-label="카테고리 아래로 이동"' + (idx >= 0 && idx < visibleCount - 1 ? '' : ' disabled') + '>▼</button>' +
          '</span>' +
        '</summary>' +
        '<div class="omg-cat-body">' + rows + '</div>' +
      '</details>';
    }

    /* ---------- 점포별로 보기 (신규) ---------- */

    /* 점포별로 보기 상단: 점포 선택 pill + 선택 점포 상태 요약 1줄 */
    function manageStorebarHtml(boardStores, activeStoreId, current, m, stores) {
      var pills = boardStores.map(function (s) {
        var on = s.id === activeStoreId;
        return '<button type="button" class="omg-store-pill' + (on ? ' is-on' : '') + '" data-order-action="manage-store-pick" data-store="' + esc(s.id) + '"' +
          ' aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(storeLabel(s.id, stores)) + '</button>';
      }).join('');
      var sum = storeVisibilitySummary(current, m.changes, activeStoreId);
      var sName = storeName(activeStoreId) || storeLabel(activeStoreId, stores);
      return '<div class="omg-store-pick" role="group" aria-label="점포 선택"' + (separate ? ' data-fixed="true"' : '') + '>' + pills + '</div>' +
        '<div class="omg-store-summary" id="omg-store-summary">' +
          '<strong>' + esc(sName) + '</strong>: 보임 ' + fmtInt(sum.visible) + '개 · 숨김 ' + fmtInt(sum.hidden) + '개' +
          (separate ? '<span class="omg-store-summary-note">둔곡 단독 모드에서는 둔곡점으로 고정됩니다.</span>' : '') +
        '</div>';
    }

    /* 점포별로 보기 품목 행: 딱 하나의 토글 스위치(보임/숨김) + 제품명(약칭 보조) + 분류 배지 */
    function manageStoreRowHtml(p, change, storeId, stores) {
      var base = baseProductById(p.id);
      var changed = !!(change && base && !isChangeNoop(base, change));
      var on = isStoreVisibleFor(p, change, storeId);
      var label = storeLabel(storeId, stores);
      return '<div class="omg-srow' + (on ? ' is-on' : ' is-off') + (changed ? ' is-changed' : '') + '" data-mid="' + esc(p.id) + '">' +
        '<button type="button" class="omg-switch' + (on ? ' is-on' : '') + '" role="switch" aria-checked="' + (on ? 'true' : 'false') + '"' +
          ' data-order-action="manage-store-toggle" data-pid="' + esc(p.id) + '" data-store="' + esc(storeId) + '"' +
          ' aria-label="' + esc((p.name || p.id) + ' ' + label + (on ? ' 보임 (누르면 숨김)' : ' 숨김 (누르면 보임)')) + '">' +
          '<span class="omg-switch-track" aria-hidden="true"><span class="omg-switch-knob"></span></span>' +
          '<span class="omg-switch-text">' + (on ? '보임' : '숨김') + '</span>' +
        '</button>' +
        '<span class="omg-srow-name"><strong class="omg-name">' + esc(p.name || p.id) + '</strong>' + abbrBadgesHtml(p) +
          (changed ? '<em class="omg-changed">변경됨</em>' : '') + '</span>' +
        '<span class="omg-cat-badge" title="분류">' + esc(effectiveCategory(p)) + '</span>' +
      '</div>';
    }

    /* 점포별로 보기 카테고리 접이식 섹션: 헤더 우측에 전체 보임 / 전체 숨김 일괄 토글 */
    function manageStoreSectionHtml(category, products, m, stores, storeId) {
      var collapsed = !!m.collapsed[category];
      var visibleInCat = 0;
      products.forEach(function (p) { if (isStoreVisibleFor(p, m.changes[p.id], storeId)) visibleInCat++; });
      var rows = products.map(function (p) { return manageStoreRowHtml(p, m.changes[p.id], storeId, stores); }).join('');
      return '<details class="omg-cat-section omg-store-section" data-cat="' + esc(category) + '"' + (collapsed ? '' : ' open') + '>' +
        '<summary class="omg-cat-head">' +
          '<span class="omg-cat-title"><span class="omg-cat-caret" aria-hidden="true">▾</span>' +
            '<span class="omg-cat-name">' + esc(category) + '</span>' +
            '<span class="omg-cat-count">' + products.length + '품목 · 보임 ' + visibleInCat + '</span></span>' +
          '<span class="omg-cat-actions">' +
            '<button type="button" class="omg-bulk-btn" data-order-action="manage-store-bulk" data-cat="' + esc(category) + '" data-store="' + esc(storeId) + '" data-visible="1">전체 보임</button>' +
            '<button type="button" class="omg-bulk-btn" data-order-action="manage-store-bulk" data-cat="' + esc(category) + '" data-store="' + esc(storeId) + '" data-visible="0">전체 숨김</button>' +
          '</span>' +
        '</summary>' +
        '<div class="omg-cat-body omg-store-body">' + rows + '</div>' +
      '</details>';
    }

    /* ---------- 한눈에 표 보기 (매트릭스, 신규) ---------- */

    function manageMatrixCellHtml(p, change, s, stores) {
      var on = isStoreVisibleFor(p, change, s.id);
      var label = storeLabel(s.id, stores);
      return '<td class="omg-mcell' + (on ? ' is-on' : '') + '">' +
        '<button type="button" class="omg-mcell-btn' + (on ? ' is-on' : '') + '" data-order-action="manage-matrix-toggle"' +
          ' data-pid="' + esc(p.id) + '" data-store="' + esc(s.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
          ' aria-label="' + esc((p.name || p.id) + ' ' + label + (on ? ' 보임 (누르면 숨김)' : ' 숨김 (누르면 보임)')) + '"' +
          ' title="' + esc(label + (on ? ' 보임' : ' 숨김')) + '">' + matrixCellSymbol(on) + '</button>' +
      '</td>';
    }

    function manageMatrixRowHtml(p, category, m, stores, boardStores, searching) {
      var base = baseProductById(p.id);
      var change = m.changes[p.id];
      var changed = !!(change && base && !isChangeNoop(base, change));
      var gripTitle = searching ? '검색 중에는 드래그로 순서를 바꿀 수 없습니다' : '왼쪽 손잡이(⋮⋮)를 끌어 같은 카테고리 안에서 순서 바꾸기';
      var nameTitle = searching ? '' : ' title="품목 셀을 끌어 같은 카테고리 안에서 순서 바꾸기" draggable="true"';
      return '<tr class="omg-mrow' + (changed ? ' is-changed' : '') + '" data-mid="' + esc(p.id) + '" data-mcat="' + esc(category) + '">' +
        '<th class="omg-mname-col" scope="row"><span class="omg-mname-in"' + nameTitle + '>' +
          '<span class="omg-grip' + (searching ? ' is-disabled' : '') + '" data-omg-grip="1" aria-hidden="true" title="' + esc(gripTitle) + '">' + MATRIX_GRIP_SVG + '</span>' +
          '<span class="omg-mname-text">' + esc(p.name || p.id) + '</span>' + abbrBadgesHtml(p) +
          (changed ? '<em class="omg-changed">변경됨</em>' : '') + '</span></th>' +
        boardStores.map(function (s) { return manageMatrixCellHtml(p, change, s, stores); }).join('') +
      '</tr>';
    }

    function manageMatrixHtml(groups, m, stores, boardStores) {
      var searching = matrixDragLocked(m.search);
      var colCount = boardStores.length + 1;
      var head = '<tr><th class="omg-mhead omg-mname-col" scope="col">품목</th>' +
        boardStores.map(function (s) {
          return '<th class="omg-mhead" scope="col" title="' + esc(s.name || storeLabel(s.id, stores)) + '">' + esc(storeLabel(s.id, stores)) + '</th>';
        }).join('') + '</tr>';
      var body = '';
      var catCount = groups.length;
      groups.forEach(function (g, gi) {
        var catName = g.category;
        /* 큰 카테고리 헤더: ⋮⋮ 드래그 손잡이 + ▲▼ 버튼 (검색 중에는 잠금, 첫 카테고리 ▲·마지막 ▼ disabled) */
        var catGripTitle = searching ? '검색 중에는 카테고리 순서를 바꿀 수 없습니다' : '손잡이(⋮⋮)를 끌어 큰 카테고리 순서 바꾸기';
        var upTitle = searching ? '검색 중에는 카테고리 순서를 바꿀 수 없습니다' : '카테고리 위로 이동';
        var downTitle = searching ? '검색 중에는 카테고리 순서를 바꿀 수 없습니다' : '카테고리 아래로 이동';
        body += '<tr class="omg-mcat-row" data-mcat="' + esc(catName) + '"><th colspan="' + colCount + '" scope="colgroup">' +
          '<span class="omg-mcat-in">' +
            '<span class="omg-grip omg-cat-grip' + (searching ? ' is-disabled' : '') + '" data-omg-cat-grip="1" aria-hidden="true" title="' + esc(catGripTitle) + '">' + MATRIX_GRIP_SVG + '</span>' +
            '<span class="omg-mcat-name">' + esc(catName) + '</span>' +
            '<span class="omg-mcat-count">' + g.products.length + '품목</span>' +
            '<span class="omg-cat-actions omg-mcat-actions">' +
              '<button type="button" class="omg-icon-btn omg-cat-move-btn" data-order-action="manage-cat-move" data-cat="' + esc(catName) + '" data-dir="-1" aria-label="' + esc(catName) + ' 카테고리 위로 이동" title="' + esc(upTitle) + '"' + (searching || gi === 0 ? ' disabled' : '') + '>▲</button>' +
              '<button type="button" class="omg-icon-btn omg-cat-move-btn" data-order-action="manage-cat-move" data-cat="' + esc(catName) + '" data-dir="1" aria-label="' + esc(catName) + ' 카테고리 아래로 이동" title="' + esc(downTitle) + '"' + (searching || gi >= catCount - 1 ? ' disabled' : '') + '>▼</button>' +
            '</span>' +
          '</span>' +
        '</th></tr>';
        g.products.forEach(function (p) {
          body += manageMatrixRowHtml(p, g.category, m, stores, boardStores, searching);
        });
      });
      return '<div class="omg-matrix-hint">' + MATRIX_HINT_BASE + '</div>' +
        (searching ? '<div class="omg-matrix-search-note" role="status">' + MATRIX_HINT_SEARCH + '</div>' : '') +
        '<div class="omg-matrix-scroll" data-omg-matrix-scroll>' +
          '<table class="omg-matrix' + (searching ? ' is-search-locked' : '') + '" data-omg-matrix>' +
            '<thead>' + head + '</thead>' +
            '<tbody>' + body + '</tbody>' +
          '</table>' +
        '</div>';
    }

    function manageAddRowHtml(p, change, categories, addCatChoice) {
      var base = baseProductById(p.id);
      var changed = !!(change && base && !isChangeNoop(base, change));
      var catName = effectiveCategory(p);
      var chosen = Object.prototype.hasOwnProperty.call(state.manage.addCatChoice, p.id) ? state.manage.addCatChoice[p.id] : '';
      var opts = '<option value=""' + (chosen === '' ? ' selected' : '') + '>분류 그대로 (' + esc(catName) + ')</option>' +
        (categories || []).map(function (c) {
          return '<option value="' + esc(c) + '"' + (chosen === c ? ' selected' : '') + '>' + esc(c) + '</option>';
        }).join('');
      return '<div class="omg-row omg-add-row' + (changed ? ' is-changed' : '') + '" data-mid="' + esc(p.id) + '">' +
        '<div class="omg-row-head">' +
          '<div class="omg-row-title">' +
            '<div class="omg-name-line"><strong class="omg-name">' + esc(p.name || p.id) + '</strong>' + abbrBadgesHtml(p) + '</div>' +
            '<span class="omg-meta">' + esc(catName) + ' · ' + esc(p.id) + (changed ? ' · <em class="omg-changed">선택됨</em>' : '') + '</span>' +
          '</div>' +
          '<div class="omg-add-ctrl">' +
            '<select class="omg-cat-select" data-order-add-cat data-pid="' + esc(p.id) + '" aria-label="추가할 카테고리 선택(선택)" title="카테고리 선택(옵션)">' + opts + '</select>' +
            '<button type="button" class="btn btn-sm btn-primary omg-add-btn" data-order-action="manage-add" data-pid="' + esc(p.id) + '">+ 발주표에 추가</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    function manageBaseOrder() {
      var cat = getCatalog();
      return effectiveCategoryOrder(cat.products, cat.categoryOrder || cat.orderCategories || []);
    }

    function manageDraftOrder() {
      return Array.isArray(state.manage.categoryOrder) ? state.manage.categoryOrder.slice() : manageBaseOrder();
    }

    function manageCategoryOrderInfo(cat, m) {
      return {
        baseEffective: effectiveCategoryOrder(cat.products, cat.categoryOrder || cat.orderCategories || []),
        next: Array.isArray(m.categoryOrder) ? m.categoryOrder.slice() : null
      };
    }

    /* 저장된 기본 순서와 다른(미저장) 카테고리 순서 초안이 있는지 */
    function categoryOrderChanged(m) {
      return !sameOrderedStrings(manageBaseOrder(), manageDraftOrder());
    }

    /* 카테고리 순서 초안을 기본 순서와 같아지면 null 로 되돌리고, 다르면 배열로 유지합니다. */
    function applyCategoryOrderDraft(nextList) {
      var m = state.manage;
      var list = normalizeCategoryOrderList(nextList);
      m.categoryOrder = sameOrderedStrings(manageBaseOrder(), list) ? null : list;
      return true;
    }

    function addManageCategory() {
      var m = state.manage;
      if (!m.open) return;
      var input = manageDialog && manageDialog.querySelector('[data-order-new-category]');
      var name = (input && typeof input.value === 'string' && input.value.trim()) ? input.value : m.newCategory;
      var res = addCategoryToOrder(manageDraftOrder(), name);
      if (!res.added) {
        if (res.reason === 'empty') util.toast('카테고리 이름을 입력해 주세요.', 'error');
        else util.toast('이미 있는 카테고리입니다.', 'error');
        return;
      }
      m.categoryOrder = res.list;
      m.newCategory = '';
      if (input) input.value = '';
      util.toast('카테고리 “' + String(name || '').trim() + '” 추가됨 (저장 버튼을 눌러 확정하세요)');
      renderManage();
    }

    function moveManageCategory(catName, dir) {
      var m = state.manage;
      if (!m.open || !catName) return;
      if (matrixDragLocked(m.search)) return;
      var cat = getCatalog();
      var draft = manageDraftOrder();
      var lists = buildManageLists(cat, separate, m.changes, draft);
      var visibleCats = (lists.groups || []).map(function (g) { return g.category; });
      var idx = visibleCats.indexOf(catName);
      var target = idx + (dir < 0 ? -1 : 1);
      if (idx < 0 || target < 0 || target >= visibleCats.length) return;
      var next = moveCategoryRelative(draft, catName, visibleCats[target], dir);
      if (!next) return;
      m.categoryOrder = sameOrderedStrings(manageBaseOrder(), next) ? null : next;
      renderManage();
    }

    /* 카테고리 헤더를 끌어 옮겼을 때: fromCat 을 targetCat 앞/뒤에 배치한 초안으로 갱신 */
    function moveManageCategoryByDrag(fromCat, targetCat, position) {
      var m = state.manage;
      if (!m.open || !fromCat || !targetCat) return false;
      if (!categoryDropAllowed(fromCat, targetCat, m.search)) return false;
      var next = computeCategoryMove(manageDraftOrder(), fromCat, targetCat, position);
      if (!next) return false;
      applyCategoryOrderDraft(next);
      return true;
    }

    /* 저장 전 카테고리 순서 초안을 원래 순서로 되돌립니다. */
    function resetManageCategoryOrder() {
      var m = state.manage;
      if (!m.open) return false;
      if (!Array.isArray(m.categoryOrder)) return false;
      m.categoryOrder = null;
      renderManage();
      util.toast('카테고리 순서를 원래대로 되돌렸습니다.');
      return true;
    }

    function addManageProduct(pid) {
      var m = state.manage;
      if (!m.open) return;
      var cat = getCatalog();
      var base = baseProductById(pid);
      if (!base) return;
      var chosen = m.addCatChoice[pid] || '';
      var preset = addPresetInfo(m.addPreset, cat.stores);
      var fields = buildBoardAddFields(base, chosen, cat.stores, preset.id);
      setManageChange(pid, fields);
      delete m.addCatChoice[pid];
      util.toast('“' + String(base.name || pid) + '” 추가됨 · ' + preset.summary + ' (저장 버튼을 눌러 확정하세요)');
      renderManage();
    }

    function renderManageConfirm() {
      var layer = manageDialog && manageDialog.querySelector('#omg-confirm');
      if (!layer) return;
      var m = state.manage;
      if (!m.confirm) {
        layer.hidden = true;
        layer.innerHTML = '';
        return;
      }
      var cat = getCatalog();
      var info = manageCategoryOrderInfo(cat, m);
      var summary = summarizeChanges(cat.products, m.changes, cat.stores, info);
      var built = buildCatalogPatch(cat.raw, cat.products, m.changes, info);
      var rows = summary.map(function (item) {
        return '<div class="omg-confirm-row"><strong>' + esc(item.name) + '</strong><span>' + esc(item.details.join(' · ')) + '</span></div>';
      }).join('');
      layer.hidden = false;
      layer.innerHTML =
        '<div class="omg-confirm-card" role="alertdialog" aria-modal="true" aria-label="변경사항 저장 확인">' +
          '<span class="eyebrow">SAVE CHANGES</span>' +
          '<h4>변경사항을 저장할까요?</h4>' +
          '<p class="omg-confirm-sub">변경 항목 ' + summary.length + '개 · 최소 patch 필드 ' + built.paths.length + '개만 저장됩니다.</p>' +
          '<div class="omg-confirm-list">' + rows + '</div>' +
          (m.error ? '<div class="banner banner-danger" role="alert"><span>' + esc(m.error) + '</span></div>' : '') +
          '<div class="omg-confirm-actions">' +
            '<button type="button" class="btn btn-ghost" data-order-action="manage-confirm-cancel"' + (m.saving ? ' disabled' : '') + '>취소</button>' +
            '<button type="button" class="btn btn-primary" data-order-action="manage-confirm-ok"' + (m.saving ? ' disabled' : '') + '>' + (m.saving ? '저장 중…' : '저장') + '</button>' +
          '</div>' +
        '</div>';
    }

    function renderManage() {
      if (!manageDialog || !state.manage.open) return;
      var m = state.manage;
      var cat = getCatalog();
      var draftOrder = manageDraftOrder();
      var lists = buildManageLists(cat, separate, m.changes, draftOrder);
      var current = lists.current;
      var categories = lists.categories || draftOrder;
      var stores = lists.stores.length ? lists.stores : (cfg.stores || []);

      var tabList = manageDialog.querySelector('#omg-tab-list');
      var tabAdd = manageDialog.querySelector('#omg-tab-add');
      var paneList = manageDialog.querySelector('[data-manage-pane="list"]');
      var paneAdd = manageDialog.querySelector('[data-manage-pane="add"]');
      if (tabList) { tabList.classList.toggle('is-active', m.tab === 'list'); tabList.setAttribute('aria-selected', m.tab === 'list' ? 'true' : 'false'); }
      if (tabAdd) { tabAdd.classList.toggle('is-active', m.tab === 'add'); tabAdd.setAttribute('aria-selected', m.tab === 'add' ? 'true' : 'false'); }
      if (paneList) paneList.hidden = m.tab !== 'list';
      if (paneAdd) paneAdd.hidden = m.tab !== 'add';

      var countEl = manageDialog.querySelector('#omg-tab-count');
      if (countEl) countEl.textContent = String(current.length);

      /* 보기 모드 segmented control (점포별로 보기 · 한눈에 표 보기 · 제품별 편집) */
      if (MANAGE_VIEW_MODES.indexOf(m.viewMode) < 0) m.viewMode = resolveManageViewMode('', isNarrowViewport());
      MANAGE_VIEW_MODES.forEach(function (vm) {
        var vb = manageDialog.querySelector('#omg-view-' + vm);
        if (!vb) return;
        vb.classList.toggle('is-active', m.viewMode === vm);
        vb.setAttribute('aria-selected', m.viewMode === vm ? 'true' : 'false');
      });
      var catAddEl = manageDialog.querySelector('[data-manage-cat-add]');
      if (catAddEl) catAddEl.hidden = m.viewMode !== 'cards';

      /* 이동 버튼 계산용: 필터 전 전체 카테고리별 제품 id 목록 */
      m._sectionIds = {};
      (lists.groups || []).forEach(function (g) {
        m._sectionIds[g.category] = g.products.map(function (p) { return p.id; });
      });
      var visibleCats = (lists.groups || []).map(function (g) { return g.category; });

      var q = String(m.search || '').trim().toLowerCase();
      var filtered = current.filter(function (p) {
        if (!q) return true;
        return String(p.name || '').toLowerCase().indexOf(q) >= 0 ||
          String(p.orderName || '').toLowerCase().indexOf(q) >= 0 ||
          String(p.productionName || '').toLowerCase().indexOf(q) >= 0 ||
          effectiveCategory(p).toLowerCase().indexOf(q) >= 0;
      });
      var filteredGroups = groupProductsByCategory(filtered, draftOrder);
      /* 카테고리 일괄 토글(전체 보임/숨김)은 카탈로그 원본 제품을 기준으로 초안을 계산하므로 원본 목록도 기억합니다. */
      m._baseGroups = filteredGroups.map(function (g) {
        return {
          category: g.category,
          products: g.products.map(function (p) { return baseProductById(p.id) || p; })
        };
      });

      var boardStores = manageBoardStores();
      var activeStoreId = manageActiveStoreId(boardStores, m);
      m.storeView = activeStoreId;

      var storebar = manageDialog.querySelector('#omg-storebar');
      if (storebar) {
        if (m.viewMode === 'store') {
          storebar.hidden = false;
          storebar.innerHTML = manageStorebarHtml(boardStores, activeStoreId, current, m, stores);
        } else {
          storebar.hidden = true;
          storebar.innerHTML = '';
        }
      }

      var emptyMsg = current.length
        ? '검색 결과가 없습니다. 검색어를 지워보세요.'
        : '발주표에 표시된 품목이 없습니다. [제품 추가]에서 추가할 수 있습니다.';
      var listHost = manageDialog.querySelector('#omg-list');
      if (listHost) {
        /* 토글 후 다시 그릴 때 목록 스크롤과 표 가로 스크롤 위치를 유지 */
        var prevScrollTop = listHost.scrollTop || 0;
        var prevMs = listHost.querySelector ? listHost.querySelector('[data-omg-matrix-scroll]') : null;
        var prevMatrixScroll = prevMs ? (prevMs.scrollLeft || 0) : 0;
        if (!filteredGroups.length) {
          listHost.innerHTML = '<div class="empty">' + emptyMsg + '</div>';
        } else if (m.viewMode === 'store') {
          listHost.innerHTML = filteredGroups.map(function (g) {
            return manageStoreSectionHtml(g.category, g.products, m, stores, activeStoreId);
          }).join('');
        } else if (m.viewMode === 'matrix') {
          listHost.innerHTML = manageMatrixHtml(filteredGroups, m, stores, boardStores);
        } else {
          listHost.innerHTML = filteredGroups.map(function (g) {
            return manageCategorySectionHtml(g.category, g.products, visibleCats.indexOf(g.category), visibleCats.length, m, categories, stores);
          }).join('');
        }
        listHost.scrollTop = prevScrollTop;
        var newMs = listHost.querySelector ? listHost.querySelector('[data-omg-matrix-scroll]') : null;
        if (newMs && prevMatrixScroll) newMs.scrollLeft = prevMatrixScroll;
      }

      var addHost = manageDialog.querySelector('#omg-add-list');
      if (addHost) {
        var aq = String(m.addSearch || '').trim().toLowerCase();
        var addable = lists.addable.filter(function (p) {
          if (!aq) return true;
          return String(p.name || '').toLowerCase().indexOf(aq) >= 0 ||
            String(p.orderName || '').toLowerCase().indexOf(aq) >= 0 ||
            String(p.productionName || '').toLowerCase().indexOf(aq) >= 0 ||
            effectiveCategory(p).toLowerCase().indexOf(aq) >= 0;
        });
        var LIMIT = 60;
        var shown = addable.slice(0, LIMIT);
        addHost.innerHTML = shown.length
          ? shown.map(function (p) { return manageAddRowHtml(p, m.changes[p.id], categories, m.addCatChoice); }).join('') +
            (addable.length > LIMIT ? '<div class="omg-more">전체 ' + addable.length + '개 중 ' + LIMIT + '개 표시 — 검색어를 입력해 더 좁혀 보세요.</div>' : '')
          : '<div class="empty">' + (aq ? '검색 결과가 없습니다.' : '추가할 수 있는 제품이 없습니다.') + '</div>';
      }

      var info = manageCategoryOrderInfo(cat, m);
      var built = buildCatalogPatch(cat.raw, cat.products, m.changes, info);
      var footInfo = manageDialog.querySelector('#omg-foot-info');
      if (footInfo) footInfo.textContent = built.paths.length
        ? ('변경 ' + (built.count ? '제품 ' + built.count + '개 · ' : '') + '필드 ' + built.paths.length + '개')
        : '변경사항 없음';

      /* 제품 추가 탭: 기본 발주 지점 프리셋 pill 상태와 적용 지점 안내 */
      var presetBtns = manageDialog.querySelectorAll ? manageDialog.querySelectorAll('[data-order-action="manage-add-preset"]') : [];
      for (var pi = 0; pi < presetBtns.length; pi++) {
        var pb = presetBtns[pi];
        var pbOn = (pb.getAttribute('data-preset') || 'all') === m.addPreset;
        pb.classList.toggle('is-on', pbOn);
        pb.setAttribute('aria-pressed', pbOn ? 'true' : 'false');
      }
      var presetHint = manageDialog.querySelector('#omg-preset-hint');
      if (presetHint) presetHint.textContent = addPresetInfo(m.addPreset, stores).summary;
      var saveBtn = manageDialog.querySelector('#omg-save-btn');
      if (saveBtn) {
        saveBtn.disabled = !built.paths.length || m.saving;
        saveBtn.textContent = m.saving ? '저장 중…' : ('변경사항 저장' + (built.count ? ' (' + built.count + ')' : ''));
      }
      var resetBtn = manageDialog.querySelector('#omg-cat-reset-btn');
      if (resetBtn) resetBtn.hidden = !categoryOrderChanged(m);
      renderManageConfirm();
    }

    function openManage() {
      if (!canManageCatalog(auth.getAccount())) {
        util.toast('품목 관리는 관리자만 사용할 수 있습니다.', 'error');
        return;
      }
      state.manage.open = true;
      state.manage.tab = 'list';
      state.manage.search = '';
      state.manage.category = '';
      state.manage.addSearch = '';
      state.manage.changes = {};
      state.manage.confirm = false;
      state.manage.saving = false;
      state.manage.error = '';
      state.manage.categoryOrder = null;
      state.manage.newCategory = '';
      state.manage.editingNames = {};
      state.manage.addCatChoice = {};
      state.manage.collapsed = {};
      state.manage.viewMode = resolveManageViewMode(readManageViewMode(), isNarrowViewport());
      state.manage.storeView = separate ? 'dungok' : (state.manage.storeView || 'dunsan');
      state.manage.addPreset = 'all';
      renderManageShell();
      renderManage();
      if (manageDialog) {
        if (typeof manageDialog.showModal === 'function') { if (!manageDialog.open) manageDialog.showModal(); }
        else manageDialog.setAttribute('open', '');
      }
    }

    function closeManage() {
      if (state.manage.saving) return;
      matrixResetDrag();
      state.manage.open = false;
      state.manage.confirm = false;
      if (manageDialog && manageDialog.open && typeof manageDialog.close === 'function') manageDialog.close();
      else if (manageDialog) manageDialog.removeAttribute('open');
    }

    function handleManageCancel(e) {
      if (!state.manage.open) return;
      e.preventDefault();
      if (state.manage.saving) return;
      if (state.manage.confirm) { state.manage.confirm = false; renderManageConfirm(); return; }
      closeManage();
    }

    function doManageSave() {
      var m = state.manage;
      if (m.saving) return;
      if (!canManageCatalog(auth.getAccount())) {
        util.toast('품목 관리는 관리자만 저장할 수 있습니다.', 'error');
        m.confirm = false;
        m.changes = {};
        renderManageConfirm();
        closeManage();
        return;
      }
      var cat = getCatalog();
      var built = buildCatalogPatch(cat.raw, cat.products, m.changes, manageCategoryOrderInfo(cat, m));
      if (!built.paths.length) {
        m.confirm = false;
        renderManageConfirm();
        return;
      }
      var snapshotChanges = Object.assign({}, m.changes);
      var snapshotOrder = Array.isArray(m.categoryOrder) ? m.categoryOrder.slice() : null;
      m.saving = true;
      m.error = '';
      renderManage();
      store.update(CATALOG_PATH, built.patch).then(function () {
        if (state.destroyed) return;
        m.saving = false;
        m.confirm = false;
        m.changes = {};
        m.categoryOrder = null;
        /* 저장한 카테고리 순서를 이 기기의 오프라인 fallback 에도 보관 */
        if (snapshotOrder) writeLocalCategoryOrder(snapshotOrder);
        var latest = getCatalog();
        state.catalog = {
          raw: latest.raw,
          stores: latest.stores,
          products: latest.products.map(function (p) { return applyChange(p, snapshotChanges[p.id]); }),
          orderCategories: latest.orderCategories,
          categoryOrder: snapshotOrder || latest.categoryOrder
        };
        state.manage.open = false;
        if (manageDialog && manageDialog.open && typeof manageDialog.close === 'function') manageDialog.close();
        util.toast('품목 설정을 저장했습니다.');
        renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        m.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다.';
        m.error = '저장하지 못했습니다. ' + msg;
        renderManage();
      });
    }

    function moveManageProduct(pid, dir) {
      var cat = getCatalog();
      var lists = buildManageLists(cat, separate, state.manage.changes);
      var current = lists.current;
      var target = null;
      for (var i = 0; i < current.length; i++) if (current[i].id === pid) { target = current[i]; break; }
      if (!target) return;
      var catName = String(target.category || '미분류');
      var ids = current.filter(function (p) { return String(p.category || '미분류') === catName; }).map(function (p) { return p.id; });
      var ranks = reorderCategoryRanks(ids, ids.indexOf(pid), dir);
      if (!ranks) return;
      var modeKey = separate ? 'dungok' : 'regular';
      Object.keys(ranks).forEach(function (id) {
        var fields = { orderRanks: {} };
        fields.orderRanks[modeKey] = ranks[id];
        setManageChange(id, fields);
      });
    }

    function renderAll() {
      if (state.destroyed) return;
      renderHeadAction();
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

      if (!state.store) {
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
      }

      renderHeadAction();
      renderActionBar();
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
      if (manageDialog && e.target === manageDialog) {
        if (state.manage.confirm) { state.manage.confirm = false; renderManageConfirm(); }
        else closeManage();
        return;
      }
      var btn = e.target.closest ? e.target.closest('[data-order-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-order-action');
      if (action === 'preview') { openProductDialog(btn.getAttribute('data-pid')); return; }
      if (action === 'close-preview') { closeProductDialog(); return; }
      if (action === 'open-manage') { openManage(); return; }
      if (action === 'manage-close') { closeManage(); return; }
      if (action === 'manage-tab') { state.manage.tab = btn.getAttribute('data-tab') === 'add' ? 'add' : 'list'; state.manage.confirm = false; state.manage.error = ''; renderManage(); return; }
      if (action === 'manage-view-mode') {
        var vm = btn.getAttribute('data-view');
        if (vm === 'store' || vm === 'matrix' || vm === 'cards') {
          state.manage.viewMode = vm;
          writeManageViewMode(vm);
          renderManage();
        }
        return;
      }
      if (action === 'manage-store-pick') {
        var spStore = btn.getAttribute('data-store') || '';
        if (spStore && state.manage.storeView !== spStore) {
          state.manage.storeView = spStore;
          renderManage();
        }
        return;
      }
      if (action === 'manage-store-bulk') {
        e.preventDefault();
        var sbCat = btn.getAttribute('data-cat') || '';
        var sbStore = btn.getAttribute('data-store') || state.manage.storeView;
        var sbVisible = btn.getAttribute('data-visible') === '1';
        var baseGroups = state.manage._baseGroups || [];
        var baseGroup = null;
        for (var bgi = 0; bgi < baseGroups.length; bgi++) {
          if (baseGroups[bgi].category === sbCat) { baseGroup = baseGroups[bgi]; break; }
        }
        if (!baseGroup || !sbStore) return;
        var bulkRes = bulkStoreVisibilityChanges(baseGroup.products, state.manage.changes, sbStore, sbVisible);
        state.manage.changes = bulkRes.changes;
        if (bulkRes.touched) {
          util.toast(sbCat + ' · ' + storeLabel(sbStore, getCatalog().stores) + (sbVisible ? ' 전체 보임' : ' 전체 숨김') + ' (' + bulkRes.touched + '개 변경)');
        }
        renderManage();
        return;
      }
      if (action === 'manage-matrix-toggle') {
        var mxPid = btn.getAttribute('data-pid');
        var mxStore = btn.getAttribute('data-store');
        var mxBase = baseProductById(mxPid);
        if (!mxBase || !mxStore) return;
        var mxFields = toggleStoreVisibility(mxBase, state.manage.changes[mxPid], mxStore);
        setManageChange(mxPid, mxFields);
        renderManage();
        return;
      }
      if (action === 'manage-add-preset') {
        var prPreset = btn.getAttribute('data-preset') || 'all';
        if (prPreset !== 'all' && prPreset !== 'noDungok' && prPreset !== 'dungok') prPreset = 'all';
        state.manage.addPreset = prPreset;
        renderManage();
        return;
      }
      if (action === 'manage-category') { state.manage.category = btn.getAttribute('data-category') || ''; renderManage(); return; }
      if (action === 'manage-cat-move') {
        e.preventDefault();
        moveManageCategory(btn.getAttribute('data-cat') || '', Number(btn.getAttribute('data-dir')) < 0 ? -1 : 1);
        return;
      }
      if (action === 'manage-cat-order-reset') {
        e.preventDefault();
        resetManageCategoryOrder();
        return;
      }
      if (action === 'manage-add-category') { addManageCategory(); return; }
      if (action === 'manage-name-edit') {
        var nePid = btn.getAttribute('data-pid');
        if (!nePid) return;
        if (state.manage.editingNames[nePid]) delete state.manage.editingNames[nePid];
        else state.manage.editingNames[nePid] = true;
        renderManage();
        if (state.manage.editingNames[nePid]) {
          var focusInput = manageDialog && manageDialog.querySelector('[data-name-edit="' + nePid + '"] input[data-order-manage-field="name"]');
          if (focusInput) setTimeout(function () { try { focusInput.focus(); } catch (err) { /* ignore */ } }, 20);
        }
        return;
      }
      if (action === 'manage-name-done') {
        var ndPid = btn.getAttribute('data-pid');
        if (ndPid) delete state.manage.editingNames[ndPid];
        renderManage();
        return;
      }
      if (action === 'manage-store-toggle') {
        var mtPid = btn.getAttribute('data-pid');
        var mtBase = baseProductById(mtPid);
        if (!mtBase) return;
        var mtFields = toggleStoreVisibility(mtBase, state.manage.changes[mtPid], btn.getAttribute('data-store'));
        setManageChange(mtPid, mtFields);
        renderManage();
        return;
      }
      if (action === 'manage-add-store') {
        var asPid = btn.getAttribute('data-pid');
        var asBase = baseProductById(asPid);
        if (!asBase) return;
        var asFields = toggleStoreSelection(asBase, state.manage.changes[asPid], btn.getAttribute('data-store'));
        setManageChange(asPid, asFields);
        renderManage();
        return;
      }
      if (action === 'manage-remove') {
        setManageChange(btn.getAttribute('data-pid'), { orderListed: false });
        renderManage();
        return;
      }
      if (action === 'manage-add') {
        addManageProduct(btn.getAttribute('data-pid'));
        return;
      }
      if (action === 'manage-move') {
        moveManageProduct(btn.getAttribute('data-pid'), Number(btn.getAttribute('data-dir')) < 0 ? -1 : 1);
        renderManage();
        return;
      }
      if (action === 'manage-save') {
        if (!canManageCatalog(auth.getAccount())) { util.toast('품목 관리는 관리자만 저장할 수 있습니다.', 'error'); return; }
        var saveCat = getCatalog();
        var chk = buildCatalogPatch(saveCat.raw, saveCat.products, state.manage.changes, manageCategoryOrderInfo(saveCat, state.manage));
        if (!chk.paths.length) return;
        state.manage.confirm = true;
        state.manage.error = '';
        renderManageConfirm();
        return;
      }
      if (action === 'manage-confirm-cancel') { if (!state.manage.saving) { state.manage.confirm = false; state.manage.error = ''; renderManageConfirm(); } return; }
      if (action === 'manage-confirm-ok') { doManageSave(); return; }
      if (action === 'toggle-cat') {
        var tcName = btn.getAttribute('data-cat') || '';
        if (!tcName) return;
        var tcWasCollapsed = btn.getAttribute('aria-expanded') === 'false';
        if (tcWasCollapsed) state.collapsedCats.delete(tcName);
        else state.collapsedCats.add(tcName);
        applyCategoryCollapseDom([tcName], !tcWasCollapsed);
        return;
      }
      if (action === 'toggle-all-cats') {
        var taCats = renderedCategoryNames();
        if (!taCats.length) return;
        var taCollapse = !domAllCategoriesCollapsed();
        taCats.forEach(function (c) {
          if (taCollapse) state.collapsedCats.add(c);
          else state.collapsedCats.delete(c);
        });
        applyCategoryCollapseDom(taCats, taCollapse);
        return;
      }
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
      } else if (t.matches('[data-order-manage-search]')) {
        var kind = t.getAttribute('data-order-manage-search');
        if (!state.manage.open) return;
        if (kind === 'add') state.manage.addSearch = t.value;
        else state.manage.search = t.value;
        renderManage();
      } else if (t.matches('[data-order-manage-field]')) {
        if (!state.manage.open) return;
        var mfPid = t.getAttribute('data-pid');
        var mfField = t.getAttribute('data-order-manage-field');
        if (!mfPid || !mfField) return;
        var mfFields = {};
        mfFields[mfField] = t.value;
        setManageChange(mfPid, mfFields);
      } else if (t.matches('[data-order-new-category]')) {
        state.manage.newCategory = t.value;
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (t && t.matches && t.matches('[data-order-date]')) {
        changeDate(t.value);
        return;
      }
      if (!state.manage.open) return;
      if (t && t.matches && t.matches('[data-order-manage-field]')) {
        var cfPid = t.getAttribute('data-pid');
        var cfField = t.getAttribute('data-order-manage-field');
        if (cfPid && cfField) {
          var cfFields = {};
          cfFields[cfField] = t.value;
          setManageChange(cfPid, cfFields);
          refreshManageRowMeta(cfPid);
        }
      } else if (t && t.matches && t.matches('[data-order-cat]')) {
        var csPid = t.getAttribute('data-pid');
        if (csPid && t.value) {
          setManageChange(csPid, { category: t.value });
          renderManage();
        }
      } else if (t && t.matches && t.matches('[data-order-add-cat]')) {
        var acPid = t.getAttribute('data-pid');
        if (acPid) state.manage.addCatChoice[acPid] = t.value || '';
      }
    }

    function handleKeydown(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-order-new-category]') && e.key === 'Enter') {
        e.preventDefault();
        addManageCategory();
        return;
      }
      if (t.matches('[data-order-manage-field]') && e.key === 'Enter') {
        e.preventDefault();
        try { t.blur(); } catch (err) { /* ignore */ }
        return;
      }
      if (t.matches('[data-order-manage-field]') && e.key === 'Escape') {
        e.preventDefault();
        try { t.blur(); } catch (err) { /* ignore */ }
        return;
      }
      if (!t.matches('[data-order-input]')) return;
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var inputs = tableHost.querySelectorAll('input[data-order-input]');
      for (var i = 0; i < inputs.length; i++) {
        if (inputs[i] === t) {
          /* 접힌 카테고리의 숨김 입력은 건너뜁니다. */
          var next = null;
          for (var j = i + 1; j < inputs.length; j++) {
            var nextTr = inputs[j].closest ? inputs[j].closest('tr') : null;
            if (!nextTr || !nextTr.hidden) { next = inputs[j]; break; }
          }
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

    /* 접이식 카테고리 섹션(<details>)의 펼침/접힘 상태를 다시 그려도 유지 */
    function handleManageToggle(e) {
      var d = e.target;
      if (!d || !d.matches || !d.matches('details.omg-cat-section')) return;
      var catName = d.getAttribute('data-cat');
      if (catName) state.manage.collapsed[catName] = !d.open;
    }

    /* ---------------- 한눈에 표 보기: 드래그 앤 드롭 순서 변경 ----------------
     * · PC 마우스: HTML5 Drag & Drop (dragstart / dragover / drop / dragend)
     * · 모바일·터치: Pointer Events (pointerdown / pointermove / pointerup / pointercancel)
     * · 드래그는 품목 셀의 왼쪽 손잡이(⋮⋮)에서만 시작하므로 점포 셀 ✓/– 클릭 토글과 충돌하지 않습니다.
     * · 같은 카테고리 안에서만 드롭 허용 · 검색어 입력 중에는 잠금.
     * · 큰 카테고리 헤더의 손잡이(⋮⋮)를 끌면 카테고리 그룹 블록 전체가 끌려 카테고리 순서가 바뀝니다
     *   (categoryOrder 초안 · 같은 표의 ▲▼ 버튼과 동일한 흐름).
     * · 저장은 기존 [변경사항 저장] 흐름(orderRanks.{regular|dungok} · categoryOrder 최소 multi-path patch)을 그대로 사용합니다.
     */

    var matrixDnd = {
      mode: '',        /* 'html5' | 'pointer' */
      pid: '',
      cat: '',
      targetPid: '',
      targetPos: '',
      pointerId: null,
      grabEl: null,
      ghost: null,
      startX: 0,
      startY: 0,
      active: false
    };

    /* 큰 카테고리 헤더 드래그 상태 (품목 행 드래그(matrixDnd)와 독립) */
    var catDnd = {
      mode: '',        /* 'html5' | 'pointer' */
      cat: '',
      targetCat: '',
      targetPos: '',
      pointerId: null,
      grabEl: null,
      ghost: null,
      startX: 0,
      startY: 0,
      active: false
    };

    function matrixSearchLocked() {
      return matrixDragLocked(state.manage.search);
    }

    function matrixDialogRow(el) {
      if (!el || !el.closest || !manageDialog) return null;
      var row = el.closest('tr.omg-mrow');
      if (!row || (manageDialog.contains && !manageDialog.contains(row))) return null;
      return row;
    }

    function matrixDragRow(pid) {
      if (!manageDialog || !pid || !manageDialog.querySelectorAll) return null;
      var rows = manageDialog.querySelectorAll('tr.omg-mrow');
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute('data-mid') === pid) return rows[i];
      }
      return null;
    }

    function matrixClearDropMarks() {
      if (manageDialog && manageDialog.querySelectorAll) {
        var marked = manageDialog.querySelectorAll('tr.omg-mrow.drop-before, tr.omg-mrow.drop-after');
        for (var i = 0; i < marked.length; i++) marked[i].classList.remove('drop-before', 'drop-after');
      }
      matrixDnd.targetPid = '';
      matrixDnd.targetPos = '';
    }

    function matrixSetDragActive(on) {
      var table = (manageDialog && manageDialog.querySelector) ? manageDialog.querySelector('table.omg-matrix') : null;
      if (table && table.classList) table.classList.toggle('is-drag-active', !!on);
      try {
        if (document && document.documentElement && document.documentElement.classList) {
          document.documentElement.classList.toggle('omg-drag-lock', !!on);
        }
      } catch (e) { /* ignore */ }
    }

    /* ---- 큰 카테고리 헤더 드래그 도우미 ---- */

    function catDialogRow(el) {
      if (!el || !el.closest || !manageDialog) return null;
      var row = el.closest('tr.omg-mcat-row');
      if (!row || (manageDialog.contains && !manageDialog.contains(row))) return null;
      return row;
    }

    function catDragRow(catName) {
      if (!manageDialog || !catName || !manageDialog.querySelectorAll) return null;
      var rows = manageDialog.querySelectorAll('tr.omg-mcat-row');
      for (var i = 0; i < rows.length; i++) {
        if ((rows[i].getAttribute('data-mcat') || '') === catName) return rows[i];
      }
      return null;
    }

    /* 포인터/드래그 대상이 카테고리 헤더가 아니고 그 카테고리 품목 행이면 해당 카테고리 헤더 행을 대상으로 간주 */
    function catTargetRowFrom(el) {
      var row = catDialogRow(el);
      if (row) return row;
      if (el && el.closest) {
        var pr = el.closest('tr.omg-mrow');
        if (pr) {
          var pc = pr.getAttribute('data-mcat') || '';
          if (pc) return catDragRow(pc);
        }
      }
      return null;
    }

    function catClearDropMarks() {
      if (manageDialog && manageDialog.querySelectorAll) {
        var marked = manageDialog.querySelectorAll('tr.omg-mcat-row.cat-drop-before, tr.omg-mcat-row.cat-drop-after');
        for (var i = 0; i < marked.length; i++) marked[i].classList.remove('cat-drop-before', 'cat-drop-after');
      }
      catDnd.targetCat = '';
      catDnd.targetPos = '';
    }

    /* 드래그 중인 카테고리 헤더 + 그 카테고리의 품목 행 전체를 끌어 옮기는 블록으로 표시 */
    function catSetDragging(catName, on) {
      if (!catName || !manageDialog || !manageDialog.querySelectorAll) return;
      var head = catDragRow(catName);
      if (head && head.classList) head.classList.toggle('is-cat-dragging', !!on);
      var rows = manageDialog.querySelectorAll('tr.omg-mrow');
      for (var i = 0; i < rows.length; i++) {
        if ((rows[i].getAttribute('data-mcat') || '') === catName) {
          if (rows[i].classList) rows[i].classList.toggle('is-cat-dragging', !!on);
        }
      }
    }

    function catSetDragActive(on) {
      var table = (manageDialog && manageDialog.querySelector) ? manageDialog.querySelector('table.omg-matrix') : null;
      if (table && table.classList) table.classList.toggle('is-cat-drag-active', !!on);
      try {
        if (document && document.documentElement && document.documentElement.classList) {
          document.documentElement.classList.toggle('omg-drag-lock', !!on);
        }
      } catch (e) { /* ignore */ }
    }

    function catResetDrag() {
      if (catDnd.ghost && catDnd.ghost.parentNode) catDnd.ghost.parentNode.removeChild(catDnd.ghost);
      catDnd.ghost = null;
      if (catDnd.cat) catSetDragging(catDnd.cat, false);
      catClearDropMarks();
      catSetDragActive(false);
      try {
        if (catDnd.grabEl && catDnd.grabEl.releasePointerCapture && catDnd.pointerId !== null) {
          catDnd.grabEl.releasePointerCapture(catDnd.pointerId);
        }
      } catch (e) { /* ignore */ }
      catDnd.mode = '';
      catDnd.cat = '';
      catDnd.pointerId = null;
      catDnd.grabEl = null;
      catDnd.startX = 0;
      catDnd.startY = 0;
      catDnd.active = false;
    }

    /* 드롭 대상 카테고리 헤더 행 위에서 위/아래 어느 쪽인지 판정해 액센트 라인(.cat-drop-before/.cat-drop-after) 표시 */
    function catMarkTarget(row, clientY) {
      if (!row || !catDnd.cat) return false;
      var targetCat = row.getAttribute('data-mcat') || '';
      if (!categoryDropAllowed(catDnd.cat, targetCat, state.manage.search)) {
        catClearDropMarks();
        return false;
      }
      var rect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
      var pos = (rect && typeof clientY === 'number' && clientY > rect.top + rect.height / 2) ? 'after' : 'before';
      if (!computeCategoryMove(manageDraftOrder(), catDnd.cat, targetCat, pos)) {
        catClearDropMarks();
        return false;
      }
      if (catDnd.targetCat === targetCat && catDnd.targetPos === pos) return true;
      catClearDropMarks();
      if (row.classList) row.classList.add(pos === 'after' ? 'cat-drop-after' : 'cat-drop-before');
      catDnd.targetCat = targetCat;
      catDnd.targetPos = pos;
      return true;
    }

    function catCommitDrop() {
      if (!catDnd.cat || !catDnd.targetCat) return false;
      var fromCat = catDnd.cat;
      var targetCat = catDnd.targetCat;
      var pos = catDnd.targetPos;
      var moved = moveManageCategoryByDrag(fromCat, targetCat, pos);
      if (!moved) return false;
      util.toast('‘' + fromCat + '’ 카테고리를 ‘' + targetCat + '’ ' + (pos === 'after' ? '아래' : '위') + '로 옮겼습니다. [변경사항 저장]을 눌러 반영하세요.');
      return true;
    }

    /* 드롭 대상 행이 같은 카테고리인지 확인하고, 위/아래 어느 쪽인지 판정해 액센트 라인(.drop-before/.drop-after)을 표시 */
    function matrixMarkTarget(row, clientY) {
      if (!row || !matrixDnd.cat) return false;
      var cat = row.getAttribute('data-mcat') || '';
      var pid = row.getAttribute('data-mid') || '';
      if (!matrixDropAllowed(matrixDnd.cat, cat, matrixSearchLocked(), matrixDnd.pid, pid)) {
        matrixClearDropMarks();
        return false;
      }
      var rect = row.getBoundingClientRect ? row.getBoundingClientRect() : null;
      var pos = (rect && typeof clientY === 'number' && clientY > rect.top + rect.height / 2) ? 'after' : 'before';
      var ids = (state.manage._sectionIds && state.manage._sectionIds[matrixDnd.cat]) || [];
      if (!computeMatrixMove(ids, matrixDnd.pid, pid, pos)) {
        matrixClearDropMarks();
        return false;
      }
      if (matrixDnd.targetPid === pid && matrixDnd.targetPos === pos) return true;
      matrixClearDropMarks();
      if (row.classList) row.classList.add(pos === 'after' ? 'drop-after' : 'drop-before');
      matrixDnd.targetPid = pid;
      matrixDnd.targetPos = pos;
      return true;
    }

    /* 같은 카테고리 안에서 fromId 를 targetId 앞/뒤로 옮겨 orderRanks(현재 모드) 초안을 갱신 */
    function applyMatrixMove(orderedIds, fromId, targetId, position) {
      var res = computeMatrixMove(orderedIds, fromId, targetId, position);
      if (!res) return false;
      var modeKey = separate ? 'dungok' : 'regular';
      Object.keys(res.ranks).forEach(function (id) {
        var fields = { orderRanks: {} };
        fields.orderRanks[modeKey] = res.ranks[id];
        setManageChange(id, fields);
      });
      return true;
    }

    function matrixCommitDrop() {
      if (!matrixDnd.pid || !matrixDnd.targetPid) return false;
      var ids = (state.manage._sectionIds && state.manage._sectionIds[matrixDnd.cat]) || [];
      var fromId = matrixDnd.pid;
      var targetId = matrixDnd.targetPid;
      var pos = matrixDnd.targetPos;
      var fromRow = matrixDragRow(fromId);
      var targetRow = matrixDragRow(targetId);
      var fromEl = fromRow && fromRow.querySelector ? fromRow.querySelector('.omg-mname-text') : null;
      var targetEl = targetRow && targetRow.querySelector ? targetRow.querySelector('.omg-mname-text') : null;
      var moved = applyMatrixMove(ids, fromId, targetId, pos);
      if (!moved) return false;
      var fromName = fromEl && fromEl.textContent ? fromEl.textContent : fromId;
      var targetName = targetEl && targetEl.textContent ? targetEl.textContent : targetId;
      util.toast('‘' + fromName + '’ 순서를 ‘' + targetName + '’ ' + (pos === 'after' ? '아래' : '위') + '로 옮겼습니다. [변경사항 저장]을 눌러 반영하세요.');
      return true;
    }

    function matrixResetDrag() {
      catResetDrag();
      if (matrixDnd.ghost && matrixDnd.ghost.parentNode) matrixDnd.ghost.parentNode.removeChild(matrixDnd.ghost);
      matrixDnd.ghost = null;
      if (manageDialog && manageDialog.querySelectorAll) {
        var dragging = manageDialog.querySelectorAll('tr.omg-mrow.is-dragging');
        for (var i = 0; i < dragging.length; i++) dragging[i].classList.remove('is-dragging');
      }
      matrixClearDropMarks();
      matrixSetDragActive(false);
      try {
        if (matrixDnd.grabEl && matrixDnd.grabEl.releasePointerCapture && matrixDnd.pointerId !== null) {
          matrixDnd.grabEl.releasePointerCapture(matrixDnd.pointerId);
        }
      } catch (e) { /* ignore */ }
      matrixDnd.mode = '';
      matrixDnd.pid = '';
      matrixDnd.cat = '';
      matrixDnd.pointerId = null;
      matrixDnd.grabEl = null;
      matrixDnd.startX = 0;
      matrixDnd.startY = 0;
      matrixDnd.active = false;
    }

    /* ---- PC 마우스: HTML5 Drag & Drop ---- */

    function handleMatrixDragStart(e) {
      if (!state.manage.open || state.manage.viewMode !== 'matrix') return;
      var t = e.target;
      /* 큰 카테고리 헤더의 손잡이(⋮⋮): 카테고리 그룹 통째로 끌어 옮기기 */
      var catGrip = (t && t.closest) ? t.closest('.omg-cat-grip') : null;
      if (catGrip) {
        var catRow = catDialogRow(catGrip);
        if (!catRow || matrixSearchLocked()) {
          if (e.preventDefault) e.preventDefault();
          return;
        }
        matrixResetDrag();
        catDnd.mode = 'html5';
        catDnd.cat = catRow.getAttribute('data-mcat') || '';
        if (!catDnd.cat) { catResetDrag(); return; }
        catDnd.active = true;
        if (e.dataTransfer) {
          try { e.dataTransfer.effectAllowed = 'move'; } catch (err) { /* ignore */ }
          try { e.dataTransfer.setData('text/plain', 'category:' + catDnd.cat); } catch (err) { /* ignore */ }
          try {
            if (e.dataTransfer.setDragImage && catRow.getBoundingClientRect) {
              var ch = catRow.getBoundingClientRect().height || 32;
              e.dataTransfer.setDragImage(catRow, 18, Math.round(ch / 2));
            }
          } catch (err) { /* ignore */ }
        }
        var dragCat = catDnd.cat;
        setTimeout(function () {
          if (catDnd.mode === 'html5' && catDnd.cat === dragCat) {
            catSetDragging(dragCat, true);
            catSetDragActive(true);
          }
        }, 0);
        return;
      }
      var zone = (t && t.closest) ? (t.closest('.omg-grip') || t.closest('.omg-mname-in')) : null;
      var row = zone ? matrixDialogRow(zone) : null;
      if (!row || matrixSearchLocked()) {
        if (e.preventDefault) e.preventDefault();
        return;
      }
      matrixResetDrag();
      matrixDnd.mode = 'html5';
      matrixDnd.pid = row.getAttribute('data-mid') || '';
      matrixDnd.cat = row.getAttribute('data-mcat') || '';
      if (!matrixDnd.pid || !matrixDnd.cat) { matrixResetDrag(); return; }
      matrixDnd.active = true;
      if (e.dataTransfer) {
        try { e.dataTransfer.effectAllowed = 'move'; } catch (err) { /* ignore */ }
        try { e.dataTransfer.setData('text/plain', matrixDnd.pid); } catch (err) { /* ignore */ }
        try {
          if (e.dataTransfer.setDragImage && row.getBoundingClientRect) {
            var h = row.getBoundingClientRect().height || 44;
            e.dataTransfer.setDragImage(row, 24, Math.round(h / 2));
          }
        } catch (err) { /* ignore */ }
      }
      var dragRow = row;
      var dragPid = matrixDnd.pid;
      setTimeout(function () {
        if (matrixDnd.mode === 'html5' && matrixDnd.pid === dragPid) {
          if (dragRow.classList) dragRow.classList.add('is-dragging');
          matrixSetDragActive(true);
        }
      }, 0);
    }

    function handleMatrixDragOver(e) {
      if (catDnd.mode === 'html5' && catDnd.active) {
        var cRow = catTargetRowFrom(e.target);
        if (!cRow) { catClearDropMarks(); return; }
        if (!catMarkTarget(cRow, e.clientY)) return;
        if (e.preventDefault) e.preventDefault();
        if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ } }
        return;
      }
      if (matrixDnd.mode !== 'html5' || !matrixDnd.active) return;
      var row = matrixDialogRow(e.target);
      if (!row) { matrixClearDropMarks(); return; }
      if (!matrixMarkTarget(row, e.clientY)) return;
      if (e.preventDefault) e.preventDefault();
      if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ } }
    }

    function handleMatrixDrop(e) {
      if (catDnd.mode === 'html5' && catDnd.active) {
        var cRow = catTargetRowFrom(e.target);
        if (!cRow || !catMarkTarget(cRow, e.clientY)) { matrixResetDrag(); return; }
        if (e.preventDefault) e.preventDefault();
        var catMoved = catCommitDrop();
        matrixResetDrag();
        if (catMoved) renderManage();
        return;
      }
      if (matrixDnd.mode !== 'html5' || !matrixDnd.active) return;
      var row = matrixDialogRow(e.target);
      if (!row || !matrixMarkTarget(row, e.clientY)) { matrixResetDrag(); return; }
      if (e.preventDefault) e.preventDefault();
      var moved = matrixCommitDrop();
      matrixResetDrag();
      if (moved) renderManage();
    }

    function handleMatrixDragEnd() {
      if (catDnd.mode === 'html5') { matrixResetDrag(); return; }
      if (matrixDnd.mode !== 'html5') return;
      matrixResetDrag();
    }

    /* ---- 모바일·터치: Pointer Events ---- */

    function handleMatrixPointerDown(e) {
      if (!state.manage.open || state.manage.viewMode !== 'matrix') return;
      if (e.pointerType === 'mouse') return; /* 마우스는 HTML5 Drag & Drop 이 담당 */
      if (typeof e.button === 'number' && e.button !== 0) return;
      var t = e.target;
      /* 큰 카테고리 헤더 손잡이 터치 드래그 */
      var catGrip = (t && t.closest) ? t.closest('.omg-cat-grip') : null;
      if (catGrip) {
        if (matrixSearchLocked()) return;
        var catRow = catDialogRow(catGrip);
        if (!catRow) return;
        matrixResetDrag();
        catDnd.mode = 'pointer';
        catDnd.cat = catRow.getAttribute('data-mcat') || '';
        if (!catDnd.cat) { catResetDrag(); return; }
        catDnd.pointerId = e.pointerId;
        catDnd.grabEl = catGrip;
        catDnd.startX = e.clientX || 0;
        catDnd.startY = e.clientY || 0;
        catDnd.active = false;
        try { if (catGrip.setPointerCapture) catGrip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        if (e.preventDefault) e.preventDefault();
        return;
      }
      var grip = (t && t.closest) ? t.closest('.omg-grip') : null;
      if (!grip || matrixSearchLocked()) return;
      var row = matrixDialogRow(grip);
      if (!row) return;
      matrixResetDrag();
      matrixDnd.mode = 'pointer';
      matrixDnd.pid = row.getAttribute('data-mid') || '';
      matrixDnd.cat = row.getAttribute('data-mcat') || '';
      matrixDnd.pointerId = e.pointerId;
      matrixDnd.grabEl = grip;
      matrixDnd.startX = e.clientX || 0;
      matrixDnd.startY = e.clientY || 0;
      matrixDnd.active = false;
      try { if (grip.setPointerCapture) grip.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (e.preventDefault) e.preventDefault();
    }

    function handleMatrixPointerMove(e) {
      /* 큰 카테고리 헤더 터치 드래그 이동 */
      if (catDnd.mode === 'pointer' && e.pointerId === catDnd.pointerId) {
        var cx = e.clientX || 0;
        var cy = e.clientY || 0;
        if (!catDnd.active) {
          var cdx = cx - catDnd.startX;
          var cdy = cy - catDnd.startY;
          if (cdx * cdx + cdy * cdy < 36) return; /* 6px 임계값 */
          catDnd.active = true;
          catSetDragging(catDnd.cat, true);
          var cGhost = document.createElement('div');
          cGhost.className = 'omg-drag-ghost omg-cat-ghost';
          cGhost.textContent = catDnd.cat;
          document.body.appendChild(cGhost);
          catDnd.ghost = cGhost;
          catSetDragActive(true);
        }
        if (e.preventDefault) e.preventDefault();
        if (catDnd.ghost) {
          catDnd.ghost.style.left = Math.round(cx + 14) + 'px';
          catDnd.ghost.style.top = Math.round(cy - 30) + 'px';
        }
        if (manageDialog && manageDialog.querySelector) {
          var cListEl = manageDialog.querySelector('#omg-list');
          if (cListEl && cListEl.getBoundingClientRect) {
            var clr = cListEl.getBoundingClientRect();
            if (cy < clr.top + 36) cListEl.scrollTop -= 12;
            else if (cy > clr.bottom - 36) cListEl.scrollTop += 12;
          }
        }
        var cUnder = document.elementFromPoint ? document.elementFromPoint(cx, cy) : null;
        var cTargetRow = catTargetRowFrom(cUnder);
        if (cTargetRow) catMarkTarget(cTargetRow, cy);
        else catClearDropMarks();
        return;
      }
      if (matrixDnd.mode !== 'pointer' || e.pointerId !== matrixDnd.pointerId) return;
      var x = e.clientX || 0;
      var y = e.clientY || 0;
      if (!matrixDnd.active) {
        var dx = x - matrixDnd.startX;
        var dy = y - matrixDnd.startY;
        if (dx * dx + dy * dy < 36) return; /* 6px 임계값: 살짝 흔들린 탭은 드래그가 아님 */
        matrixDnd.active = true;
        var startRow = matrixDragRow(matrixDnd.pid);
        if (startRow) {
          if (startRow.classList) startRow.classList.add('is-dragging');
          var nm = startRow.querySelector ? startRow.querySelector('.omg-mname-text') : null;
          var ghost = document.createElement('div');
          ghost.className = 'omg-drag-ghost';
          ghost.textContent = (nm && nm.textContent) ? nm.textContent : matrixDnd.pid;
          document.body.appendChild(ghost);
          matrixDnd.ghost = ghost;
        }
        matrixSetDragActive(true);
      }
      if (e.preventDefault) e.preventDefault();
      if (matrixDnd.ghost) {
        matrixDnd.ghost.style.left = Math.round(x + 14) + 'px';
        matrixDnd.ghost.style.top = Math.round(y - 30) + 'px';
      }
      /* 표 가장자리에 가까우면 가로/세로 자동 스크롤 */
      if (manageDialog && manageDialog.querySelector) {
        var scrollEl = manageDialog.querySelector('[data-omg-matrix-scroll]');
        if (scrollEl && scrollEl.getBoundingClientRect) {
          var sr = scrollEl.getBoundingClientRect();
          if (x < sr.left + 32) scrollEl.scrollLeft -= 14;
          else if (x > sr.right - 32) scrollEl.scrollLeft += 14;
        }
        var listEl = manageDialog.querySelector('#omg-list');
        if (listEl && listEl.getBoundingClientRect) {
          var lr = listEl.getBoundingClientRect();
          if (y < lr.top + 36) listEl.scrollTop -= 12;
          else if (y > lr.bottom - 36) listEl.scrollTop += 12;
        }
      }
      var under = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
      var targetRow = matrixDialogRow(under);
      if (targetRow) matrixMarkTarget(targetRow, y);
      else matrixClearDropMarks();
    }

    function handleMatrixPointerUp(e) {
      if (catDnd.mode === 'pointer' && e.pointerId === catDnd.pointerId) {
        var cWasActive = catDnd.active;
        if (cWasActive && e.cancelable && e.preventDefault) e.preventDefault();
        var cMoved = cWasActive ? catCommitDrop() : false;
        matrixResetDrag();
        if (cMoved) renderManage();
        return;
      }
      if (matrixDnd.mode !== 'pointer' || e.pointerId !== matrixDnd.pointerId) return;
      var wasActive = matrixDnd.active;
      if (wasActive && e.cancelable && e.preventDefault) e.preventDefault();
      var moved = wasActive ? matrixCommitDrop() : false;
      matrixResetDrag();
      if (moved) renderManage();
    }

    function handleMatrixPointerCancel(e) {
      if (catDnd.mode === 'pointer') {
        if (!e || e.pointerId === undefined || e.pointerId === catDnd.pointerId) { matrixResetDrag(); return; }
      }
      if (matrixDnd.mode !== 'pointer') return;
      if (e && e.pointerId !== undefined && e.pointerId !== matrixDnd.pointerId) return;
      matrixResetDrag();
    }

    /* ---------------- 시작 ---------------- */

    renderAll();

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    window.addEventListener('beforeunload', handleBeforeUnload);
    if (manageDialog) manageDialog.addEventListener('cancel', handleManageCancel);
    if (manageDialog) manageDialog.addEventListener('toggle', handleManageToggle, true);
    if (manageDialog) {
      manageDialog.addEventListener('dragstart', handleMatrixDragStart);
      manageDialog.addEventListener('dragover', handleMatrixDragOver);
      manageDialog.addEventListener('drop', handleMatrixDrop);
      manageDialog.addEventListener('dragend', handleMatrixDragEnd);
      manageDialog.addEventListener('pointerdown', handleMatrixPointerDown);
      manageDialog.addEventListener('pointermove', handleMatrixPointerMove);
      manageDialog.addEventListener('pointerup', handleMatrixPointerUp);
      manageDialog.addEventListener('pointercancel', handleMatrixPointerCancel);
    }

    /* 로그인/권한 변경 시 [품목 관리] 버튼 노출과 열린 모달을 즉시 반영 */
    var authUnsub = null;
    function handleAuthChange() {
      if (state.destroyed) return;
      if (!canManageCatalog(auth.getAccount()) && state.manage.open) {
        state.manage.saving = false;
        state.manage.open = false;
        state.manage.confirm = false;
        state.manage.changes = {};
        if (manageDialog && manageDialog.open && typeof manageDialog.close === 'function') manageDialog.close();
      }
      renderHeadAction();
    }
    if (auth && typeof auth.subscribe === 'function') authUnsub = auth.subscribe(handleAuthChange);

    catalogUnsub = store.onValue(CATALOG_PATH, function (raw) {
      if (state.destroyed) return;
      state.catalog = normalizeCatalog(raw);
      /* 서버에 저장된 카테고리 순서를 이 기기의 오프라인 fallback 에도 보관 (자동 write 는 없음) */
      if (raw && typeof raw === 'object' &&
        ((raw.categoryOrder !== undefined && raw.categoryOrder !== null) ||
          (raw.orderCategories !== undefined && raw.orderCategories !== null))) {
        writeLocalCategoryOrder(state.catalog.categoryOrder);
      }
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
      state.manage.open = false;
      if (container && container.classList) container.classList.remove('order-page');
      if (contentEl && contentEl.classList) contentEl.classList.remove('order-bleed');
      if (manageDialog) {
        try { matrixResetDrag(); } catch (e) { /* ignore */ }
        if (manageDialog.open && typeof manageDialog.close === 'function') { try { manageDialog.close(); } catch (e) { /* ignore */ } }
        manageDialog.removeEventListener('cancel', handleManageCancel);
        manageDialog.removeEventListener('toggle', handleManageToggle, true);
        manageDialog.removeEventListener('dragstart', handleMatrixDragStart);
        manageDialog.removeEventListener('dragover', handleMatrixDragOver);
        manageDialog.removeEventListener('drop', handleMatrixDrop);
        manageDialog.removeEventListener('dragend', handleMatrixDragEnd);
        manageDialog.removeEventListener('pointerdown', handleMatrixPointerDown);
        manageDialog.removeEventListener('pointermove', handleMatrixPointerMove);
        manageDialog.removeEventListener('pointerup', handleMatrixPointerUp);
        manageDialog.removeEventListener('pointercancel', handleMatrixPointerCancel);
      }
      if (authUnsub) { try { authUnsub(); } catch (e) { /* ignore */ } }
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
      isEditableFor: isEditableFor,
      filterProducts: filterProducts,
      getEditableProducts: getEditableProducts,
      makeEditableDraft: makeEditableDraft,
      countDirty: countDirty,
      buildOrderRows: buildOrderRows,
      makeAuthor: makeAuthor,
      buildOrderRecord: buildOrderRecord,
      computeBoardTotals: computeBoardTotals,
      shortStoreName: shortStoreName,
      mobileStoreName: mobileStoreName,
      /* 품목 관리 */
      canManageCatalog: canManageCatalog,
      boardStoresFrom: boardStoresFrom,
      isBoardProduct: isBoardProduct,
      applyChange: applyChange,
      isStoreVisibleFor: isStoreVisibleFor,
      setStoreVisibility: setStoreVisibility,
      toggleStoreVisibility: toggleStoreVisibility,
      storeVisibilitySummary: storeVisibilitySummary,
      bulkStoreVisibilityChanges: bulkStoreVisibilityChanges,
      matrixCellSymbol: matrixCellSymbol,
      resolveManageViewMode: resolveManageViewMode,
      toggleStoreSelection: toggleStoreSelection,
      isChangeNoop: isChangeNoop,
      mergeChange: mergeChange,
      reorderCategoryRanks: reorderCategoryRanks,
      matrixDragLocked: matrixDragLocked,
      matrixDropAllowed: matrixDropAllowed,
      computeMatrixMove: computeMatrixMove,
      buildManageLists: buildManageLists,
      productKeyMap: productKeyMap,
      buildCatalogPatch: buildCatalogPatch,
      summarizeChanges: summarizeChanges,
      storeLabel: storeLabel,
      ADD_STORE_PRESETS: ADD_STORE_PRESETS,
      addPresetStoreIds: addPresetStoreIds,
      addPresetInfo: addPresetInfo,
      MANAGE_VIEW_MODES: MANAGE_VIEW_MODES,
      /* 카테고리 · 약칭 */
      normalizeCategoryOrderList: normalizeCategoryOrderList,
      storedCategoryOrder: storedCategoryOrder,
      effectiveCategoryOrder: effectiveCategoryOrder,
      categoryOrderMap: categoryOrderMap,
      sameOrderedStrings: sameOrderedStrings,
      moveCategoryInOrder: moveCategoryInOrder,
      moveCategoryRelative: moveCategoryRelative,
      addCategoryToOrder: addCategoryToOrder,
      categoryDropAllowed: categoryDropAllowed,
      computeCategoryMove: computeCategoryMove,
      readLocalCategoryOrder: readLocalCategoryOrder,
      writeLocalCategoryOrder: writeLocalCategoryOrder,
      CATEGORY_ORDER_STORAGE_KEY: CATEGORY_ORDER_STORAGE_KEY,
      effectiveCategory: effectiveCategory,
      groupProductsByCategory: groupProductsByCategory,
      buildBoardAddFields: buildBoardAddFields,
      orderNameParts: orderNameParts,
      SHORT_STORE: SHORT_STORE,
      MOBILE_SHORT_STORE: MOBILE_SHORT_STORE,
      MANAGE_STORE_LABELS: MANAGE_STORE_LABELS
    }
  };
})();
