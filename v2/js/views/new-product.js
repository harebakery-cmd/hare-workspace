/*
 * 신제품 등록 — 운영 포털 신제품 등록 · 승인 · 제품 마스터 연결 (v2)
 * ------------------------------------------------------------
 * main 브랜치의 legacy-master.js(신제품 등록/확인 대기/최근 신제품 3일/제품 수정 이력)와
 * index.html 내장 view-newprod 규칙을 v2 단일 제품 마스터(shared/catalog)에 맞게 계승합니다.
 *
 *  - 공개 요청: 누구나 작성 → hareharePortal/shared/productSubmissions 에 push+set
 *      { name, price, originRanks[5], allergens, storeIds, category, submittedAt, (orderName, productionName) }
 *  - 확인·확정: 최고관리자(hare01)만 → 카탈로그 transaction 으로 products[]에 추가
 *      id 'p-' + 요청키, origins=originRanks 1~3순위, originRanks 5순위, isNew:true,
 *      active:true, orderListed:true, registeredAt/confirmedAt, confirmedBy:'hare01',
 *      sourceSubmissionId, changeHistory[] (최대 50건) → 확인 요청은 productSubmissions/{sid} 제거
 *  - 등록된 신제품: 확정 후 72시간(recentNew) 표시, 관리자 완료(boardDone) 시 N 배지/카운트 제외
 *  - 제품 목록: 활성 제품 검색 · 분류/지점 필터 · 최고관리자 수정(3칸 약칭 name/orderName/productionName 포함)
 *  - 권한: 제출은 공개(기존과 동일), 승인·반려·제품 수정·완료 처리는 최고관리자만.
 *    shared/catalog 규칙은 .write:true 이므로 서버 규칙 자체에는 관리자 제한이 없습니다.
 *    (FIREBASE-IDENTITY-RULES.md 참고 · 이번 작업에서 규칙/운영 DB 는 변경하지 않음)
 *  - 이미지: 외부 이미지 저장소 설정이 v2 에 없으므로 선택 파일을 브라우저에서 최대 1200px JPEG 로
 *    리사이즈해 미리보기만 합니다. 저장(payload)에는 이미지 데이터를 넣지 않습니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var cfg = WS.config;
  var auth = WS.auth;
  var productsLayer = WS.products;
  var esc = util.esc;

  var CATALOG_PATH = (cfg && cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog';
  var SUBMISSIONS_PATH = (cfg && cfg.paths && cfg.paths.productSubmissions) || 'hareharePortal/shared/productSubmissions';
  var DRAFT_STORAGE_KEY = 'hare-ws-product-draft';
  var state = null; /* mount() 가 설정하는 현재 화면 상태 (HTML 조각 헬퍼에서 참조) */

  var PORTAL_ALLERGENS = ['계란', '우유', '메밀', '땅콩', '대두', '밀', '고등어', '게', '새우', '돼지고기', '복숭아', '토마토', '아황산류', '호두', '닭고기', '쇠고기', '오징어', '조개류', '잣', '꿀', '한천', '아몬드'];
  var NEW_WINDOW_MS = 72 * 60 * 60 * 1000;
  var MAX_PRICE = 100000000;
  var MAX_NAME = 120;
  var MAX_ORIGIN = 160;
  var MAX_ALLERGENS = 500;
  var MAX_NOTE = 500;
  var MAX_ABBR = 80;
  var MAX_IMAGES = 3;
  var MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;
  var IMAGE_MAX_EDGE = 1200;
  var IMAGE_QUALITY_STEPS = [0.82, 0.65, 0.5, 0.35];
  var IMAGE_TARGET_CHARS = 420000;
  var BOARD_PAGE_SIZE = 60;
  var SUBMISSION_ID_RE = /^-[-_a-zA-Z0-9]{19}$/;

  /* ---------- 1) 순수 규칙 · 검증 · 저장 payload ---------- */

  function toText(value) {
    return String(value === null || value === undefined ? '' : value).trim();
  }

  function normalizeName(value) {
    var s = toText(value);
    try { if (s.normalize) s = s.normalize('NFKC'); } catch (e) { /* ignore */ }
    return s.replace(/\s+/g, ' ').trim();
  }

  function orderCompare(a, b) {
    try { return String(a || '').localeCompare(String(b || ''), 'ko', { numeric: true, sensitivity: 'base' }); }
    catch (e) { return String(a || '').localeCompare(String(b || '')); }
  }

  function uniqueStrings(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (v) {
      var s = toText(v);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  function normalizeOrigins(input) {
    var raw = Array.isArray(input) ? input : [];
    var out = [];
    for (var i = 0; i < 5; i++) out.push(toText(raw[i]));
    return out;
  }

  function originsOf(product) {
    var p = product || {};
    if (Array.isArray(p.originRanks) && p.originRanks.length) return normalizeOrigins(p.originRanks);
    return normalizeOrigins(Array.isArray(p.origins) ? p.origins : []);
  }

  function validStoreIds() {
    return (cfg.stores || []).map(function (s) { return s.id; });
  }

  function storeListFrom(catalog) {
    var labels = (catalog && catalog.storeLabels && typeof catalog.storeLabels === 'object') ? catalog.storeLabels : {};
    return (cfg.stores || []).map(function (s) {
      var custom = labels[s.id] && labels[s.id].name ? toText(labels[s.id].name).slice(0, 30) : '';
      return { id: s.id, name: custom || s.name };
    });
  }

  function storeNameOf(id, catalog) {
    var list = storeListFrom(catalog);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return String(id || '');
  }

  function categoriesFrom(catalog) {
    var out = [];
    var p = catalog && catalog.products;
    var list = Array.isArray(p) ? p : (p && typeof p === 'object' ? Object.keys(p).map(function (k) { return p[k]; }) : []);
    var raw = [];
    if (catalog && Array.isArray(catalog.categories)) raw = raw.concat(catalog.categories);
    list.forEach(function (x) { if (x && typeof x === 'object') raw.push(x.category); });
    raw.forEach(function (v) {
      var s = toText(v);
      if (s && s !== '미분류' && out.indexOf(s) < 0) out.push(s);
    });
    out.sort(orderCompare);
    return out;
  }

  function rawProductList(rawCatalog) {
    var raw = rawCatalog && rawCatalog.products;
    if (Array.isArray(raw)) return raw.filter(function (p) { return p && typeof p === 'object'; });
    if (raw && typeof raw === 'object') {
      return Object.keys(raw).map(function (k) { return raw[k]; }).filter(function (p) { return p && typeof p === 'object'; });
    }
    return [];
  }

  function findProductInList(products, id) {
    if (!id) return null;
    var list = Array.isArray(products) ? products : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  function productKeyMap(rawCatalog) {
    var map = {};
    var raw = rawCatalog && rawCatalog.products;
    if (Array.isArray(raw)) {
      raw.forEach(function (p, i) { if (p && typeof p === 'object' && typeof p.id === 'string') map[p.id] = String(i); });
    } else if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach(function (k) {
        var p = raw[k];
        if (p && typeof p === 'object' && typeof p.id === 'string') map[p.id] = k;
      });
    }
    return map;
  }

  function isValidSubmissionId(sid) {
    return SUBMISSION_ID_RE.test(String(sid || ''));
  }

  function recentNew(product, nowMs) {
    var p = product || {};
    if (p.isNew !== true || p.active === false) return false;
    var stamp = p.confirmedAt || p.registeredAt;
    if (!stamp) return false;
    var t = Date.parse(stamp);
    if (!isFinite(t)) return false;
    var now = (typeof nowMs === 'number' && isFinite(nowMs)) ? nowMs : Date.now();
    return now >= t && (now - t) < NEW_WINDOW_MS;
  }

  function newCount(products, nowMs) {
    var count = 0;
    (Array.isArray(products) ? products : []).forEach(function (p) {
      if (recentNew(p, nowMs) && p.boardDone !== true) count += 1;
    });
    return count;
  }

  function statusOf(product, nowMs) {
    if (recentNew(product, nowMs)) {
      return product && product.boardDone === true
        ? { key: 'done', label: '완료' }
        : { key: 'new', label: 'NEW' };
    }
    return { key: 'regular', label: '' };
  }

  function canManageProducts(account) {
    if (!account || account.active !== true) return false;
    return account.isRoot === true;
  }

  function allergenParts(text) {
    var selected = [];
    var extra = [];
    var raw = toText(text).split(/[,，、;|]+/);
    raw.forEach(function (part) {
      var s = toText(part);
      if (!s) return;
      if (PORTAL_ALLERGENS.indexOf(s) >= 0) {
        if (selected.indexOf(s) < 0) selected.push(s);
      } else if (extra.indexOf(s) < 0) extra.push(s);
    });
    return { selected: selected, extra: extra.join(', ') };
  }

  function joinAllergens(selected, extra) {
    var out = [];
    (Array.isArray(selected) ? selected : []).forEach(function (a) {
      var s = toText(a);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    var extraList = toText(extra).split(/[,，、;|]+/);
    extraList.forEach(function (a) {
      var s = toText(a);
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out.join(', ');
  }

  function emptyForm() {
    return {
      id: '',
      name: '',
      price: '',
      orderName: '',
      productionName: '',
      originRanks: ['', '', '', '', ''],
      allergens: '',
      category: '미분류',
      storeIds: [],
      note: '',
      changeNote: ''
    };
  }

  function cloneForm(form) {
    var f = form || emptyForm();
    return {
      id: toText(f.id),
      name: toText(f.name),
      price: f.price === undefined || f.price === null ? '' : String(f.price),
      orderName: toText(f.orderName),
      productionName: toText(f.productionName),
      originRanks: normalizeOrigins(f.originRanks),
      allergens: toText(f.allergens),
      category: toText(f.category) || '미분류',
      storeIds: uniqueStrings(f.storeIds),
      note: toText(f.note),
      changeNote: toText(f.changeNote)
    };
  }

  function formFromProduct(product) {
    var p = product || {};
    var origins = originsOf(p);
    return {
      id: p.id || '',
      name: toText(p.name),
      price: p.price === undefined || p.price === null ? '' : String(p.price),
      orderName: toText(p.orderName),
      productionName: toText(p.productionName),
      originRanks: origins,
      allergens: Array.isArray(p.allergens) ? p.allergens.join(', ') : toText(p.allergens),
      category: toText(p.category) || '미분류',
      storeIds: Array.isArray(p.storeIds) ? p.storeIds.slice() : [],
      note: toText(p.note),
      changeNote: ''
    };
  }

  function formFromSubmission(submission) {
    var r = submission || {};
    var origins = originsOf(r);
    return {
      id: '',
      name: toText(r.name),
      price: r.price === undefined || r.price === null ? '' : String(r.price),
      orderName: toText(r.orderName),
      productionName: toText(r.productionName),
      originRanks: origins,
      allergens: toText(r.allergens),
      category: toText(r.category) || '미분류',
      storeIds: Array.isArray(r.storeIds) ? r.storeIds.slice() : [],
      note: '',
      changeNote: ''
    };
  }

  function validateInput(input, opts) {
    var o = opts || {};
    var src = input || {};
    var name = toText(src.name);
    if (!name) return '제품명을 입력해주세요.';
    if (name.length > MAX_NAME) return '제품명은 120자 이내로 입력해주세요.';
    var priceText = toText(src.price);
    if (priceText === '') return '금액을 입력해주세요.';
    var price = Number(priceText);
    if (!isFinite(price) || Math.floor(price) !== price || price < 0 || price > MAX_PRICE) {
      return '금액은 0~100,000,000원 사이의 정수로 입력해주세요.';
    }
    var stores = uniqueStrings(src.storeIds);
    if (!stores.length) return '판매 지점을 한 곳 이상 선택해주세요.';
    var allowed = o.storeIds || validStoreIds();
    for (var i = 0; i < stores.length; i++) {
      if (allowed.indexOf(stores[i]) < 0) return '판매 지점을 확인해주세요.';
    }
    var ranks = normalizeOrigins(src.originRanks || src.origins);
    for (var j = 0; j < ranks.length; j++) {
      if (ranks[j].length > MAX_ORIGIN) return '원산지 각 순위는 160자 이내로 입력해주세요.';
    }
    if (toText(src.allergens).length > MAX_ALLERGENS) return '알레르기 유발물질은 500자 이내로 입력해주세요.';
    if (toText(src.orderName).length > MAX_ABBR) return '발주표 약칭은 80자 이내로 입력해주세요.';
    if (toText(src.productionName).length > MAX_ABBR) return '생산일지 약칭은 80자 이내로 입력해주세요.';
    var category = toText(src.category) || '미분류';
    if (category.length > 80) return '분류는 80자 이내로 입력해주세요.';
    if (o.checkCategory && category !== '미분류') {
      var cats = Array.isArray(o.categories) ? o.categories : [];
      if (cats.indexOf(category) < 0) return '등록된 분류를 선택하세요.';
    }
    if (toText(src.note).length > MAX_NOTE) return '비고는 500자 이내로 입력하세요.';
    if (toText(src.changeNote).length > MAX_NOTE) return '수정 설명은 500자 이내로 입력하세요.';
    return '';
  }

  function buildSubmission(input, nowMs) {
    var err = validateInput(input, { storeIds: validStoreIds(), checkCategory: false });
    if (err) throw new Error(err);
    var ranks = normalizeOrigins(input && input.originRanks);
    var payload = {
      name: toText(input.name),
      price: Number(toText(input.price)),
      originRanks: ranks,
      allergens: toText(input.allergens),
      storeIds: uniqueStrings(input.storeIds),
      category: toText(input.category) || '미분류',
      submittedAt: (typeof nowMs === 'number' && isFinite(nowMs)) ? nowMs : Date.now()
    };
    var orderName = toText(input.orderName);
    var productionName = toText(input.productionName);
    if (orderName) payload.orderName = orderName;
    if (productionName) payload.productionName = productionName;
    return payload;
  }

  function changeStoreNames(ids) {
    var list = (ids || []).map(function (id) {
      var found = (cfg.stores || []).filter(function (s) { return s.id === id; })[0];
      return found ? found.name : id;
    });
    return list.join(', ') || '없음';
  }

  function changesBetween(oldProduct, nextProduct) {
    var labels = {
      name: '제품명', price: '금액', category: '분류', allergens: '알레르기',
      originRanks: '원산지', storeIds: '판매 지점', note: '비고',
      orderName: '발주표 약칭', productionName: '생산일지 약칭'
    };
    function display(key, value) {
      if (key === 'storeIds') return changeStoreNames(value);
      if (Array.isArray(value)) return value.filter(Boolean).join(', ') || '없음';
      return String(value === null || value === undefined ? '' : value).trim() || '없음';
    }
    var oldP = oldProduct || {};
    var nextP = nextProduct || {};
    var out = [];
    Object.keys(labels).forEach(function (key) {
      var oldVal = oldP[key];
      var newVal = nextP[key];
      if (Array.isArray(newVal) && !Array.isArray(oldVal)) oldVal = [];
      if (Array.isArray(oldVal) && !Array.isArray(newVal)) newVal = [];
      if (JSON.stringify(oldVal === undefined ? '' : oldVal) !== JSON.stringify(newVal === undefined ? '' : newVal)) {
        out.push(labels[key] + ': ' + display(key, oldVal) + ' → ' + display(key, newVal));
      }
    });
    return out;
  }

  function withHistory(oldProduct, nextProduct, comment, nowIso, by) {
    var fields = changesBetween(oldProduct, nextProduct);
    if (!fields.length) return nextProduct;
    var entry = {
      at: nowIso || new Date().toISOString(),
      by: by || 'hare01',
      summary: fields.join(' · ').slice(0, 1200)
    };
    var note = toText(comment);
    if (note) entry.note = note.slice(0, 500);
    var history = (oldProduct && Array.isArray(oldProduct.changeHistory)) ? oldProduct.changeHistory.slice(-49) : [];
    history.push(entry);
    var next = Object.assign({}, nextProduct);
    next.changeHistory = history;
    return next;
  }

  function buildConfirmedProduct(sid, request, edits, nowIso, opts) {
    var o = opts || {};
    if (!isValidSubmissionId(sid)) throw new Error('신제품 요청 ID를 확인하세요.');
    var req = request || {};
    var src = edits || req;
    var err = validateInput(src, {
      storeIds: o.storeIds || validStoreIds(),
      checkCategory: true,
      categories: o.categories || []
    });
    if (err) throw new Error(err);
    var ranks = normalizeOrigins(src.originRanks);
    var now = nowIso || new Date().toISOString();
    var product = {
      id: 'p-' + sid,
      name: toText(src.name),
      price: Number(toText(src.price)),
      originRanks: ranks,
      origins: ranks.slice(0, 3),
      allergens: toText(src.allergens),
      storeIds: uniqueStrings(src.storeIds),
      category: toText(src.category) || '미분류',
      note: toText(src.note),
      images: [],
      description: '',
      isNew: true,
      active: true,
      orderListed: true,
      registeredAt: now,
      confirmedAt: now,
      confirmedBy: 'hare01',
      sourceSubmissionId: sid,
      updatedAt: now
    };
    if (req.submittedAt !== undefined && req.submittedAt !== null) product.submittedAt = req.submittedAt;
    var orderName = toText(src.orderName);
    var productionName = toText(src.productionName);
    if (orderName) product.orderName = orderName;
    if (productionName) product.productionName = productionName;
    var oldForHistory = Object.assign({ category: '미분류' }, req);
    oldForHistory.originRanks = originsOf(req);
    oldForHistory.note = toText(req.note);
    oldForHistory.orderName = toText(req.orderName);
    oldForHistory.productionName = toText(req.productionName);
    oldForHistory.storeIds = Array.isArray(req.storeIds) ? req.storeIds.slice() : [];
    return withHistory(oldForHistory, product, toText(src.changeNote), now);
  }

  function cloneCatalog(catalog) {
    var c = (catalog && typeof catalog === 'object') ? catalog : {};
    var out = {};
    Object.keys(c).forEach(function (k) { out[k] = c[k]; });
    if (Array.isArray(c.products)) out.products = c.products.slice();
    else if (c.products && typeof c.products === 'object') out.products = Object.assign({}, c.products);
    else out.products = [];
    return out;
  }

  function confirmProductInCatalog(catalog, sid, request, edits, nowIso, opts) {
    var next = cloneCatalog(catalog);
    var list = rawProductList(next);
    var existing = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].sourceSubmissionId === sid) { existing = list[i]; break; }
    }
    if (existing) return { catalog: next, product: existing, already: true };
    var product = buildConfirmedProduct(sid, request, edits, nowIso, opts);
    var dupName = normalizeName(product.name);
    for (var j = 0; j < list.length; j++) {
      var p = list[j];
      if (!p) continue;
      if (p.id === product.id || (p.active !== false && normalizeName(p.name) === dupName)) {
        throw new Error('동일한 제품명 또는 제품 ID가 이미 있습니다. 기존 제품과 비교하세요.');
      }
    }
    if (!Array.isArray(next.products)) {
      var arr = [];
      Object.keys(next.products || {}).forEach(function (k) { var row = next.products[k]; if (row && typeof row === 'object') { if (!row.id) row.id = k; arr.push(row); } });
      next.products = arr;
    }
    next.products.push(product);
    return { catalog: next, product: product, already: false };
  }

  function updateProductInCatalog(catalog, productId, input, nowIso, opts) {
    var o = opts || {};
    var next = cloneCatalog(catalog);
    var arr = rawProductList(next);
    if (!Array.isArray(next.products)) next.products = arr;
    var index = -1;
    for (var i = 0; i < next.products.length; i++) {
      if (next.products[i] && next.products[i].id === productId) { index = i; break; }
    }
    if (index < 0) throw new Error('수정할 제품을 다시 선택하세요.');
    var err = validateInput(input, {
      storeIds: o.storeIds || validStoreIds(),
      checkCategory: true,
      categories: o.categories || []
    });
    if (err) throw new Error(err);
    var old = next.products[index];
    var name = toText(input.name);
    var dup = normalizeName(name);
    for (var j = 0; j < next.products.length; j++) {
      var p = next.products[j];
      if (!p || p.id === productId) continue;
      if (p.active !== false && normalizeName(p.name) === dup) throw new Error('이미 등록된 제품명입니다.');
    }
    var ranks = normalizeOrigins(input.originRanks);
    var now = nowIso || new Date().toISOString();
    var product = Object.assign({}, old, {
      name: name,
      price: Number(toText(input.price)),
      originRanks: ranks,
      origins: ranks.slice(0, 3),
      allergens: toText(input.allergens),
      storeIds: uniqueStrings(input.storeIds),
      category: toText(input.category) || '미분류',
      note: toText(input.note),
      orderName: toText(input.orderName),
      productionName: toText(input.productionName),
      updatedAt: now
    });
    var updated = withHistory(old, product, toText(input.changeNote), now);
    next.products[index] = updated;
    return { catalog: next, product: updated };
  }

  function buildCompletionPatch(rawCatalog, productId, done, nowIso) {
    var keys = productKeyMap(rawCatalog);
    var key = keys[productId];
    if (key === undefined || key === null) throw new Error('제품 마스터에서 제품을 찾을 수 없습니다.');
    var stamp = nowIso || new Date().toISOString();
    var prefix = 'products/' + key + '/';
    var patch = {};
    patch[prefix + 'boardDone'] = done === true;
    patch[prefix + 'updatedAt'] = stamp;
    return { patch: patch, key: key, paths: Object.keys(patch) };
  }

  function filterProducts(products, opts) {
    var o = opts || {};
    var list = (Array.isArray(products) ? products : []).filter(function (p) { return p && p.active !== false; });
    if (o.tab === 'registered') list = list.filter(function (p) { return recentNew(p, o.nowMs); });
    if (o.category) list = list.filter(function (p) { return (toText(p.category) || '미분류') === o.category; });
    if (o.store) list = list.filter(function (p) { return Array.isArray(p.storeIds) && p.storeIds.indexOf(o.store) >= 0; });
    var q = normalizeName(o.query).toLowerCase();
    if (q) {
      list = list.filter(function (p) {
        var hay = [p.name, p.orderName, p.productionName, p.category].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      });
    }
    var sign = o.sort === 'desc' ? -1 : 1;
    list.sort(function (a, b) {
      if (o.tab === 'registered') {
        var da = String(a.confirmedAt || a.registeredAt || '');
        var db = String(b.confirmedAt || b.registeredAt || '');
        var d = (sign < 0 ? -1 : 1) * da.localeCompare(db);
        if (d) return d;
        return orderCompare(a.name, b.name);
      }
      var ca = toText(a.category) || '미분류';
      var cb = toText(b.category) || '미분류';
      if (ca !== cb) {
        if (ca === '미분류') return -1;
        if (cb === '미분류') return 1;
        var cd = orderCompare(ca, cb);
        if (cd) return sign * cd;
      }
      return sign * orderCompare(a.name, b.name);
    });
    return list;
  }

  function filterSubmissions(submissions) {
    var out = [];
    var sub = submissions || {};
    Object.keys(sub).forEach(function (sid) {
      var row = sub[sid];
      if (row && typeof row === 'object') out.push(Object.assign({ _sid: sid }, row));
    });
    out.sort(function (a, b) { return Number(b.submittedAt || 0) - Number(a.submittedAt || 0); });
    return out;
  }

  function fitImageSize(width, height, maxEdge) {
    var w = Number(width) || 0;
    var h = Number(height) || 0;
    var max = Number(maxEdge) || IMAGE_MAX_EDGE;
    var longest = Math.max(w, h);
    if (longest <= 0) return { width: 0, height: 0, scaled: false };
    if (longest <= max) return { width: Math.round(w), height: Math.round(h), scaled: false };
    var scale = max / longest;
    return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scaled: true };
  }

  function isValidImageFile(file) {
    if (!file) return '파일을 선택하지 않았습니다.';
    if (!/^image\//i.test(String(file.type || ''))) return '이미지 파일(JPG/PNG/WEBP)만 첨부할 수 있습니다.';
    if (Number(file.size || 0) > MAX_IMAGE_FILE_BYTES) return '이미지는 한 장당 5MB 이하만 첨부할 수 있습니다.';
    return '';
  }

  /* ---------- 2) HTML 조각 ---------- */

  function formatNumber(value) {
    var n = Math.round(Number(value) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(value) { return formatNumber(value) + '원'; }

  function formatDate(value) {
    if (!value) return '기록 없음';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '기록 없음';
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
      }).format(d);
    } catch (e) { return String(value); }
  }

  function categoryBadgeHtml(category) {
    return '<span class="badge badge-muted np-category">' + esc(category || '미분류') + '</span>';
  }

  function statusBadgeHtml(product, nowMs) {
    var st = statusOf(product, nowMs);
    if (st.key === 'new') return '<span class="np-status is-new">NEW</span>';
    if (st.key === 'done') return '<span class="np-status is-done">완료</span>';
    return '';
  }

  function abbrHtml(product) {
    var p = product || {};
    var name = toText(p.name);
    var o = toText(p.orderName);
    var pr = toText(p.productionName);
    var bits = [];
    if (o && o !== name) bits.push('발주 ' + o);
    if (pr && pr !== name) bits.push('생산 ' + pr);
    return bits.length ? '<span class="np-abbr">' + esc(bits.join(' · ')) + '</span>' : '';
  }

  function optionsHtml(values, selected, includeEmptyLabel) {
    var html = includeEmptyLabel ? '<option value="">' + esc(includeEmptyLabel) + '</option>' : '';
    (values || []).forEach(function (v) {
      html += '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(v) + '</option>';
    });
    return html;
  }

  function categorySelectOptions(categories, selected) {
    var html = '<option value="미분류"' + ((selected || '미분류') === '미분류' ? ' selected' : '') + '>미분류</option>';
    (categories || []).forEach(function (c) {
      html += '<option value="' + esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
    });
    return html;
  }

  function storeChecksHtml(selectedIds, prefix, catalog) {
    var selected = Array.isArray(selectedIds) ? selectedIds : [];
    return storeListFrom(catalog).map(function (s) {
      return '<label class="np-check" data-store-id="' + esc(s.id) + '">' +
        '<input type="checkbox" data-' + prefix + '-store value="' + esc(s.id) + '"' + (selected.indexOf(s.id) >= 0 ? ' checked' : '') + '>' +
        '<span>' + esc(s.name) + '</span>' +
      '</label>';
    }).join('');
  }

  function allergenChecksHtml(allergensText, prefix) {
    var parts = allergenParts(allergensText);
    return PORTAL_ALLERGENS.map(function (a) {
      var on = parts.selected.indexOf(a) >= 0;
      return '<label class="np-chip">' +
        '<input type="checkbox" data-' + prefix + '-allergen value="' + esc(a) + '"' + (on ? ' checked' : '') + '>' +
        '<span>' + esc(a) + '</span>' +
      '</label>';
    }).join('');
  }

  function fieldHtml(id, label, name, value, type, attrs, hint) {
    return '<label class="field np-field' + (attrs && attrs.indexOf('wide') >= 0 ? ' np-field-wide' : '') + '" for="' + esc(id) + '">' +
      '<span class="np-field-label">' + esc(label) + (hint ? ' <small>' + esc(hint) + '</small>' : '') + '</span>' +
      '<input id="' + esc(id) + '" type="' + esc(type || 'text') + '" data-np-field="' + esc(name) + '" value="' + esc(value || '') + '" ' + (attrs || '').replace(/\bwide\b/g, '') + '>' +
    '</label>';
  }

  function originFieldsHtml(form) {
    var html = '<div class="np-origin-grid">';
    for (var i = 0; i < 5; i++) {
      html += '<label class="field np-field" for="np-origin-' + i + '">' +
        '<span class="np-field-label">원산지 ' + (i + 1) + '순위' + (i < 3 ? ' <small>이름표 반영</small>' : ' <small>선택</small>') + '</span>' +
        '<input id="np-origin-' + i + '" type="text" data-np-field="origin' + i + '" value="' + esc(form.originRanks[i] || '') + '" maxlength="' + MAX_ORIGIN + '" placeholder="선택 입력">' +
      '</label>';
    }
    html += '</div>';
    return html;
  }

  function historyHtml(product) {
    var history = (product && Array.isArray(product.changeHistory)) ? product.changeHistory : [];
    if (!history.length) return '';
    var rows = history.slice(-10).reverse().map(function (entry) {
      return '<li><time>' + esc(formatDate(entry.at)) + '</time> · ' + esc(entry.summary || '제품 수정') +
        (entry.note ? '<br><span class="np-history-note">비고: ' + esc(entry.note) + '</span>' : '') + '</li>';
    }).join('');
    return '<details class="np-history"><summary>수정 이력 ' + history.length + '건</summary><ul>' + rows + '</ul></details>';
  }

  function imagesPreviewHtml(images) {
    var list = Array.isArray(images) ? images : [];
    if (!list.length) return '<div class="np-image-empty">첨부한 이미지가 없습니다.</div>';
    return list.map(function (img, i) {
      return '<div class="np-image-thumb">' +
        '<img src="' + esc(img.dataUrl || '') + '" alt="원산지 증빙 이미지 ' + (i + 1) + ' 미리보기">' +
        '<span class="np-image-meta">' + esc(img.width + '×' + img.height + (img.scaled ? ' · 축소' : '')) + '</span>' +
        '<button type="button" class="np-image-remove" data-action="remove-image" data-index="' + i + '" aria-label="이미지 ' + (i + 1) + ' 삭제">×</button>' +
      '</div>';
    }).join('');
  }

  function formPreviewHtml(form, images) {
    var st = state || {};
    var f = form || emptyForm();
    var name = toText(f.name);
    var price = Number(toText(f.price)) || 0;
    var parts = allergenParts(f.allergens);
    var allergenText = joinAllergens(parts.selected, parts.extra) || '없음';
    var stores = uniqueStrings(f.storeIds).map(function (id) { return storeNameOf(id, st.rawCatalog); }).join(' · ');
    var origins = normalizeOrigins(f.originRanks).filter(Boolean);
    var orderName = toText(f.orderName);
    var productionName = toText(f.productionName);
    return '<aside class="card np-preview-panel" aria-label="등록 미리보기">' +
      '<div class="np-preview-kicker">PRODUCT ENTRY</div>' +
      '<h3>등록 미리보기</h3>' +
      '<p class="np-preview-name" id="np-preview-name">' + esc(name || '제품명을 입력하면 여기에 표시됩니다.') + '</p>' +
      '<div class="np-preview-meta">' +
        '<span class="badge badge-muted" id="np-preview-category">' + esc(toText(f.category) || '미분류') + '</span>' +
        '<strong id="np-preview-price">₩ ' + esc(formatNumber(price)) + '</strong>' +
      '</div>' +
      '<dl class="np-preview-list">' +
        '<div><dt>고객 판매명</dt><dd id="np-preview-sales-name">' + esc(name || '미입력') + '</dd></div>' +
        '<div><dt>발주표 약칭</dt><dd id="np-preview-order">' + esc(orderName || (name ? '제품명 사용' : '미입력')) + '</dd></div>' +
        '<div><dt>생산일지 약칭</dt><dd id="np-preview-production">' + esc(productionName || (name ? '제품명 사용' : '미입력')) + '</dd></div>' +
        '<div><dt>원산지</dt><dd id="np-preview-origins">' + esc(origins.length ? origins.join(' / ') : '미입력') + '</dd></div>' +
        '<div><dt>알레르기</dt><dd id="np-preview-allergens">' + esc(allergenText) + '</dd></div>' +
        '<div><dt>판매 · 생산 지점</dt><dd id="np-preview-stores">' + esc(stores || '미선택') + '</dd></div>' +
        '<div><dt>증빙 이미지</dt><dd id="np-preview-images">' + esc((images || []).length ? (images.length + '장 미리보기') : '첨부 없음') + '</dd></div>' +
      '</dl>' +
      '<div class="np-preview-actions">' +
        '<button type="button" class="btn btn-primary" data-action="save-form"' + (st.saving ? ' disabled' : '') + '>' + (st.formMode === 'edit' ? '제품 설정 저장' : '신제품 등록 요청') + '</button>' +
        (st.formMode === 'edit' ? '<button type="button" class="btn" data-action="cancel-edit">수정 취소</button>' : '') +
        (st.formMode !== 'edit' && canManageProducts(auth && auth.getAccount ? auth.getAccount() : null) ? '<button type="button" class="btn btn-sm btn-ghost" data-action="save-draft">임시 저장</button>' : '') +
        '<span id="np-dirty" role="status">' + (st.formDirty ? '저장 전 변경사항' : '') + '</span>' +
      '</div>' +
      '<p class="np-preview-note">' + (st.formMode === 'edit'
        ? '저장하면 공통 제품 목록과 발주표 · 원산지 · 쇼카드 · 생산일지 연결에 바로 반영됩니다.'
        : '등록 요청은 최고관리자 확인 후 공통 제품 목록에 반영됩니다.') + '</p>' +
    '</aside>';
  }

  function formHtml() {
    var account = auth && auth.getAccount ? auth.getAccount() : null;
    var root = canManageProducts(account);
    var f = state.form || emptyForm();
    var isEdit = state.formMode === 'edit';
    var editingProduct = isEdit ? findProductInList(state.rawProducts, f.id) : null;
    var categories = categoriesFrom(state.rawCatalog);
    var parts = allergenParts(f.allergens);
    var images = state.images || [];

    var head = '<div class="card np-form-card">' +
      '<div class="np-form-head"><div><h3>' + (isEdit ? '제품 수정' : '신제품 등록') + '</h3>' +
        '<p>' + (isEdit ? '공통 제품 마스터의 정보를 수정하고 수정 이력을 남깁니다.' : '제품명 · 금액 · 원산지 1~5순위 · 알레르기 · 판매 지점을 입력하세요.') + '</p></div>' +
        (isEdit && f.id ? '<code class="np-product-id">' + esc(f.id) + '</code>' : '') + '</div>';

    if (!isEdit) {
      head += '<div class="np-notice" role="note"><strong>등록 절차</strong> 신제품 등록 요청은 최고관리자(hare01) 확인 후 공통 제품 목록에 반영됩니다. 확정되면 등록된 신제품 탭에 3일간 표시됩니다.</div>';
    }

    var html = head +
      '<div class="np-form-grid">' +
        '<section class="np-section np-section-wide">' +
          '<header class="np-section-head"><span>01</span><div><h4>기본 정보</h4><small>제품 이름과 판매 정보를 입력하세요.</small></div><b>필수</b></header>' +
          '<div class="np-grid-2">' +
            '<label class="field np-field" for="np-name"><span class="np-field-label">제품명 <small>고객 판매명 · 필수</small></span>' +
              '<input id="np-name" type="text" data-np-field="name" value="' + esc(f.name) + '" required maxlength="' + MAX_NAME + '" placeholder="예: 크림치즈베이글"></label>' +
            '<label class="field np-field" for="np-price"><span class="np-field-label">판매 금액 (원) <small>필수</small></span>' +
              '<input id="np-price" type="number" data-np-field="price" value="' + esc(f.price) + '" required min="0" max="' + MAX_PRICE + '" step="1" inputmode="numeric" placeholder="0"></label>' +
            '<label class="field np-field" for="np-order-name"><span class="np-field-label">발주표 약칭 <small>비우면 제품명 사용</small></span>' +
              '<input id="np-order-name" type="text" data-np-field="orderName" value="' + esc(f.orderName) + '" maxlength="' + MAX_ABBR + '" placeholder="예: 밀봉"></label>' +
            '<label class="field np-field" for="np-production-name"><span class="np-field-label">생산일지 약칭 <small>비우면 제품명 사용</small></span>' +
              '<input id="np-production-name" type="text" data-np-field="productionName" value="' + esc(f.productionName) + '" maxlength="' + MAX_ABBR + '" placeholder="예: 치즈베이글"></label>' +
          '</div>' +
          (root || isEdit
            ? '<label class="field np-field np-category-field" for="np-category"><span class="np-field-label">분류 <small>최고관리자만 선택 · 확정 후 변경 가능</small></span>' +
                '<select id="np-category" data-np-field="category">' + categorySelectOptions(categories, f.category) + '</select></label>'
            : '<p class="np-field-hint">분류는 최고관리자 확인 단계에서 선택합니다. 현재 <strong>미분류</strong>로 접수됩니다.</p>') +
          '<div class="np-subhead">원산지 1~5순위 <small>1~3순위는 이름표 · 쇼카드에 반영되고, 4~5순위는 관리용입니다.</small></div>' +
          originFieldsHtml(f) +
        '</section>' +

        '<section class="np-section">' +
          '<header class="np-section-head"><span>02</span><div><h4>알레르기 유발물질</h4><small>해당 항목을 모두 선택하거나 직접 입력하세요.</small></div><b>선택</b></header>' +
          '<div class="np-chips">' + allergenChecksHtml(f.allergens, 'np') + '</div>' +
          '<label class="field np-field np-allergen-extra" for="np-allergen-extra"><span class="np-field-label">기타 알레르기 <small>쉼표로 구분</small></span>' +
            '<input id="np-allergen-extra" type="text" data-np-field="allergensExtra" value="' + esc(parts.extra) + '" maxlength="' + MAX_ALLERGENS + '" placeholder="예: 아황산류, 꿀"></label>' +
          '<p class="np-field-hint">선택하지 않으면 알레르기 유발물질 없음으로 저장됩니다.</p>' +
        '</section>' +

        '<section class="np-section">' +
          '<header class="np-section-head"><span>03</span><div><h4>판매 · 생산 지점</h4><small>발주표와 생산일지에서 사용할 지점을 선택하세요.</small></div><b>필수</b></header>' +
          '<div class="np-checks">' + storeChecksHtml(f.storeIds, 'np', state.rawCatalog) + '</div>' +
          '<p class="np-field-hint">한 곳 이상 선택해야 접수됩니다. 확정되면 선택한 지점의 공통 제품 목록과 발주표에 반영됩니다.</p>' +
        '</section>' +

        '<section class="np-section">' +
          '<header class="np-section-head"><span>04</span><div><h4>원산지 증빙 이미지</h4><small>최대 3장 · JPG/PNG/WEBP · 5MB 이하</small></div><b>선택</b></header>' +
          '<div class="np-image-actions">' +
            '<button type="button" class="btn btn-sm" data-action="pick-images"' + (state.imageBusy > 0 || images.length >= MAX_IMAGES ? ' disabled' : '') + '>' + (state.imageBusy > 0 ? '이미지 처리 중…' : '이미지 선택') + '</button>' +
            '<input type="file" accept="image/*" multiple hidden data-np-image-input>' +
            '<span class="np-field-hint">' + images.length + ' / ' + MAX_IMAGES + '장</span>' +
          '</div>' +
          '<div class="np-image-thumbs" id="np-image-thumbs">' + imagesPreviewHtml(images) + '</div>' +
          '<p class="np-field-hint">선택한 사진은 브라우저에서 최대 ' + IMAGE_MAX_EDGE + 'px로 자동 축소해 미리보기만 합니다. 외부 이미지 저장소가 연결되지 않아 저장 시 사진 데이터는 포함되지 않습니다.</p>' +
        '</section>' +

        (isEdit ?
          '<section class="np-section np-section-wide">' +
            '<header class="np-section-head"><span>05</span><div><h4>비고 · 수정 이력</h4><small>관리자 확인용 메모와 변경 사유를 남깁니다.</small></div><b>선택</b></header>' +
            '<div class="np-grid-2">' +
              '<label class="field np-field np-field-wide" for="np-note"><span class="np-field-label">비고 <small>선택 · 쇼카드 제품 설명과 별도로 관리합니다.</small></span>' +
                '<textarea id="np-note" data-np-field="note" maxlength="' + MAX_NOTE + '" placeholder="제품 관련 참고사항을 입력하세요.">' + esc(f.note) + '</textarea></label>' +
              '<label class="field np-field np-field-wide" for="np-change-note"><span class="np-field-label">이번 수정 설명 <small>선택</small></span>' +
                '<input id="np-change-note" type="text" data-np-field="changeNote" value="' + esc(f.changeNote) + '" maxlength="' + MAX_NOTE + '" placeholder="예: 망고 원산지 태국산으로 변경"></label>' +
            '</div>' +
            historyHtml(editingProduct) +
          '</section>' : '') +
      '</div>' +
      '<div id="np-form-message" class="np-message" role="status">' + esc(state.message || '') + '</div>' +
    '</div>';

    return '<div class="np-layout">' + html + formPreviewHtml(f, images) + '</div>';
  }

  function tabsHtml() {
    var account = auth && auth.getAccount ? auth.getAccount() : null;
    var root = canManageProducts(account);
    var recent = filterProducts(state.rawProducts, { tab: 'registered', nowMs: Date.now() }).length;
    var pending = Object.keys(state.submissions || {}).length;
    var tabs = [
      ['register', '신제품 등록'],
      ['registered', '등록된 신제품 ' + recent + (root ? ' · 확인 대기 ' + pending : '')],
      ['all', '제품 목록']
    ];
    return '<nav class="np-tabs" aria-label="신제품 등록 구간">' + tabs.map(function (t) {
      var on = state.tab === t[0];
      return '<button type="button" class="np-tab' + (on ? ' is-active' : '') + '" data-action="switch-tab" data-tab="' + t[0] + '" aria-current="' + (on ? 'page' : 'false') + '">' + esc(t[1]) + '</button>';
    }).join('') + '</nav>';
  }

  function queueHtml() {
    var root = canManageProducts(auth && auth.getAccount ? auth.getAccount() : null);
    if (!root) return '';
    var rows = filterSubmissions(state.submissions);
    var html = '<section class="np-queue" aria-label="확인 대기 신제품">' +
      '<div class="np-queue-head"><h4>확인 대기 <span class="count">' + rows.length + '</span></h4><p>접수 내용을 검토하고 확정하면 제품 ID가 발급되어 발주표 · 배합표 · 원산지 목록에 반영됩니다.</p></div>';
    if (state.submissionsError) html += '<div class="np-warning" role="alert">' + esc(state.submissionsError) + '</div>';
    if (!rows.length) html += '<div class="np-empty-inline">확인할 신제품이 없습니다.</div>';
    else {
      html += '<div class="np-queue-list">' + rows.map(function (r) {
        var origins = originsOf(r).filter(Boolean);
        var stores = uniqueStrings(r.storeIds).map(function (id) { return storeNameOf(id, state.rawCatalog); }).join(', ');
        return '<article class="np-queue-row" data-sid="' + esc(r._sid) + '">' +
          '<div class="np-queue-copy"><strong>' + esc(r.name || '(제품명 미입력)') + '</strong>' +
            '<small>확인 대기 · ' + esc(formatDate(r.submittedAt)) + ' · ' + esc(formatWon(r.price)) + '</small>' +
            '<small>원산지: ' + esc(origins.join(' / ') || '미입력') + ' · 알레르기: ' + esc(toText(r.allergens) || '없음') + '</small>' +
            '<small>판매 지점: ' + esc(stores || '미지정') + '</small>' +
          '</div>' +
          '<button type="button" class="btn btn-sm" data-action="review-submission" data-id="' + esc(r._sid) + '">검토</button>' +
        '</article>';
      }).join('') + '</div>';
    }
    if (state.review && state.review.sid && state.submissions[state.review.sid]) html += reviewFormHtml(state.review);
    html += '</section>';
    return html;
  }

  function reviewFormHtml(review) {
    var f = review.form || emptyForm();
    var categories = categoriesFrom(state.rawCatalog);
    var parts = allergenParts(f.allergens);
    var submitted = state.submissions[review.sid] || {};
    var imagesHtml = '';
    return '<form class="np-review-form" id="np-review-form" data-sid="' + esc(review.sid) + '" novalidate>' +
      '<div class="np-review-head"><div><h4>공통 제품 확정 전 확인</h4><p>접수 ' + esc(formatDate(submitted.submittedAt)) + ' · 요청 ID <code>' + esc(review.sid) + '</code></p></div></div>' +
      '<div class="np-grid-2">' +
        '<label class="field np-field" for="np-rv-name"><span class="np-field-label">제품명</span><input id="np-rv-name" type="text" data-np-review-field="name" value="' + esc(f.name) + '" maxlength="' + MAX_NAME + '" required></label>' +
        '<label class="field np-field" for="np-rv-price"><span class="np-field-label">금액 (원)</span><input id="np-rv-price" type="number" data-np-review-field="price" value="' + esc(f.price) + '" min="0" max="' + MAX_PRICE + '" step="1" required></label>' +
        '<label class="field np-field" for="np-rv-order"><span class="np-field-label">발주표 약칭</span><input id="np-rv-order" type="text" data-np-review-field="orderName" value="' + esc(f.orderName) + '" maxlength="' + MAX_ABBR + '" placeholder="비우면 제품명 사용"></label>' +
        '<label class="field np-field" for="np-rv-production"><span class="np-field-label">생산일지 약칭</span><input id="np-rv-production" type="text" data-np-review-field="productionName" value="' + esc(f.productionName) + '" maxlength="' + MAX_ABBR + '" placeholder="비우면 제품명 사용"></label>' +
        '<label class="field np-field" for="np-rv-category"><span class="np-field-label">분류</span><select id="np-rv-category" data-np-review-field="category">' + categorySelectOptions(categories, f.category) + '</select></label>' +
      '</div>' +
      '<div class="np-subhead">원산지 1~5순위</div>' +
      '<div class="np-origin-grid">' + [0, 1, 2, 3, 4].map(function (i) {
        return '<label class="field np-field" for="np-rv-origin-' + i + '"><span class="np-field-label">원산지 ' + (i + 1) + '순위</span>' +
          '<input id="np-rv-origin-' + i + '" type="text" data-np-review-field="origin' + i + '" value="' + esc(f.originRanks[i] || '') + '" maxlength="' + MAX_ORIGIN + '"></label>';
      }).join('') + '</div>' +
      '<div class="np-subhead">알레르기 유발물질</div>' +
      '<div class="np-chips">' + allergenChecksHtml(f.allergens, 'np-review') + '</div>' +
      '<label class="field np-field" for="np-rv-allergen-extra"><span class="np-field-label">기타 알레르기</span><input id="np-rv-allergen-extra" type="text" data-np-review-field="allergensExtra" value="' + esc(parts.extra) + '" maxlength="' + MAX_ALLERGENS + '" placeholder="쉼표로 구분"></label>' +
      '<div class="np-subhead">판매 지점</div>' +
      '<div class="np-checks">' + storeChecksHtml(f.storeIds, 'np-review', state.rawCatalog) + '</div>' +
      '<div class="np-grid-2">' +
        '<label class="field np-field np-field-wide" for="np-rv-note"><span class="np-field-label">비고 <small>선택</small></span><textarea id="np-rv-note" data-np-review-field="note" maxlength="' + MAX_NOTE + '">' + esc(f.note) + '</textarea></label>' +
        '<label class="field np-field np-field-wide" for="np-rv-change-note"><span class="np-field-label">검토 중 수정한 내용 <small>선택</small></span><input id="np-rv-change-note" type="text" data-np-review-field="changeNote" value="' + esc(f.changeNote) + '" maxlength="' + MAX_NOTE + '" placeholder="예: 판매 지점 확인 후 변경"></label>' +
      '</div>' +
      '<div id="np-review-message" class="np-message" role="status"></div>' +
      '<div class="np-actions">' +
        '<button type="submit" class="btn btn-primary" data-action="confirm-review" data-id="' + esc(review.sid) + '"' + (state.saving ? ' disabled' : '') + '>확인 후 공통 제품으로 확정</button>' +
        '<button type="button" class="btn" data-action="cancel-review">취소</button>' +
        '<button type="button" class="btn btn-danger" data-action="reject-submission" data-id="' + esc(review.sid) + '">반려</button>' +
      '</div>' + imagesHtml +
    '</form>';
  }

  function productRowHtml(product, nowMs) {
    var p = product || {};
    var st = state || {};
    var root = canManageProducts(auth && auth.getAccount ? auth.getAccount() : null);
    var stores = (Array.isArray(p.storeIds) ? p.storeIds : []).map(function (id) { return storeNameOf(id, st.rawCatalog); });
    var origins = originsOf(p).filter(Boolean);
    var status = statusOf(p, nowMs);
    var isRecent = recentNew(p, nowMs);
    return '<article class="np-row' + (status.key === 'done' ? ' is-done' : '') + '" data-id="' + esc(p.id || '') + '">' +
      '<div class="np-row-main">' +
        '<div class="np-row-title">' +
          '<strong class="np-row-name">' + esc(p.name || '') + '</strong> ' + statusBadgeHtml(p, nowMs) + ' ' + categoryBadgeHtml(p.category) + ' ' + abbrHtml(p) +
        '</div>' +
        '<p class="np-row-meta">' + esc(formatWon(p.price)) + ' · ' + esc(formatDate(p.confirmedAt || p.registeredAt || p.updatedAt)) + (p.id ? ' · <code>' + esc(p.id) + '</code>' : '') + '</p>' +
        '<p class="np-row-detail"><span><b>원산지</b> ' + esc(origins.join(' / ') || '미등록') + '</span><span><b>알레르기</b> ' + esc(Array.isArray(p.allergens) ? p.allergens.join(', ') : (toText(p.allergens) || '없음')) + '</span><span><b>판매 지점</b> ' + esc(stores.join(', ') || '미지정') + '</span></p>' +
        (toText(p.note) ? '<p class="np-row-note"><b>비고</b> ' + esc(p.note) + '</p>' : '') +
      '</div>' +
      (root ? '<div class="np-row-actions">' +
        '<button type="button" class="btn btn-sm" data-action="edit-product" data-id="' + esc(p.id || '') + '">수정</button>' +
        (isRecent ? '<button type="button" class="btn btn-sm' + (p.boardDone === true ? '' : ' btn-primary') + '" data-action="toggle-done" data-id="' + esc(p.id || '') + '" data-done="' + (p.boardDone === true ? 'false' : 'true') + '">' + (p.boardDone === true ? '완료 취소' : '완료 처리') + '</button>' : '') +
      '</div>' : '') +
    '</article>';
  }

  function boardBodyHtml() {
    if (state.loading) return '<div class="empty np-board-empty">제품 마스터를 불러오는 중입니다…</div>';
    if (state.error) return '<div class="empty is-error np-board-empty" role="alert">' + esc(state.error) + '</div>';
    var nowMs = Date.now();
    var html = '';
    if (state.tab === 'registered') html += queueHtml();
    var filtered = filterProducts(state.rawProducts, {
      tab: state.tab, query: state.query, category: state.category, store: state.store, sort: state.sort, nowMs: nowMs
    });
    var visible = filtered.slice(0, state.boardLimit || BOARD_PAGE_SIZE);
    if (!visible.length) {
      html += '<div class="empty np-board-empty">' + (state.tab === 'registered'
        ? '최근 3일 내 확정된 신제품이 없습니다.'
        : (state.query || state.category || state.store ? '검색 조건에 맞는 제품이 없습니다.' : '등록된 제품이 없습니다.')) + '</div>';
    } else {
      html += '<div class="np-list">' + visible.map(function (p) { return productRowHtml(p, nowMs); }).join('') + '</div>';
      if (filtered.length > visible.length) {
        html += '<div class="np-more"><button type="button" class="btn btn-sm" data-action="board-more">더 보기 (+' + Math.min(BOARD_PAGE_SIZE, filtered.length - visible.length) + ')</button></div>';
      }
    }
    return html;
  }

  function boardHtml() {
    var categories = categoriesFrom(state.rawCatalog);
    var stores = storeListFrom(state.rawCatalog);
    var filtered = filterProducts(state.rawProducts, {
      tab: state.tab, query: state.query, category: state.category, store: state.store, sort: state.sort, nowMs: Date.now()
    });
    var title = state.tab === 'registered' ? '등록된 신제품' : '제품 목록';
    var sub = state.tab === 'registered'
      ? '최고관리자 확정 후 3일간 표시됩니다. 이후에도 제품 목록에서 확인할 수 있습니다.'
      : '공통 제품 마스터의 활성 제품입니다. 최고관리자는 제품 정보를 수정할 수 있습니다.';
    return '<section class="card np-board" id="np-board">' +
      '<div class="np-board-head"><div><h3>' + esc(title) + '</h3><p>' + esc(sub) + '</p></div>' +
        '<div class="np-board-count"><span class="count" id="np-board-count">' + filtered.length + '건</span>' +
          (state.tab === 'registered' ? '<span class="np-n-count" title="확인 완료 전 최근 신제품">N ' + newCount(state.rawProducts, Date.now()) + '</span>' : '') +
        '</div></div>' +
      '<div class="np-filters">' +
        '<label class="np-search"><span class="sr-only">제품 검색</span><input type="search" data-np-search value="' + esc(state.query) + '" placeholder="제품명 · 약칭 · 분류 검색" autocomplete="off"></label>' +
        '<label class="np-filter"><span class="sr-only">분류 필터</span><select data-np-filter-category>' + optionsHtml(categories, state.category, '전체 분류') + '</select></label>' +
        '<label class="np-filter"><span class="sr-only">판매 지점 필터</span><select data-np-filter-store><option value="">전체 지점</option>' + stores.map(function (s) {
          return '<option value="' + esc(s.id) + '"' + (state.store === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
        }).join('') + '</select></label>' +
        '<label class="np-filter"><span class="sr-only">정렬</span><select data-np-sort>' +
          '<option value="asc"' + (state.sort === 'asc' ? ' selected' : '') + '>' + (state.tab === 'registered' ? '등록일 오래된순' : '오름차순') + '</option>' +
          '<option value="desc"' + (state.sort === 'desc' ? ' selected' : '') + '>' + (state.tab === 'registered' ? '등록일 최신순' : '내림차순') + '</option>' +
        '</select></label>' +
      '</div>' +
      '<div id="np-board-body">' + boardBodyHtml() + '</div>' +
      '<p class="np-board-foot">' + (canManageProducts(auth && auth.getAccount ? auth.getAccount() : null)
        ? '승인 · 반려 · 수정 · 완료 처리는 최고관리자(hare01)만 사용할 수 있습니다.'
        : '승인 · 반려 · 수정은 최고관리자(hare01) 로그인 후 사용할 수 있습니다. 등록 요청은 누구나 보낼 수 있습니다.') + '</p>' +
    '</section>';
  }

  function pageHeadHtml() {
    return '<div class="page-head np-page-head"><div><span class="eyebrow">PRODUCT · MASTER</span><h2>신제품 등록</h2><p>새 제품 정보를 등록 요청하고, 최고관리자 확인 후 공통 제품 마스터에 반영합니다.</p></div>' +
      '<div class="page-actions"><a class="link-quiet" href="https://harebakery-cmd.github.io/hare-allergen/" target="_blank" rel="noopener noreferrer">알레르기 앱 열기 ↗</a></div></div>';
  }

  /* ---------- 3) 마운트 · 상태 ---------- */

  function mount(container, item, params) {
    state = {
      rawCatalog: null,
      rawProducts: [],
      index: null,
      loading: true,
      error: '',
      tab: 'register',
      sort: 'desc',
      query: '',
      category: '',
      store: '',
      form: emptyForm(),
      formMode: 'create',
      formDirty: false,
      saving: false,
      message: '',
      submissions: {},
      submissionsError: '',
      review: null,
      images: [],
      imageBusy: 0,
      boardLimit: BOARD_PAGE_SIZE,
      draftLoaded: false
    };
    var offCatalog = function () {};
    var offAuth = function () {};
    var offSubmissions = null;

    function findProduct(id) {
      return findProductInList(state.rawProducts, id);
    }

    function rootNow() { return canManageProducts(auth && auth.getAccount ? auth.getAccount() : null); }

    function render() {
      container.innerHTML = pageHeadHtml() + tabsHtml() + (state.tab === 'register' ? formHtml() : boardHtml());
    }

    function refreshBoardDom() {
      if (!state) return;
      var host = container.querySelector('#np-board-body');
      if (!host) { render(); return; }
      host.innerHTML = boardBodyHtml();
      var counter = container.querySelector('#np-board-count');
      if (counter) {
        var filtered = filterProducts(state.rawProducts, {
          tab: state.tab, query: state.query, category: state.category, store: state.store, sort: state.sort, nowMs: Date.now()
        });
        counter.textContent = filtered.length + '건';
      }
      var body = container.querySelector('#np-board');
      if (body) {
        var n = body.querySelector('.np-n-count');
        if (n) n.textContent = 'N ' + newCount(state.rawProducts, Date.now());
      }
    }

    function setMessage(text, kind) {
      state.message = text || '';
      state.messageKind = kind || '';
      var el = container.querySelector('#np-form-message');
      if (el) {
        el.textContent = state.message;
        el.className = 'np-message' + (kind === 'error' ? ' is-error' : (kind === 'ok' ? ' is-ok' : ''));
      } else if (text) util.toast(text, kind === 'error' ? 'error' : undefined);
    }

    function setReviewMessage(text, kind) {
      var el = container.querySelector('#np-review-message');
      if (el) {
        el.textContent = text || '';
        el.className = 'np-message' + (kind === 'error' ? ' is-error' : (kind === 'ok' ? ' is-ok' : ''));
      } else if (text) util.toast(text, kind === 'error' ? 'error' : undefined);
    }

    function markDirty() {
      state.formDirty = true;
      var hint = container.querySelector('#np-dirty');
      if (hint) hint.textContent = '저장 전 변경사항';
    }

    function readFormPreview() {
      var f = state.form || emptyForm();
      var name = toText(f.name);
      var price = Number(toText(f.price)) || 0;
      var parts = allergenParts(f.allergens);
      var allergenText = joinAllergens(parts.selected, parts.extra) || '없음';
      var stores = uniqueStrings(f.storeIds).map(function (id) { return storeNameOf(id, state.rawCatalog); }).join(' · ');
      var origins = normalizeOrigins(f.originRanks).filter(Boolean);
      var map = {
        'np-preview-name': name || '제품명을 입력하면 여기에 표시됩니다.',
        'np-preview-sales-name': name || '미입력',
        'np-preview-category': toText(f.category) || '미분류',
        'np-preview-price': '₩ ' + formatNumber(price),
        'np-preview-order': toText(f.orderName) || (name ? '제품명 사용' : '미입력'),
        'np-preview-production': toText(f.productionName) || (name ? '제품명 사용' : '미입력'),
        'np-preview-origins': origins.length ? origins.join(' / ') : '미입력',
        'np-preview-allergens': allergenText,
        'np-preview-stores': stores || '미선택',
        'np-preview-images': (state.images || []).length ? (state.images.length + '장 미리보기') : '첨부 없음'
      };
      Object.keys(map).forEach(function (id) {
        var el = container.querySelector('#' + id);
        if (el) el.textContent = map[id];
      });
    }

    function startEdit(productId) {
      if (!rootNow()) { util.toast('제품 수정은 최고관리자만 할 수 있습니다.', 'error'); return; }
      var product = findProduct(productId);
      if (!product) { util.toast('제품 마스터에서 제품을 찾을 수 없습니다.', 'error'); return; }
      if (!leaveGuard()) return;
      state.tab = 'register';
      state.formMode = 'edit';
      state.form = formFromProduct(product);
      state.formDirty = false;
      state.images = [];
      state.message = '';
      state.review = null;
      render();
      var nameInput = container.querySelector('#np-name');
      if (nameInput && nameInput.focus) { try { nameInput.focus(); } catch (e) { /* ignore */ } }
    }

    function resetCreateForm() {
      state.formMode = 'create';
      state.form = emptyForm();
      state.formDirty = false;
      state.images = [];
      state.message = '';
    }

    function leaveGuard() {
      if (!state.formDirty) return true;
      if (typeof window.confirm === 'function') {
        if (!window.confirm('저장하지 않은 변경사항을 버리고 이동할까요?')) return false;
      }
      state.formDirty = false;
      return true;
    }

    function switchTab(tab) {
      if (tab === state.tab) return;
      if (state.tab === 'register' && state.formMode === 'edit' && !leaveGuard()) return;
      state.tab = tab;
      state.sort = tab === 'registered' ? 'desc' : 'asc';
      state.boardLimit = BOARD_PAGE_SIZE;
      state.review = null;
      if (tab !== 'register') {
        if (state.formMode === 'edit') resetCreateForm();
      }
      render();
    }

    /* localStorage 임시 저장 (운영 productWorkflow 경로는 문서 규칙/읽기 401 → 브라우저 로컬로 대체) */
    function saveLocalDraft() {
      if (!rootNow()) { util.toast('임시 저장은 최고관리자만 사용할 수 있습니다.', 'error'); return; }
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state.form));
        state.formDirty = false;
        setMessage('입력 내용을 이 브라우저에 임시 저장했습니다.', 'ok');
        util.toast('입력 내용을 임시 저장했습니다.');
      } catch (e) {
        setMessage('임시 저장에 실패했습니다. ' + (e && e.message ? e.message : ''), 'error');
      }
    }

    function loadLocalDraft() {
      if (!rootNow() || state.draftLoaded || state.formMode === 'edit' || state.formDirty) return false;
      state.draftLoaded = true;
      try {
        var raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (!raw) return false;
        var obj = JSON.parse(raw);
        if (!obj || typeof obj !== 'object') return false;
        state.form = Object.assign(emptyForm(), obj);
        if (!Array.isArray(state.form.originRanks)) state.form.originRanks = ['', '', '', '', ''];
        if (!Array.isArray(state.form.storeIds)) state.form.storeIds = [];
        state.message = '임시 저장해 둔 입력 내용을 불러왔습니다.';
        return true;
      } catch (e) { return false; /* ignore broken draft */ }
    }

    function doSubmit() {
      if (state.saving) return;
      state.message = '';
      var built;
      try {
        built = buildSubmission(state.form, Date.now());
      } catch (err) {
        setMessage(err && err.message ? err.message : '입력 내용을 확인해 주세요.', 'error');
        render();
        return;
      }
      state.saving = true;
      render();
      var child;
      try { child = store.push(SUBMISSIONS_PATH); }
      catch (errSync) {
        state.saving = false;
        state.message = '저장하지 못했습니다. ' + (errSync && errSync.message ? errSync.message : 'Firebase 연결 상태를 확인해 주세요.');
        render();
        return;
      }
      child.set(built).then(function () {
        state.saving = false;
        if (rootNow()) { try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) { /* ignore */ } }
        resetCreateForm();
        state.tab = 'registered';
        state.sort = 'desc';
        state.review = null;
        util.toast('신제품을 접수했습니다. 최고관리자 확인 대기 중이며, 확정되면 이 탭에 3일간 표시됩니다.');
        render();
      }).catch(function (err) {
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다. (productSubmissions 규칙 확인 필요)';
        state.message = '저장하지 못했습니다. ' + msg;
        render();
      });
    }

    function doSaveEdit() {
      if (state.saving) return;
      if (!rootNow()) { util.toast('제품 수정은 최고관리자만 사용할 수 있습니다.', 'error'); return; }
      var categories = categoriesFrom(state.rawCatalog);
      var formSnap = cloneForm(state.form);
      var productId = formSnap.id;
      state.message = '';
      if (!findProduct(productId)) { state.message = '수정할 제품을 다시 선택하세요.'; render(); return; }
      var preErr = validateInput(formSnap, { storeIds: validStoreIds(), checkCategory: true, categories: categories });
      if (preErr) { state.message = preErr; render(); return; }
      state.saving = true;
      render();
      var ref;
      try { ref = store.r(CATALOG_PATH); }
      catch (errSync) {
        state.saving = false;
        state.message = '저장 실패: ' + (errSync && errSync.message ? errSync.message : 'Firebase 연결 상태를 확인해 주세요.');
        render();
        return;
      }
      var result = ref.transaction(function (current) {
        if (!current || !current.products) return;
        var updated = updateProductInCatalog(current, productId, formSnap, new Date().toISOString(), {
          storeIds: validStoreIds(), categories: categories
        });
        return updated.catalog;
      }, undefined, false);
      result.then(function (res) {
        state.saving = false;
        if (!res || !res.committed) throw new Error('제품 자료가 바뀌었습니다. 다시 시도해 주세요.');
        state.rawCatalog = res.snapshot.val();
        state.rawProducts = rawProductList(state.rawCatalog);
        state.index = productsLayer ? productsLayer.buildProductIndex(state.rawCatalog) : null;
        resetCreateForm();
        state.tab = 'all';
        state.sort = 'asc';
        state.boardLimit = BOARD_PAGE_SIZE;
        util.toast('제품 목록에 수정 내용을 저장했습니다.');
        render();
      }).catch(function (err) {
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다.';
        state.message = '저장 실패: ' + msg;
        render();
      });
    }

    function doSave() {
      if (state.formMode === 'edit') doSaveEdit();
      else doSubmit();
    }

    function doConfirmReview(sid) {
      if (state.saving) return;
      if (!rootNow()) { util.toast('신제품 확정은 최고관리자만 할 수 있습니다.', 'error'); return; }
      var review = state.review;
      if (!review || review.sid !== sid) { setReviewMessage('검토 중인 요청을 다시 확인해 주세요.', 'error'); return; }
      var request = state.submissions[sid];
      if (!request) { setReviewMessage('요청이 이미 처리되었습니다. 목록을 다시 확인하세요.', 'error'); return; }
      var categories = categoriesFrom(state.rawCatalog);
      try {
        if (!isValidSubmissionId(sid)) throw new Error('신제품 요청 ID를 확인하세요.');
        // 사전 검증 (실패 시 transaction 시작 전에 메시지 표시)
        buildConfirmedProduct(sid, request, review.form, new Date().toISOString(), { storeIds: validStoreIds(), categories: categories });
      } catch (err2) {
        setReviewMessage('확정 실패: ' + (err2 && err2.message ? err2.message : '입력을 확인해 주세요.'), 'error');
        return;
      }
      var reviewSnap = cloneForm(review.form);
      state.saving = true;
      setReviewMessage('공통 제품으로 확정하는 중입니다…', '');
      var ref;
      try { ref = store.r(CATALOG_PATH); }
      catch (errSync) {
        state.saving = false;
        setReviewMessage('확정 실패: ' + (errSync && errSync.message ? errSync.message : 'Firebase 연결 상태를 확인해 주세요.'), 'error');
        return;
      }
      var result = ref.transaction(function (current) {
        if (!current || !Array.isArray(current.products)) return;
        var built = confirmProductInCatalog(current, sid, request, reviewSnap, new Date().toISOString(), {
          storeIds: validStoreIds(), categories: categories
        });
        return built.catalog;
      }, undefined, false);
      result.then(function (res) {
        if (!res || !res.committed) throw new Error('제품 자료가 바뀌었습니다. 다시 시도해 주세요.');
        state.rawCatalog = res.snapshot.val();
        state.rawProducts = rawProductList(state.rawCatalog);
        state.index = productsLayer ? productsLayer.buildProductIndex(state.rawCatalog) : null;
        var removal;
        try { removal = store.remove(SUBMISSIONS_PATH + '/' + sid); }
        catch (removeSync) { removal = Promise.reject(removeSync); }
        return removal.then(function () { return { res: res, removed: true }; }, function (removeErr) {
          return { res: res, removed: false, removeErr: removeErr };
        });
      }).then(function (out) {
        state.saving = false;
        state.review = null;
        if (out.removed) delete state.submissions[sid];
        state.tab = 'registered';
        state.sort = 'desc';
        if (out.removed) {
          util.toast('공통 제품으로 확정했습니다. 제품 ID p-' + sid + '가 발주표·배합표·원산지 목록에 반영됩니다.');
        } else {
          // 카탈로그 확정은 이미 성공 — 요청 문서 삭제만 실패한 상태를 성공으로 오인하지 않게 별도 안내
          util.toast('제품은 확정되었지만 요청 문서를 정리하지 못했습니다. 새로고침 후 목록을 확인해 주세요.', 'error');
        }
        render();
      }).catch(function (err) {
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다.';
        setReviewMessage('확정 실패: ' + msg, 'error');
        util.toast('확정하지 못했습니다. ' + msg, 'error');
      });
    }

    function doReject(sid) {
      if (!rootNow()) { util.toast('반려는 최고관리자만 할 수 있습니다.', 'error'); return; }
      if (typeof window.confirm === 'function' && !window.confirm('이 등록 요청을 반려할까요?')) return;
      var p;
      try { p = store.remove(SUBMISSIONS_PATH + '/' + sid); }
      catch (errSync) { util.toast('반려하지 못했습니다. ' + (errSync && errSync.message ? errSync.message : ''), 'error'); return; }
      p.then(function () {
        delete state.submissions[sid];
        if (state.review && state.review.sid === sid) state.review = null;
        util.toast('요청을 반려했습니다.');
        render();
      }).catch(function (err) {
        util.toast('반려하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function doToggleDone(productId, done) {
      if (!rootNow()) { util.toast('완료 처리는 최고관리자만 할 수 있습니다.', 'error'); return; }
      var built;
      try {
        built = buildCompletionPatch(state.rawCatalog, productId, done, new Date().toISOString());
      } catch (err) {
        util.toast(err && err.message ? err.message : '완료 상태를 변경할 수 없습니다.', 'error');
        return;
      }
      var req;
      try { req = store.update(CATALOG_PATH, built.patch); }
      catch (errSync) { util.toast('완료 상태를 저장하지 못했습니다. ' + (errSync && errSync.message ? errSync.message : ''), 'error'); return; }
      req.then(function () {
        util.toast(done ? '신제품을 완료 처리했습니다.' : '완료 처리를 되돌렸습니다.');
        refreshBoardDom();
      }).catch(function (err) {
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다.';
        util.toast('완료 상태를 저장하지 못했습니다. ' + msg, 'error');
      });
    }

    /* ---------- 이미지: 브라우저 리사이즈 · 미리보기만 ---------- */
    function readAndResizeImage(file) {
      return new Promise(function (resolve, reject) {
        if (typeof FileReader === 'undefined' || typeof Image === 'undefined' || !document.createElement) {
          reject(new Error('이 브라우저에서는 이미지 처리를 지원하지 않습니다.'));
          return;
        }
        var reader = new FileReader();
        reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다.')); };
        reader.onload = function () {
          var img = new Image();
          img.onerror = function () { reject(new Error('이미지를 열지 못했습니다.')); };
          img.onload = function () {
            try {
              var size = fitImageSize(img.naturalWidth || img.width, img.naturalHeight || img.height, IMAGE_MAX_EDGE);
              var canvas = document.createElement('canvas');
              canvas.width = size.width;
              canvas.height = size.height || size.width;
              var ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              var dataUrl = '';
              for (var i = 0; i < IMAGE_QUALITY_STEPS.length; i++) {
                dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY_STEPS[i]);
                if (dataUrl.length <= IMAGE_TARGET_CHARS) break;
              }
              resolve({ name: String(file.name || '이미지'), dataUrl: dataUrl, width: canvas.width, height: canvas.height, scaled: size.scaled });
            } catch (err) { reject(err); }
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    }

    function handleImageFiles(files) {
      var list = [];
      for (var i = 0; i < (files ? files.length : 0); i++) list.push(files[i]);
      if (!list.length) return;
      var room = MAX_IMAGES - state.images.length;
      if (room <= 0) { util.toast('이미지는 최대 ' + MAX_IMAGES + '장까지 첨부할 수 있습니다.', 'error'); return; }
      var accepted = [];
      for (var j = 0; j < list.length && accepted.length < room; j++) {
        var errMsg = isValidImageFile(list[j]);
        if (errMsg) { util.toast((list[j] && list[j].name ? list[j].name + ': ' : '') + errMsg, 'error'); continue; }
        accepted.push(list[j]);
      }
      if (!accepted.length) return;
      state.imageBusy += accepted.length;
      render();
      var jobs = accepted.map(function (file) {
        return readAndResizeImage(file).then(function (img) {
          if (state.images.length < MAX_IMAGES) state.images.push(img);
        }).catch(function (err) {
          util.toast((file.name || '이미지') + '을(를) 추가하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
        }).then(function () {
          state.imageBusy = Math.max(0, state.imageBusy - 1);
        });
      });
      Promise.all(jobs).then(function () {
        if (state.tab === 'register') render();
      });
    }

    /* ---------- subscription ---------- */
    function syncSubmissions() {
      var root = rootNow();
      if (root) {
        if (offSubmissions) return;
        state.submissionsError = '';
        offSubmissions = store.onValue(SUBMISSIONS_PATH, function (raw) {
          state.submissions = (raw && typeof raw === 'object') ? raw : {};
          state.submissionsError = '';
          if (state.tab === 'registered') refreshBoardDom();
          else if (state.tab === 'register') { if (!state.formDirty && !state.saving) render(); }
          else render();
        }, function (err) {
          state.submissionsError = '확인 대기 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : 'Firebase 규칙을 확인해 주세요.');
          if (state.tab === 'registered') refreshBoardDom();
        });
      } else if (offSubmissions) {
        try { offSubmissions(); } catch (e) { /* ignore */ }
        offSubmissions = null;
        state.submissions = {};
        state.submissionsError = '';
        state.review = null;
      }
    }

    function handleClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      if (action === 'switch-tab') { switchTab(btn.getAttribute('data-tab')); return; }
      if (action === 'save-form') { doSave(); return; }
      if (action === 'save-draft') { saveLocalDraft(); return; }
      if (action === 'cancel-edit') {
        if (!leaveGuard()) return;
        resetCreateForm();
        state.tab = 'all';
        state.sort = 'asc';
        render();
        return;
      }
      if (action === 'pick-images') {
        var input = container.querySelector('[data-np-image-input]');
        if (input) { try { input.click(); } catch (err) { /* ignore */ } }
        return;
      }
      if (action === 'remove-image') {
        var idx = Number(btn.getAttribute('data-index'));
        if (isFinite(idx) && idx >= 0) {
          state.images.splice(idx, 1);
          render();
        }
        return;
      }
      if (action === 'review-submission') {
        if (!rootNow()) { util.toast('검토는 최고관리자만 할 수 있습니다.', 'error'); return; }
        var sub = state.submissions[id];
        if (!sub) { util.toast('요청을 다시 불러와 주세요.', 'error'); return; }
        state.review = { sid: id, form: formFromSubmission(sub) };
        refreshBoardDom();
        var formEl = container.querySelector('#np-review-form');
        if (formEl && formEl.scrollIntoView) { try { formEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (err2) { /* ignore */ } }
        return;
      }
      if (action === 'cancel-review') { state.review = null; refreshBoardDom(); return; }
      if (action === 'confirm-review') { doConfirmReview(id); return; }
      if (action === 'reject-submission') { doReject(id); return; }
      if (action === 'edit-product') { startEdit(id); return; }
      if (action === 'toggle-done') { doToggleDone(id, btn.getAttribute('data-done') === 'true'); return; }
      if (action === 'board-more') { state.boardLimit = (state.boardLimit || BOARD_PAGE_SIZE) + BOARD_PAGE_SIZE; refreshBoardDom(); return; }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-np-search]')) {
        state.query = t.value || '';
        state.boardLimit = BOARD_PAGE_SIZE;
        refreshBoardDom();
        return;
      }
      if (t.matches('[data-np-field]')) {
        var field = t.getAttribute('data-np-field');
        if (field === 'allergensExtra') {
          var curParts = allergenParts(state.form.allergens);
          state.form.allergens = joinAllergens(curParts.selected, t.value);
        } else if (field.indexOf('origin') === 0) {
          var oi = Number(field.replace('origin', ''));
          if (!state.form.originRanks) state.form.originRanks = ['', '', '', '', ''];
          state.form.originRanks[oi] = t.value;
        } else {
          state.form[field] = t.value;
        }
        markDirty();
        readFormPreview();
        return;
      }
      if (t.matches('[data-np-review-field]')) {
        if (!state.review) return;
        var rf = t.getAttribute('data-np-review-field');
        if (rf === 'allergensExtra') {
          var rp = allergenParts(state.review.form.allergens);
          state.review.form.allergens = joinAllergens(rp.selected, t.value);
        } else if (rf.indexOf('origin') === 0) {
          var ri = Number(rf.replace('origin', ''));
          state.review.form.originRanks[ri] = t.value;
        } else {
          state.review.form[rf] = t.value;
        }
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-np-image-input]')) {
        handleImageFiles(t.files);
        t.value = '';
        return;
      }
      if (t.matches('[data-np-filter-category]')) { state.category = t.value || ''; state.boardLimit = BOARD_PAGE_SIZE; refreshBoardDom(); return; }
      if (t.matches('[data-np-filter-store]')) { state.store = t.value || ''; state.boardLimit = BOARD_PAGE_SIZE; refreshBoardDom(); return; }
      if (t.matches('[data-np-sort]')) { state.sort = t.value || 'asc'; refreshBoardDom(); return; }
      if (t.matches('[data-np-field]')) {
        var field = t.getAttribute('data-np-field');
        if (field === 'category') { state.form.category = t.value || '미분류'; }
        markDirty();
        readFormPreview();
        return;
      }
      if (t.matches('[data-np-store]')) {
        var sid = t.value;
        var list = Array.isArray(state.form.storeIds) ? state.form.storeIds.slice() : [];
        var at = list.indexOf(sid);
        if (t.checked && at < 0) list.push(sid);
        if (!t.checked && at >= 0) list.splice(at, 1);
        state.form.storeIds = list;
        markDirty();
        readFormPreview();
        return;
      }
      if (t.matches('[data-np-allergen]')) {
        var parts = allergenParts(state.form.allergens);
        var selected = parts.selected.slice();
        var a = t.value;
        var i = selected.indexOf(a);
        if (t.checked && i < 0) selected.push(a);
        if (!t.checked && i >= 0) selected.splice(i, 1);
        state.form.allergens = joinAllergens(selected, parts.extra);
        markDirty();
        readFormPreview();
        var extraInput = container.querySelector('#np-allergen-extra');
        if (extraInput && extraInput.value !== parts.extra) extraInput.value = parts.extra;
        return;
      }
      if (t.matches('[data-np-review-store]')) {
        if (!state.review) return;
        var rsid = t.value;
        var rlist = Array.isArray(state.review.form.storeIds) ? state.review.form.storeIds.slice() : [];
        var rat = rlist.indexOf(rsid);
        if (t.checked && rat < 0) rlist.push(rsid);
        if (!t.checked && rat >= 0) rlist.splice(rat, 1);
        state.review.form.storeIds = rlist;
        return;
      }
      if (t.matches('[data-np-review-allergen]')) {
        if (!state.review) return;
        var rparts = allergenParts(state.review.form.allergens);
        var rselected = rparts.selected.slice();
        var ra = t.value;
        var ri = rselected.indexOf(ra);
        if (t.checked && ri < 0) rselected.push(ra);
        if (!t.checked && ri >= 0) rselected.splice(ri, 1);
        state.review.form.allergens = joinAllergens(rselected, rparts.extra);
        var rExtra = container.querySelector('#np-rv-allergen-extra');
        if (rExtra && rExtra.value !== rparts.extra) rExtra.value = rparts.extra;
        return;
      }
      if (t.matches('[data-np-review-field]')) {
        if (!state.review) return;
        var rf = t.getAttribute('data-np-review-field');
        if (rf === 'category') state.review.form.category = t.value || '미분류';
      }
    }

    function handleSubmit(e) {
      if (e.target && e.target.id === 'np-review-form') {
        e.preventDefault();
        doConfirmReview(e.target.getAttribute('data-sid'));
      }
    }

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('submit', handleSubmit);

    offCatalog = store && store.onValue ? store.onValue(CATALOG_PATH, function (raw) {
      state.rawCatalog = raw || {};
      state.rawProducts = rawProductList(state.rawCatalog);
      state.index = productsLayer ? productsLayer.buildProductIndex(state.rawCatalog) : null;
      state.loading = false;
      state.error = '';
      if (state.saving) return;
      if (state.tab === 'register' && state.formDirty) { readFormPreview(); return; }
      if (state.review) { refreshBoardDom(); return; }
      render();
    }, function (err) {
      state.loading = false;
      state.error = '제품 마스터를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      render();
    }) : function () { state.loading = false; state.error = 'Firebase에 연결하지 못했습니다.'; render(); };

    offAuth = auth && auth.subscribe ? auth.subscribe(function () {
      syncSubmissions();
      if (state.saving) return;
      if (state.tab !== 'register' || !state.formDirty) {
        loadLocalDraft();
        render();
      }
    }) : function () {};

    syncSubmissions();
    render();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      if (offSubmissions) { try { offSubmissions(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('submit', handleSubmit);
    };
  }

  var api = {
    mount: mount,
    helpers: {
      PORTAL_ALLERGENS: PORTAL_ALLERGENS,
      NEW_WINDOW_MS: NEW_WINDOW_MS,
      MAX_PRICE: MAX_PRICE,
      MAX_IMAGES: MAX_IMAGES,
      IMAGE_MAX_EDGE: IMAGE_MAX_EDGE,
      BOARD_PAGE_SIZE: BOARD_PAGE_SIZE,
      CATALOG_PATH: CATALOG_PATH,
      SUBMISSIONS_PATH: SUBMISSIONS_PATH,
      toText: toText,
      normalizeName: normalizeName,
      normalizeOrigins: normalizeOrigins,
      originsOf: originsOf,
      storeListFrom: storeListFrom,
      storeNameOf: storeNameOf,
      categoriesFrom: categoriesFrom,
      rawProductList: rawProductList,
      productKeyMap: productKeyMap,
      isValidSubmissionId: isValidSubmissionId,
      recentNew: recentNew,
      newCount: newCount,
      statusOf: statusOf,
      canManageProducts: canManageProducts,
      allergenParts: allergenParts,
      joinAllergens: joinAllergens,
      cloneForm: cloneForm,
      emptyForm: emptyForm,
      formFromProduct: formFromProduct,
      formFromSubmission: formFromSubmission,
      validateInput: validateInput,
      buildSubmission: buildSubmission,
      changesBetween: changesBetween,
      withHistory: withHistory,
      buildConfirmedProduct: buildConfirmedProduct,
      confirmProductInCatalog: confirmProductInCatalog,
      updateProductInCatalog: updateProductInCatalog,
      buildCompletionPatch: buildCompletionPatch,
      filterProducts: filterProducts,
      filterSubmissions: filterSubmissions,
      fitImageSize: fitImageSize,
      isValidImageFile: isValidImageFile,
      formatNumber: formatNumber,
      formatWon: formatWon,
      formatDate: formatDate,
      categoryBadgeHtml: categoryBadgeHtml,
      statusBadgeHtml: statusBadgeHtml,
      abbrHtml: abbrHtml,
      allergenChecksHtml: allergenChecksHtml,
      storeChecksHtml: storeChecksHtml,
      productRowHtml: productRowHtml,
      historyHtml: historyHtml,
      formPreviewHtml: formPreviewHtml
    }
  };
  WS.views['new-product'] = api;
  WS.views.newProduct = api;
})();
