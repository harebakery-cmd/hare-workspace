/*
 * 쇼카드 및 POP 스튜디오 (root-v8 · 3탭)
 * ------------------------------------------------------------
 * 1) 점포 신청 (기본 진입)
 *    - 점포 선택(둔산·갤러리아·도안·유성·건양대·둔곡 + 전체) → 제품 검색(고객 판매명·약칭·카테고리)
 *    - 사이즈 3종(표준 90×60mm · 작은 85×48mm · 쿠키 60×60mm) + 옵션(원산지 표시 ON/OFF · 디자인 기본/시즌1/시즌2)
 *    - 수량 1~20 → 실시간 쇼카드 미리보기 → [신청하기]
 *    - 점포별 별도 금액(storePrices / 점포별금액)이 카탈로그에 있으면 기본 금액보다 우선 적용
 * 2) A4 출력함
 *    - 대기/완료 필터 · 점포 필터 · 사이즈별 묶음 탭
 *    - 같은 사이즈끼리 A4(210×297mm) 한 장에 자동 배치(점선 재단선 포함)
 *        표준  90×60mm → 2열 × 4행 = 8장/페이지
 *        작은  85×48mm → 2열 × 5행 = 10장/페이지
 *        쿠키  60×60mm → 3열 × 4행 = 12장/페이지
 *    - [A4 인쇄 / PDF] window.print() (@media print 에서 헤더·탭·버튼 숨기고 A4 시트만 출력)
 *    - [전체 완료 처리] · 개별 삭제/수정
 * 3) 미리보기 · 원산지
 *    - 기존 단일 제품 미리보기 + 다중 원산지 버전 전환(originSelection 실시간 공유)
 *    - root-v7 연결된 재료·라벨 섹션 그대로 유지
 *
 * 디자인은 예전 쇼카드 앱(https://harebakery-cmd.github.io/showcard/)의
 *  - 카드 프레임(모서리 챔퍼 #BC9272 + 청록 포인트 #9ED1D7)
 *  - 필드 위치(%) · 타이포그래피(pt) · 색상 · 가격 표기("2,8") · 시즌 변형
 *  을 그대로 재현했습니다.
 *
 * 저장 경로: harewsharePortal/shared/catalog/showcardRequests/{id}
 *  - shared/catalog 는 읽기 공개 · 쓰기 관리자(hare01/active admin) 규칙이라
 *    읽기는 실시간 구독(onValue)으로 동작하고, 쓰기는 관리자만 가능합니다.
 *  - 비로그인/일반 직원은 localStorage('hare-ws-showcard-requests')에 저장하며
 *    "규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간" 안내를 표시합니다.
 *  - 로드·구독·미리보기 시 자동 write 0건 (사용자가 신청/완료/삭제할 때만 저장).
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var cfg = WS.config;
  var productsLayer = WS.products;
  var esc = util.esc;

  var SELECTED_KEY = 'hare-ws-showcard-product';
  var REQUESTS_KEY = 'hare-ws-showcard-requests';
  var REQUESTS_PATH = (cfg.paths && cfg.paths.catalogShowcardRequests)
    || (((cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog') + '/showcardRequests');
  var SHOWCARD_URL = 'https://harebakery-cmd.github.io/showcard/';
  var QUICK_LIMIT = 8;
  var MAX_QTY = 20;

  /* ---------------- 사이즈 3종 · A4 자동 배치 규격 ---------------- */
  var SIZES = {
    std:    { key: 'std',    label: '표준', dims: '90×60mm', w: 90, h: 60, cols: 2, rows: 4, perPage: 8 },
    small:  { key: 'small',  label: '작은', dims: '85×48mm', w: 85, h: 48, cols: 2, rows: 5, perPage: 10 },
    cookie: { key: 'cookie', label: '쿠키', dims: '60×60mm', w: 60, h: 60, cols: 3, rows: 4, perPage: 12 }
  };
  var SIZE_KEYS = ['std', 'small', 'cookie'];

  var SEASONS = {
    basic: { key: 'basic', label: '기본' },
    s1:    { key: 's1',    label: '시즌1' },
    s2:    { key: 's2',    label: '시즌2' }
  };
  var SEASON_KEYS = ['basic', 's1', 's2'];

  /* A4 세로 210×297mm — 카드 블록(가로 170~180mm × 세로 240mm)을 가운데 배치 */
  var A4 = { w: 210, h: 297, padTop: 28.5, padBottom: 28.5 };

  /* 예전 쇼카드 기준 필드 위치 (% of card, 중심 앵커) · 필드 상자 폭(%) */
  var FIELD_WIDTH = { description: 92, name: 94, origin: 56, price: 42, allergen: 94 };
  var CARD_POS = {
    std:    { description: { x: 50, y: 13 }, name: { x: 50, y: 29 }, origin: { x: 34, y: 63 }, price: { x: 79, y: 57 }, allergen: { x: 50, y: 90 } },
    small:  { description: { x: 50, y: 14 }, name: { x: 50, y: 30 }, origin: { x: 34, y: 64 }, price: { x: 79, y: 57 }, allergen: { x: 50, y: 90 } },
    cookie: { description: { x: 50, y: 11 }, name: { x: 50, y: 32 }, origin: { x: 50, y: 66 }, price: { x: 50, y: 79 }, allergen: { x: 50, y: 92 } }
  };

  var STORE_SHORT_OVERRIDE = { kundae: '건양대' };

  /* ---------------- 기본 유틸 ---------------- */
  function readSelectedId() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return '';
      return localStorage.getItem(SELECTED_KEY) || '';
    } catch (e) { return ''; }
  }

  function writeSelectedId(id) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      if (id) localStorage.setItem(SELECTED_KEY, String(id));
      else localStorage.removeItem(SELECTED_KEY);
    } catch (e) { /* ignore */ }
  }

  function clampQty(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < 1) n = 1;
    if (n > MAX_QTY) n = MAX_QTY;
    return n;
  }

  function findCanonicalEntry(index, cid) {
    if (!index || !cid) return null;
    var entry = index.byId && index.byId[cid];
    if (!entry) return null;
    var canonId = entry.canonicalId || entry.id;
    return (index.byId && index.byId[canonId]) || entry;
  }

  function account() {
    return (WS.auth && typeof WS.auth.getAccount === 'function') ? WS.auth.getAccount() : null;
  }

  function storeList() {
    var list = ((cfg && cfg.stores) || []).map(function (s) {
      var name = String(s.name || s.id || '');
      return { id: s.id, name: name, short: STORE_SHORT_OVERRIDE[s.id] || name.replace(/점$/, '') };
    });
    return list;
  }

  function storeById(id) {
    var list = storeList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function storeLabel(id) {
    if (!id) return '전체';
    var s = storeById(id);
    return s ? s.name : String(id);
  }

  /* ---------------- 가격 · 원산지 · 알레르기 문구 ---------------- */
  function parsePriceNumber(price) {
    var raw = String(price === null || price === undefined ? '' : price).trim();
    if (!raw) return NaN;
    var compact = raw.match(/^([0-9]+),([0-9])$/);
    if (compact) return parseInt(compact[1], 10) * 1000 + parseInt(compact[2], 10) * 100;
    var digits = raw.replace(/[^0-9]/g, '');
    return digits ? parseInt(digits, 10) : NaN;
  }

  /* 예전 쇼카드와 같은 "2,8"(=2,800원) 표기 */
  function formatCardPrice(price) {
    var n = parsePriceNumber(price);
    if (isNaN(n) || n <= 0) return '—';
    if (n % 100 === 0) return Math.floor(n / 1000) + ',' + Math.floor((n % 1000) / 100);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function entryStorePrices(entry) {
    var raw = (entry && entry.raw) || {};
    var sp = raw.storePrices || raw['점포별금액'] || {};
    return (sp && typeof sp === 'object' && !Array.isArray(sp)) ? sp : {};
  }

  /* 점포별 별도 금액이 있으면 기본 금액보다 우선 적용. 없으면 기본 금액. */
  function resolveStorePrice(entry, storeId) {
    if (!entry) return 0;
    var base = Number(entry.price) || 0;
    if (!storeId) return base;
    var sp = entryStorePrices(entry);
    var st = storeById(storeId);
    var cands = [];
    function add(k) { if (k && cands.indexOf(k) < 0) cands.push(String(k)); }
    add(storeId);
    if (st) {
      add(st.short);
      add(st.name);
      add(String(st.name).replace(/점$/, ''));
      if (storeId === 'kundae') { add('건양대'); add('건양대병원'); add('건양대병원점'); }
    }
    for (var i = 0; i < cands.length; i++) {
      var v = sp[cands[i]];
      if (v === undefined || v === null || v === '') continue;
      var n = Number(String(v).replace(/[^0-9]/g, ''));
      if (isFinite(n) && n > 0) return n;
    }
    return base;
  }

  function formatCardAllergens(text) {
    var parts = String(text || '').split(/[,/·\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    return parts.length ? parts.join(' · ') : '해당없음';
  }

  function formatCardOrigin(originText) {
    return String(originText || '').split(' / ').map(function (s) { return s.trim(); }).filter(Boolean).join(', ');
  }

  /* ---------------- 카드 모델 · 렌더 ---------------- */
  function buildCardModel(entry, opts) {
    var o = opts || {};
    if (!entry) return null;
    var storeId = o.storeId || '';
    var sizeKey = SIZES[o.size] ? o.size : 'std';
    var season = SEASONS[o.season] ? o.season : 'basic';
    var showOrigin = o.showOrigin !== false;
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var origins = active ? active.origins : (entry.origins || []);
    var originRaw = active ? active.originText : (origins.length ? origins.join(' / ') : '');
    var priceNum = resolveStorePrice(entry, storeId);
    var basePrice = Number(entry.price) || 0;
    return {
      id: o.id || '',
      productId: entry.canonicalId || entry.id || '',
      productName: entry.canonicalName || entry.name || '',
      description: String(entry.description || ''),
      storeId: storeId,
      storeName: storeId ? storeLabel(storeId) : '전체',
      size: sizeKey,
      season: season,
      showOrigin: showOrigin,
      qty: clampQty(o.qty === undefined ? 1 : o.qty),
      priceNum: priceNum,
      priceText: formatCardPrice(priceNum),
      storePriceApplied: !!(storeId && priceNum > 0 && priceNum !== basePrice),
      originText: formatCardOrigin(originRaw) || '원산지 미입력',
      allergensText: formatCardAllergens(entry.allergens),
      status: o.status === 'printed' ? 'printed' : 'pending',
      originLabel: (active && active.options && active.options.length > 1) ? active.label : ''
    };
  }

  /* 신청 레코드 → 인쇄/시트용 카드 */
  function recordToCard(rec, index) {
    if (!rec) return null;
    var sizeKey = SIZES[rec.size] ? rec.size : 'std';
    var entry = null;
    if (index && rec.productId) {
      entry = index.byId[rec.productId] || null;
      if (entry && entry.canonicalId && index.byId[entry.canonicalId]) entry = index.byId[entry.canonicalId];
    }
    return {
      id: rec.id,
      productId: rec.productId || '',
      productName: rec.productName || '제품명',
      description: rec.description || (entry && entry.description) || '',
      storeId: rec.storeId || '',
      storeName: storeLabel(rec.storeId),
      size: sizeKey,
      season: SEASONS[rec.season] ? rec.season : 'basic',
      showOrigin: rec.showOrigin !== false,
      qty: 1,
      priceText: rec.priceText || '—',
      originText: rec.originText || '',
      allergensText: rec.allergensText || '해당없음'
    };
  }

  /* 예전 쇼카드 CardFrame: 모서리 챔퍼 사각형(#BC9272) + 청록 포인트(#9ED1D7) */
  function frameSvgHtml(w, h) {
    var chamfer = Math.max(4, Math.min(w, h) * 0.045);
    var ca = chamfer * 0.62;
    var pts = [
      chamfer + ',0', (w - chamfer) + ',0', w + ',' + chamfer, w + ',' + (h - chamfer),
      (w - chamfer) + ',' + h, chamfer + ',' + h, '0,' + (h - chamfer), '0,' + chamfer
    ].join(' ');
    var sw = 0.18;
    return '<svg class="sc-frame" viewBox="-0.2 -0.2 ' + (w + 0.4) + ' ' + (h + 0.4) + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="' + pts + '" fill="none" stroke="#BC9272" stroke-width="' + sw + '"/>' +
      '<line x1="' + (chamfer - ca * 0.6).toFixed(2) + '" y1="' + (ca * 0.6).toFixed(2) + '" x2="' + (ca * 0.6).toFixed(2) + '" y2="' + (chamfer - ca * 0.6).toFixed(2) + '" stroke="#9ED1D7" stroke-width="' + (sw * 1.7).toFixed(2) + '" stroke-linecap="round"/>' +
      '<line x1="' + (w - chamfer + ca * 0.6).toFixed(2) + '" y1="' + (h - ca * 0.6).toFixed(2) + '" x2="' + (w - ca * 0.6).toFixed(2) + '" y2="' + (h - chamfer + ca * 0.6).toFixed(2) + '" stroke="#9ED1D7" stroke-width="' + (sw * 1.7).toFixed(2) + '" stroke-linecap="round"/>' +
    '</svg>';
  }

  function fieldStyle(sizeKey, field) {
    var p = (CARD_POS[sizeKey] && CARD_POS[sizeKey][field]) || { x: 50, y: 50 };
    var w = FIELD_WIDTH[field] || 90;
    return 'left:' + p.x + '%;top:' + p.y + '%;width:' + w + '%;';
  }

  /*
   * cardHtml(card, { fill: true })
   *  - fill: true  → 부모 칸(.sc-slot, mm 크기)을 100% 채움 (A4 시트용)
   *  - fill: false → 카드 자체에 mm 크기 지정 (실시간 미리보기용, 실제 크기 그대로)
   */
  function cardHtml(card, opts) {
    var o = opts || {};
    var c = card || {};
    var sizeKey = SIZES[c.size] ? c.size : 'std';
    var size = SIZES[sizeKey];
    var season = SEASONS[c.season] ? c.season : 'basic';
    var showOrigin = c.showOrigin !== false;
    var style = o.fill ? '' : ' style="width:' + size.w + 'mm;height:' + size.h + 'mm"';
    var html = '<div class="sc-card sc-size-' + sizeKey + ' sc-season-' + season + (showOrigin ? '' : ' sc-no-origin') +
      '" data-card-size="' + sizeKey + '" data-card-season="' + season + '" data-card-origin="' + (showOrigin ? 'on' : 'off') + '"' + style + '>';
    html += frameSvgHtml(size.w, size.h);
    if (season !== 'basic') html += '<span class="sc-season-deco" aria-hidden="true"></span>';
    if (c.description) {
      html += '<div class="sc-field sc-desc" style="' + fieldStyle(sizeKey, 'description') + '">' + esc(c.description) + '</div>';
    }
    html += '<div class="sc-field sc-name" style="' + fieldStyle(sizeKey, 'name') + '">' + esc(c.productName || c.name || '제품명') + '</div>';
    if (showOrigin) {
      html += '<div class="sc-field sc-origin" style="' + fieldStyle(sizeKey, 'origin') + '">' + esc(c.originText || '') + '</div>';
    }
    html += '<div class="sc-field sc-price" style="' + fieldStyle(sizeKey, 'price') + '">' + esc(c.priceText || '—') + '</div>';
    if (showOrigin) {
      html += '<div class="sc-field sc-allergen" style="' + fieldStyle(sizeKey, 'allergen') + '">' + esc(c.allergensText || '해당없음') + '</div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------------- A4 자동 배치 ---------------- */
  function expandCards(cards, sizeKey) {
    var size = SIZES[sizeKey] || SIZES.std;
    var out = [];
    (cards || []).forEach(function (c) {
      if ((SIZES[c.size] ? c.size : 'std') !== size.key) return;
      var n = clampQty(c.qty === undefined ? 1 : c.qty);
      for (var i = 0; i < n; i++) {
        var unit = {};
        for (var k in c) { if (Object.prototype.hasOwnProperty.call(c, k)) unit[k] = c[k]; }
        unit.qty = 1;
        unit.copyIndex = i;
        out.push(unit);
      }
    });
    return out;
  }

  function paginateCards(cards, sizeKey) {
    var size = SIZES[sizeKey] || SIZES.std;
    var pages = [];
    for (var i = 0; i < (cards || []).length; i += size.perPage) pages.push(cards.slice(i, i + size.perPage));
    return pages;
  }

  function buildSheetsHtml(cards, sizeKey) {
    var size = SIZES[sizeKey] || SIZES.std;
    var pages = paginateCards(cards, sizeKey);
    if (!pages.length) return '';
    return pages.map(function (pageCards, pi) {
      return '<div class="a4-sheet a4-sheet-' + size.key + '" data-sheet-size="' + size.key + '" data-sheet-page="' + (pi + 1) +
        '" data-sheet-cols="' + size.cols + '" data-sheet-rows="' + size.rows + '" data-sheet-capacity="' + size.perPage + '">' +
        pageCards.map(function (card) {
          return '<div class="sc-slot sc-slot-' + size.key + '" data-slot>' + cardHtml(card, { fill: true }) + '</div>';
        }).join('') +
      '</div>';
    }).join('');
  }

  /* ---------------- 신청함 저장소 ---------------- */
  function normalizeRequest(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var r = {};
    for (var k in raw) { if (Object.prototype.hasOwnProperty.call(raw, k)) r[k] = raw[k]; }
    r.id = String(r.id || fallbackId || '');
    if (!r.id) return null;
    r.storeId = String(r.storeId || '');
    r.productId = String(r.productId || '');
    r.productName = String(r.productName || '');
    r.priceText = String(r.priceText === null || r.priceText === undefined ? '—' : r.priceText);
    r.originText = String(r.originText || '');
    r.allergensText = String(r.allergensText || '');
    r.description = String(r.description || '');
    r.size = SIZES[r.size] ? r.size : 'std';
    r.season = SEASONS[r.season] ? r.season : 'basic';
    r.showOrigin = r.showOrigin !== false;
    r.qty = clampQty(r.qty === undefined ? 1 : r.qty);
    r.status = r.status === 'printed' ? 'printed' : 'pending';
    r.createdAt = String(r.createdAt || '');
    r.createdBy = String(r.createdBy || '');
    return r;
  }

  function normalizeRequestsMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var row = normalizeRequest(raw[k], k);
      if (row) out[row.id] = row;
    });
    return out;
  }

  function readLocalRequestsMap() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      var raw = localStorage.getItem(REQUESTS_KEY);
      if (!raw) return {};
      return normalizeRequestsMap(JSON.parse(raw));
    } catch (e) { return {}; }
  }

  function writeLocalRequestsMap(map) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(REQUESTS_KEY, JSON.stringify(map || {}));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  function newRequestId() {
    var random = '';
    try {
      if (window.crypto && crypto.randomUUID) random = crypto.randomUUID().replace(/-/g, '');
    } catch (e) { random = ''; }
    if (!random) random = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    return 'scr-' + Date.now().toString(36) + '-' + random.slice(0, 6);
  }

  function compareRequestsAsc(a, b) {
    var ca = String(a.createdAt || '');
    var cb = String(b.createdAt || '');
    if (ca !== cb) return ca.localeCompare(cb);
    return String(a.id || '').localeCompare(String(b.id || ''));
  }

  function compareRequestsDesc(a, b) { return compareRequestsAsc(b, a); }

  /* ---------------- 예전 미리보기 모델 (탭 3 · 원산지) ---------------- */
  function buildPreviewModel(entry, manualIngId) {
    if (!entry) return null;
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var options = (active && active.options) || entry.originOptions || [];
    var hasOptions = options.length > 1;
    var origins = active ? active.origins : (entry.origins || []);
    var originText = active ? active.originText : (origins.length ? origins.join(' / ') : '원산지 미입력');
    var title = entry.canonicalName || entry.name || '';
    var abbrLabels = [];
    var abbrOrder = String(entry.orderName || '').trim();
    var abbrProd = String(entry.productionName || '').trim();
    if (abbrOrder && abbrOrder !== title && abbrLabels.indexOf(abbrOrder) < 0) abbrLabels.push(abbrOrder);
    if (abbrProd && abbrProd !== title && abbrLabels.indexOf(abbrProd) < 0) abbrLabels.push(abbrProd);
    var abbrText = abbrLabels.join(' / ');
    var labelText = active ? active.labelText : (productsLayer && productsLayer.buildOriginLabelText
      ? productsLayer.buildOriginLabelText(title, origins)
      : (title + '\n원산지: ' + originText));
    var ingApi = WS.ingredients || null;
    var linkedIngredients = [];
    var allIngredients = [];
    var manualIngredient = null;
    if (ingApi) {
      try { linkedIngredients = ingApi.matchForProduct ? ingApi.matchForProduct(entry) : []; } catch (e1) { linkedIngredients = []; }
      try { allIngredients = ingApi.getList ? ingApi.getList() : []; } catch (e2) { allIngredients = []; }
      if (manualIngId && ingApi.getById) {
        try { manualIngredient = ingApi.getById(manualIngId); } catch (e3) { manualIngredient = null; }
      }
    }
    return {
      canonicalId: entry.canonicalId || entry.id || '',
      id: entry.id || '',
      title: title,
      displayName: title,
      abbrText: abbrText,
      categoryText: entry.category || '미분류',
      priceText: productsLayer ? productsLayer.formatPrice(entry.price) : '',
      allergensText: (entry.allergens && String(entry.allergens).trim()) ? String(entry.allergens) : '알레르기 정보 없음',
      originText: originText,
      originLabel: hasOptions && active ? active.label : '',
      originShortLabel: hasOptions && active ? active.shortLabel : '',
      originOptionKey: active ? active.optionKey : '',
      originIsExplicit: !!(active && active.selected),
      originRealtime: !!(productsLayer && productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()),
      originOptions: options,
      hasOptions: hasOptions,
      labelText: labelText,
      linkedIngredients: linkedIngredients,
      allIngredients: allIngredients,
      manualIngredient: manualIngredient,
      storesText: (entry.stores && entry.stores.length) ? entry.stores.join(' · ') : '지정된 지점 없음',
      active: entry.active !== false
    };
  }

  /* ---------- 연결된 재료·라벨 (WS.ingredients) ---------- */

  function showcardIngItemHtml(ing) {
    var api = WS.ingredients || {};
    var title = api.displayTitle ? api.displayTitle(ing) : (ing.ingredientName || ing.productName || '');
    var sub = [];
    if (ing.productName) sub.push('제품명 · ' + ing.productName);
    if (ing.weight) sub.push('중량 · ' + ing.weight);
    if (ing.ingredients) sub.push('원재료 · ' + ing.ingredients);
    if (ing.allergens && ing.allergens.length) sub.push('알레르기 · ' + ing.allergens.join(', '));
    if (ing.importer) sub.push('수입원 · ' + ing.importer);
    var thumb = api.thumbHtml ? api.thumbHtml(ing, { viewable: true, action: 'showcard-ing-view' }) : '';
    return '<div class="showcard-ing-item" data-ing-id="' + esc(ing.id) + '">' +
        thumb +
        '<div class="showcard-ing-info">' +
          '<strong class="showcard-ing-title">' + esc(title) + '</strong>' +
          (sub.length ? '<span class="hint showcard-ing-sub">' + esc(sub.join(' · ')) + '</span>' : '') +
        '</div>' +
        '<div class="showcard-ing-actions">' +
          '<button type="button" class="btn btn-sm" data-action="copy-ing-origin" data-ing-id="' + esc(ing.id) + '">원산지 문구 복사</button>' +
          (ing.labelImageDataUrl ? '<button type="button" class="btn btn-sm btn-ghost" data-action="showcard-ing-view" data-ing-id="' + esc(ing.id) + '">라벨 사진 보기</button>' : '') +
        '</div>' +
      '</div>';
  }

  function showcardIngSectionHtml(pv) {
    var api = WS.ingredients;
    if (!api) return '';
    var linked = (pv && pv.linkedIngredients) || [];
    var all = (pv && pv.allIngredients) || [];
    var manual = (pv && pv.manualIngredient) || null;
    var linkedHtml = linked.length
      ? '<div class="showcard-ing-list">' + linked.map(showcardIngItemHtml).join('') + '</div>'
      : '<p class="hint showcard-ing-empty">이 제품의 원산지 · 배합표 재료명과 일치하는 등록 재료가 없습니다.' +
          (all.length ? ' 아래에서 재료를 직접 선택해 원산지 문구와 증빙 라벨 사진을 확인할 수 있습니다.' : ' <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a>') + '</p>';
    var selectHtml = all.length
      ? '<label class="field showcard-ing-select-field">재료 직접 선택' +
          '<select data-showcard-ing-select>' +
            '<option value="">라이브러리에서 재료 선택…</option>' +
            all.map(function (ing) {
              var t = api.displayTitle ? api.displayTitle(ing) : ing.ingredientName;
              return '<option value="' + esc(ing.id) + '"' + (manual && manual.id === ing.id ? ' selected' : '') + '>' + esc(t) + (ing.productName ? ' · ' + esc(ing.productName) : '') + '</option>';
            }).join('') +
          '</select>' +
        '</label>'
      : '<p class="hint showcard-ing-empty">등록된 재료·라벨이 없습니다. <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></p>';
    var manualHtml = manual && manual.id
      ? '<div class="showcard-ing-manual" data-showcard-ing-manual>' +
          '<span class="origin-preview-cap">직접 선택한 재료 · 원산지 문구와 증빙 라벨</span>' +
          showcardIngItemHtml(manual) +
          '<p class="showcard-ing-phrase">원산지 문구: <strong data-showcard-ing-phrase>' + esc(api.displayTitle ? api.displayTitle(manual) : manual.ingredientName) + '</strong></p>' +
        '</div>'
      : '';
    return '<section class="showcard-ing-section" data-showcard-ing-section>' +
        '<div class="origin-preview-head">' +
          '<span class="origin-preview-cap">연결된 재료·라벨</span>' +
          '<span class="hint">제품 원산지 · 배합표 재료명과 자동 연결 (사진 클릭 시 확대)</span>' +
        '</div>' +
        linkedHtml +
        '<div class="showcard-ing-picker-row">' + selectHtml + '</div>' +
        manualHtml +
      '</section>';
  }

  /* 쇼카드용 텍스트: 제품명 · 가격 · 알레르기 · 원산지 */
  function buildShowcardText(pv) {
    var p = pv || {};
    var lines = [];
    lines.push(String(p.title || '').trim());
    lines.push('가격: ' + (p.priceText || '가격 미입력'));
    lines.push('알레르기: ' + (p.allergensText || '알레르기 정보 없음'));
    lines.push('원산지: ' + (p.originText || '원산지 미입력'));
    return lines.join('\n');
  }

  function searchResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var q = String(o.search || '').trim();
    if (!index) return '';
    if (!q) {
      var groups = (index.originGroups || []).slice(0, QUICK_LIMIT);
      if (!groups.length) return '<div class="empty dash-empty">제품을 검색해 선택하세요.</div>';
      return '<p class="showcard-quick-title">다중 원산지 제품 바로가기</p>' +
        '<div class="showcard-quick-chips">' +
          groups.map(function (g) {
            var cid = g.canonicalId || g.id;
            return '<button type="button" class="chip-btn' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' + esc(g.canonicalName || g.name) + '</button>';
          }).join('') +
        '</div>';
    }
    var raw = productsLayer ? productsLayer.searchProducts(index, q, { limit: 24 }) : [];
    var seen = {};
    var results = [];
    raw.forEach(function (r) {
      var entry = r && r.entry;
      if (!entry) return;
      var cid = entry.canonicalId || entry.id;
      if (!cid || seen[cid]) return;
      seen[cid] = true;
      results.push(entry);
    });
    if (!results.length) return '<div class="empty dash-empty">검색 결과가 없습니다.</div>';
    return results.slice(0, 12).map(function (entry) {
      var cid = entry.canonicalId || entry.id;
      var canon = findCanonicalEntry(index, cid) || entry;
      var active = productsLayer ? productsLayer.getActiveOrigin(canon) : null;
      var options = (canon.originOptions || []);
      return '<button type="button" class="showcard-result' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' +
        '<span class="showcard-result-name">' + esc(canon.canonicalName || canon.name) + '</span>' +
        '<span class="showcard-result-meta">' + esc(canon.category || '미분류') + ' · ' + esc(productsLayer ? productsLayer.formatPrice(canon.price) : '') +
          (canon.orderName && canon.orderName !== (canon.canonicalName || canon.name) ? ' · 약칭 ' + esc(canon.orderName) : '') +
          (options.length > 1 ? ' · 원산지 버전 ' + options.length + '개' : '') +
          (active && options.length > 1 ? ' · ' + esc(active.shortLabel || active.label) : '') +
        '</span>' +
      '</button>';
    }).join('');
  }

  function previewHtml(opts) {
    var o = opts || {};
    if (o.loading) return '<div class="empty dash-empty">제품 목록을 불러오는 중입니다…</div>';
    if (o.error) return '<div class="empty dash-empty">' + esc(o.error) + '</div>';
    var pv = o.preview;
    if (!pv) {
      return '<div class="showcard-empty">' +
        '<span class="badge badge-muted">미리보기</span>' +
        '<h3>제품을 선택하면 카드가 나타납니다</h3>' +
        '<p class="hint">이름표(원라벨) 문구와 쇼카드용 텍스트(제품명 · 가격 · 알레르기 · 원산지)를 미리 확인하고 복사할 수 있습니다.</p>' +
      '</div>';
    }
    var cid = pv.canonicalId || pv.id || '';
    var options = pv.originOptions || [];
    var pills = pv.hasOptions
      ? options.map(function (opt) {
          var isActive = opt.key === pv.originOptionKey;
          return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
            ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
            ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(opt.key) + '"' +
            ' title="' + esc(opt.diffSummary || opt.label || '') + '">' +
            esc(opt.shortLabel || opt.label || '') +
          '</button>';
        }).join('')
      : '';

    var originBox = pv.hasOptions
      ? '<div class="showcard-origin-box">' +
          '<span class="origin-preview-cap">원산지 버전 선택 <small>(' + (pv.originRealtime ? '실시간 동기화 · 전 기기 공유' : '원산지 관리 화면과 실시간 공유') + ')</small></span>' +
          '<div class="origin-pills" role="radiogroup" aria-label="' + esc(pv.title) + ' 원산지 버전 선택">' + pills + '</div>' +
          '<p class="origin-active-line">' +
            '<span class="origin-active-cap">현재 선택</span>' +
            '<strong class="origin-active-label">' + esc(pv.originLabel || pv.originShortLabel) + '</strong>' +
            (pv.originIsExplicit ? '<span class="badge badge-warn">' + (pv.originRealtime ? '관리자 선택' : '이 기기 선택') + '</span>' : '<span class="badge badge-muted">기본값</span>') +
          '</p>' +
          (pv.originRealtime ? '<p class="hint" data-showcard-origin-sync>' + ((productsLayer && productsLayer.canManageOriginSelection && productsLayer.canManageOriginSelection()) ? '선택하면 실시간으로 전 기기(원산지·쇼카드)에 반영됩니다.' : '원산지 선택 변경은 관리자만 저장할 수 있습니다. (읽기 전용)') + '</p>' : '') +
        '</div>'
      : '';

    return '<header class="card-head showcard-preview-head">' +
        '<div>' +
          '<span class="eyebrow">' + (pv.hasOptions ? 'MULTI ORIGIN' : 'PRODUCT MASTER') + '</span>' +
          '<h3>' + esc(pv.title) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(pv.categoryText) + '</span>' +
            (pv.abbrText ? '<span class="badge badge-abbr" title="발주표 · 생산일지 약칭">약칭 · ' + esc(pv.abbrText) + '</span>' : '') +
            '<span class="origin-price">' + esc(pv.priceText) + '</span>' +
            (pv.active ? '' : '<span class="badge badge-muted">중단 제품</span>') +
          '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-action="clear-pick">선택 해제</button>' +
      '</header>' +
      originBox +
      '<div class="showcard-cards">' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">이름표(원라벨) 출력 미리보기</span>' +
            '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">이름표 문구 복사</button>' +
          '</div>' +
          '<pre class="origin-label-text">' + esc(pv.labelText) + '</pre>' +
          '<p class="origin-origins-line">원산지 · ' + esc(pv.originText) + '</p>' +
        '</div>' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">쇼카드 · POP 미리보기</span>' +
            '<button type="button" class="btn btn-sm btn-primary" data-action="copy-showcard" data-canonical-id="' + esc(cid) + '">쇼카드 문구 복사</button>' +
          '</div>' +
          '<div class="showcard-pop-preview">' +
            '<strong class="pop-name">' + esc(pv.title) + '</strong>' +
            '<span class="pop-price">' + esc(pv.priceText) + '</span>' +
            '<dl class="pop-meta">' +
              '<div><dt>알레르기</dt><dd>' + esc(pv.allergensText) + '</dd></div>' +
              '<div><dt>원산지</dt><dd>' + esc(pv.originText) + (pv.originLabel ? ' <span class="badge badge-accent">' + esc(pv.originLabel) + '</span>' : '') + '</dd></div>' +
              '<div><dt>지점</dt><dd>' + esc(pv.storesText) + '</dd></div>' +
            '</dl>' +
          '</div>' +
          '<pre class="origin-label-text showcard-text-preview" data-showcard-text>' + esc(buildShowcardText(pv)) + '</pre>' +
        '</div>' +
      '</div>' +
      showcardIngSectionHtml(pv);
  }

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('복사 실패'));
      } catch (e) {
        reject(e);
      }
    });
  }

  function notifyOriginChange() {
    try {
      if (typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new window.CustomEvent('hare-ws-origin-change'));
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 탭 1 · 점포 신청 검색 결과 ---------------- */
  function reqSearchResultsHtml(o) {
    var opts = o || {};
    var index = opts.index;
    var q = String(opts.search || '').trim();
    var selectedId = opts.selectedId || '';
    var storeId = opts.storeId || '';
    if (!index) return '';
    if (!q) {
      return '<p class="hint sc-req-hint">고객 판매명 · 약칭 · 카테고리로 검색하세요. (예: 우유마들렌, 마들렌, 초코)</p>';
    }
    var raw = productsLayer ? productsLayer.searchProducts(index, q, { limit: 24 }) : [];
    var seen = {};
    var out = [];
    raw.forEach(function (r) {
      var entry = r && r.entry;
      if (!entry) return;
      var cid = entry.canonicalId || entry.id;
      if (!cid || seen[cid]) return;
      seen[cid] = true;
      out.push(findCanonicalEntry(index, cid) || entry);
    });
    if (!out.length) return '<div class="empty dash-empty">검색 결과가 없습니다.</div>';
    return out.slice(0, 12).map(function (entry) {
      var cid = entry.canonicalId || entry.id;
      var basePrice = Number(entry.price) || 0;
      var price = resolveStorePrice(entry, storeId);
      var storePriceNote = (storeId && price > 0 && price !== basePrice) ? ' (점포별 금액)' : '';
      var opts2 = (entry.originOptions || []);
      var name = entry.canonicalName || entry.name || '';
      return '<button type="button" class="showcard-result' + (selectedId === cid ? ' is-active' : '') + '" data-action="req-pick" data-canonical-id="' + esc(cid) + '">' +
        '<span class="showcard-result-name">' + esc(name) + '</span>' +
        '<span class="showcard-result-meta">' + esc(entry.category || '미분류') + ' · ' + esc(productsLayer ? productsLayer.formatPrice(price) : '') + esc(storePriceNote) +
          (entry.orderName && entry.orderName !== name ? ' · 약칭 ' + esc(entry.orderName) : '') +
          (opts2.length > 1 ? ' · 원산지 버전 ' + opts2.length + '개' : '') +
        '</span>' +
      '</button>';
    }).join('');
  }

  /* ---------------- 뷰 ---------------- */
  function mount(container) {
    var state = {
      index: null,
      loading: true,
      error: '',
      tab: 'request',
      /* 탭 3 · 미리보기 / 원산지 */
      search: '',
      selectedId: readSelectedId(),
      manualIngId: '',
      /* 탭 1 · 점포 신청 */
      req: { storeId: '', productId: '', size: 'std', season: 'basic', showOrigin: true, qty: 1, search: '' },
      editingId: '',
      /* 탭 2 · A4 출력함 */
      a4: { size: 'std', status: 'pending', storeId: '' },
      /* 신청함 (shared/catalog/showcardRequests 실시간 읽기 + 이 기기 저장 fallback) */
      requests: { live: false, ready: false, error: '', remote: {}, local: readLocalRequestsMap(), unsub: null }
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">SHOWCARD · POP</span>' +
          '<h2>쇼카드 및 POP 스튜디오</h2>' +
          '<p>점포에서 제품 이름표(쇼카드)를 신청하면 같은 사이즈끼리 A4 한 장에 자동 배치되어 인쇄 · PDF로 출력됩니다. 원산지 표시와 시즌 디자인을 고르고 실시간 미리보기로 확인하세요.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<a class="link-quiet" href="#/origin">원산지 관리 →</a>' +
          '<a class="btn btn-sm btn-ghost" href="' + esc(SHOWCARD_URL) + '" target="_blank" rel="noopener noreferrer">기존 쇼카드 열기 ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="tabs showcard-tabs" role="tablist" aria-label="쇼카드 스튜디오 탭">' +
        '<button type="button" class="auth-tab is-active" role="tab" data-sc-tab="request" aria-selected="true">점포 신청</button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="a4" aria-selected="false">A4 출력함 <span class="sc-tab-count" id="sc-tab-count-a4">(0)</span></button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="preview" aria-selected="false">미리보기 · 원산지</button>' +
      '</div>' +

      /* ---------- 탭 1 · 점포 신청 ---------- */
      '<section class="sc-panel" data-sc-panel="request" role="tabpanel">' +
        '<div class="sc-request-layout">' +
          '<section class="card sc-request-form">' +
            '<div id="sc-req-editing"></div>' +
            '<div class="sc-step">' +
              '<div class="sc-step-head"><span class="sc-step-no">1</span><h3>점포 선택</h3><p class="hint">점포별 별도 금액이 있으면 자동 우선 적용됩니다.</p></div>' +
              '<div id="sc-store-chips" class="sc-chip-row"></div>' +
            '</div>' +
            '<div class="sc-step">' +
              '<div class="sc-step-head"><span class="sc-step-no">2</span><h3>제품 검색</h3><p class="hint">고객 판매명 · 약칭 · 카테고리로 찾습니다.</p></div>' +
              '<label class="search-box showcard-search-box"><span class="sr-only">제품 검색</span>' +
                '<input type="search" class="search-input" data-sc-req-search placeholder="예: 우유마들렌, 초코, 마들렌" autocomplete="off">' +
              '</label>' +
              '<div id="sc-req-results" class="sc-req-results"></div>' +
              '<div id="sc-req-selected" class="sc-req-selected"></div>' +
            '</div>' +
            '<div class="sc-step">' +
              '<div class="sc-step-head"><span class="sc-step-no">3</span><h3>사이즈 · 옵션 · 수량</h3></div>' +
              '<div class="sc-opt-label">사이즈</div>' +
              '<div id="sc-size-btns" class="sc-seg"></div>' +
              '<div class="sc-opt-label">디자인</div>' +
              '<div id="sc-season-btns" class="sc-seg"></div>' +
              '<div class="sc-opt-row">' +
                '<label class="sc-switch"><input type="checkbox" data-sc-origin-toggle checked><span>원산지 표시</span></label>' +
                '<div class="sc-qty">' +
                  '<span class="sc-opt-label sc-qty-label">수량</span>' +
                  '<button type="button" class="sc-qty-btn" data-action="req-qty-down" aria-label="수량 줄이기">−</button>' +
                  '<input type="number" class="sc-qty-input" min="1" max="' + MAX_QTY + '" step="1" data-sc-qty value="1" aria-label="수량">' +
                  '<button type="button" class="sc-qty-btn" data-action="req-qty-up" aria-label="수량 늘리기">+</button>' +
                  '<span class="hint">장 (1~' + MAX_QTY + ')</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div id="sc-req-submit" class="sc-req-submit"></div>' +
          '</section>' +
          '<section class="card sc-request-preview">' +
            '<header class="card-head">' +
              '<div>' +
                '<span class="eyebrow">LIVE PREVIEW</span>' +
                '<h3>실시간 쇼카드 미리보기</h3>' +
                '<p class="hint" id="sc-req-preview-meta"></p>' +
              '</div>' +
            '</header>' +
            '<div id="sc-req-card-preview" class="sc-card-stage"></div>' +
            '<div id="sc-req-a4-info" class="sc-a4-info"></div>' +
          '</section>' +
        '</div>' +
      '</section>' +

      /* ---------- 탭 2 · A4 출력함 ---------- */
      '<section class="sc-panel" data-sc-panel="a4" role="tabpanel" hidden>' +
        '<div class="card sc-a4-toolbar">' +
          '<div class="sc-a4-row">' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">사이즈별 묶음</span>' +
              '<div id="sc-a4-size-tabs" class="sc-seg"></div>' +
            '</div>' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">상태</span>' +
              '<div id="sc-a4-status-filter" class="sc-chip-row"></div>' +
            '</div>' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">점포</span>' +
              '<select id="sc-a4-store" data-sc-a4-store class="sc-select"></select>' +
            '</div>' +
          '</div>' +
          '<div class="sc-a4-row sc-a4-actions">' +
            '<span id="sc-a4-summary" class="sc-a4-summary"></span>' +
            '<div class="sc-a4-btns">' +
              '<button type="button" class="btn btn-sm" data-action="a4-complete-all" id="sc-a4-complete-btn">전체 완료 처리</button>' +
              '<button type="button" class="btn btn-primary" data-action="a4-print" id="sc-a4-print-btn">A4 인쇄 / PDF</button>' +
            '</div>' +
          '</div>' +
          '<p id="sc-a4-sync-note" class="hint sc-a4-sync-note"></p>' +
        '</div>' +
        '<div class="sc-a4-layout">' +
          '<section class="card sc-a4-preview-card">' +
            '<header class="card-head">' +
              '<div>' +
                '<span class="eyebrow">A4 AUTO LAYOUT</span>' +
                '<h3>A4 자동 배치 시트</h3>' +
                '<p class="hint" id="sc-a4-page-info"></p>' +
              '</div>' +
              '<span class="badge badge-muted">210 × 297mm · 점선 = 재단선</span>' +
            '</header>' +
            '<div id="sc-a4-sheets" class="sc-a4-sheets"></div>' +
          '</section>' +
          '<section class="card sc-a4-list-card">' +
            '<header class="card-head">' +
              '<div>' +
                '<h3>신청 목록</h3>' +
                '<p class="hint" id="sc-a4-list-info"></p>' +
              '</div>' +
            '</header>' +
            '<div id="sc-a4-list" class="sc-a4-list"></div>' +
          '</section>' +
        '</div>' +
      '</section>' +

      /* ---------- 탭 3 · 미리보기 · 원산지 (root-v7 유지) ---------- */
      '<section class="sc-panel" data-sc-panel="preview" role="tabpanel" hidden>' +
        '<div class="showcard-layout">' +
          '<section class="card showcard-picker">' +
            '<header class="card-head">' +
              '<div>' +
                '<h3>제품 검색</h3>' +
                '<p class="hint">제품명 · 분류 · 원산지로 검색합니다.</p>' +
              '</div>' +
            '</header>' +
            '<label class="search-box showcard-search-box"><span class="sr-only">제품 검색</span>' +
              '<input type="search" class="search-input" data-showcard-search placeholder="예: 우유마들렌, 딸기잼" value="" autocomplete="off">' +
            '</label>' +
            '<div id="showcard-results" class="showcard-results"></div>' +
          '</section>' +
          '<section class="card showcard-preview" id="showcard-preview" aria-live="polite"></section>' +
        '</div>' +
      '</section>';

    var resultsHost = container.querySelector('#showcard-results');
    var previewHost = container.querySelector('#showcard-preview');
    var reqSearchInput = container.querySelector('[data-sc-req-search]');
    var reqChipsHost = container.querySelector('#sc-store-chips');
    var reqResultsHost = container.querySelector('#sc-req-results');
    var reqSelectedHost = container.querySelector('#sc-req-selected');
    var reqSizeHost = container.querySelector('#sc-size-btns');
    var reqSeasonHost = container.querySelector('#sc-season-btns');
    var reqQtyInput = container.querySelector('[data-sc-qty]');
    var reqOriginInput = container.querySelector('[data-sc-origin-toggle]');
    var reqPreviewHost = container.querySelector('#sc-req-card-preview');
    var reqMetaHost = container.querySelector('#sc-req-preview-meta');
    var reqA4InfoHost = container.querySelector('#sc-req-a4-info');
    var reqSubmitHost = container.querySelector('#sc-req-submit');
    var reqEditingHost = container.querySelector('#sc-req-editing');
    var a4SizeTabsHost = container.querySelector('#sc-a4-size-tabs');
    var a4StatusHost = container.querySelector('#sc-a4-status-filter');
    var a4StoreSel = container.querySelector('#sc-a4-store');
    var a4SummaryHost = container.querySelector('#sc-a4-summary');
    var a4SyncNoteHost = container.querySelector('#sc-a4-sync-note');
    var a4SheetsHost = container.querySelector('#sc-a4-sheets');
    var a4ListHost = container.querySelector('#sc-a4-list');
    var a4PageInfoHost = container.querySelector('#sc-a4-page-info');
    var a4ListInfoHost = container.querySelector('#sc-a4-list-info');
    var a4PrintBtn = container.querySelector('#sc-a4-print-btn');
    var a4CompleteBtn = container.querySelector('#sc-a4-complete-btn');
    var tabCountHost = container.querySelector('#sc-tab-count-a4');
    var a4StoreBuilt = false;

    /* ---------------- 신청함 상태 · 저장 ---------------- */
    function firebaseAvailable() {
      var st = WS.store;
      return !!(st && st.db && typeof st.ref === 'function' && typeof st.onValue === 'function' && typeof st.set === 'function');
    }

    /* 관리자(isRoot 또는 active admin)만 shared/catalog/showcardRequests 에 저장할 수 있습니다. */
    function canWriteRealtime() {
      if (!firebaseAvailable()) return false;
      if (state.requests.error) return false;
      return !!(productsLayer && typeof productsLayer.canManageOriginSelection === 'function' && productsLayer.canManageOriginSelection());
    }

    function mergedRequests() {
      var out = {};
      Object.keys(state.requests.remote || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.requests.remote[k], { _source: 'remote' });
      });
      Object.keys(state.requests.local || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.requests.local[k], { _source: 'local' });
      });
      return Object.keys(out).map(function (k) { return out[k]; });
    }

    function findMergedRequest(id) {
      var list = mergedRequests();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }

    function setLocalMap(map) {
      writeLocalRequestsMap(map);
      state.requests.local = map;
    }

    function saveRequest(rec) {
      if (canWriteRealtime()) {
        var path = REQUESTS_PATH + '/' + rec.id;
        return Promise.resolve(WS.store.set(path, rec)).then(function () {
          state.requests.remote[rec.id] = rec;
          /* 관리자가 저장하면 같은 id의 이 기기 사본은 제거해 이중 표시를 막습니다. */
          var local = readLocalRequestsMap();
          if (local[rec.id]) { delete local[rec.id]; setLocalMap(local); }
          renderRequests();
          return rec;
        });
      }
      var map = readLocalRequestsMap();
      map[rec.id] = rec;
      setLocalMap(map);
      renderRequests();
      return Promise.resolve(rec);
    }

    function removeRequest(id) {
      var rec = findMergedRequest(id);
      if (!rec) return Promise.resolve();
      var local = readLocalRequestsMap();
      var inLocal = !!local[id];
      var inRemote = rec._source === 'remote';
      if (inRemote && !canWriteRealtime()) {
        util.toast('관리자가 저장한 신청은 관리자 로그인 시 삭제할 수 있습니다.', 'error');
        return Promise.resolve();
      }
      var jobs = [];
      if (inRemote && canWriteRealtime()) {
        jobs.push(Promise.resolve(WS.store.set(REQUESTS_PATH + '/' + id, null)).then(function () {
          delete state.requests.remote[id];
        }));
      }
      if (inLocal) {
        delete local[id];
        setLocalMap(local);
      }
      return Promise.all(jobs).then(function () {
        renderRequests();
        util.toast('신청을 삭제했습니다.');
      });
    }

    function syncNoteHtml() {
      var rq = state.requests;
      if (rq.live && !rq.error) {
        if (canWriteRealtime()) {
          return '<span class="sc-sync-on">● 실시간 동기화</span> — 관리자 로그인: 신청함이 shared/catalog/showcardRequests에 저장되어 전 기기에 실시간 반영됩니다.';
        }
        return '<span class="sc-sync-on">● 실시간 동기화 (읽기)</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. 지금 신청한 내역은 이 기기에 저장되고, 관리자가 저장한 신청함은 실시간으로 표시됩니다.';
      }
      if (rq.ready && rq.error) {
        return '<span class="sc-sync-off">● 실시간 연결 없음</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. (' + esc(rq.error) + ')';
      }
      return '<span class="sc-sync-off">● 이 기기 저장</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간.';
    }

    /* ---------------- 탭 3 · 미리보기 · 원산지 (root-v7) ---------------- */
    function currentEntry() {
      return findCanonicalEntry(state.index, state.selectedId);
    }

    function renderResults() {
      if (!resultsHost || state.loading || state.error) return;
      resultsHost.innerHTML = searchResultsHtml({
        index: state.index,
        search: state.search,
        selectedId: state.selectedId
      });
    }

    function renderPreview() {
      if (!previewHost) return;
      var entry = currentEntry();
      if (!entry && state.selectedId) {
        state.selectedId = '';
        writeSelectedId('');
      }
      previewHost.innerHTML = previewHtml({
        loading: state.loading,
        error: state.error,
        preview: entry ? buildPreviewModel(entry, state.manualIngId) : null
      });
    }

    /* ---------------- 탭 1 · 점포 신청 ---------------- */
    function reqCardModel() {
      if (state.loading || state.error) return null;
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) return null;
      return buildCardModel(entry, {
        storeId: state.req.storeId,
        size: state.req.size,
        season: state.req.season,
        showOrigin: state.req.showOrigin,
        qty: state.req.qty
      });
    }

    function renderReqChips() {
      if (!reqChipsHost) return;
      var html = '<button type="button" class="chip-btn' + (state.req.storeId === '' ? ' is-active' : '') + '" data-action="req-store" data-store-id="">전체</button>';
      html += storeList().map(function (s) {
        return '<button type="button" class="chip-btn' + (state.req.storeId === s.id ? ' is-active' : '') + '" data-action="req-store" data-store-id="' + esc(s.id) + '" title="' + esc(s.name) + '">' + esc(s.short) + '</button>';
      }).join('');
      reqChipsHost.innerHTML = html;
    }

    function renderReqResults() {
      if (!reqResultsHost) return;
      if (state.loading || state.error) {
        reqResultsHost.innerHTML = previewHtml({ loading: state.loading, error: state.error, preview: null });
        return;
      }
      reqResultsHost.innerHTML = reqSearchResultsHtml({
        index: state.index,
        search: state.req.search,
        selectedId: state.req.productId,
        storeId: state.req.storeId
      });
    }

    function renderReqSelected() {
      if (!reqSelectedHost) return;
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        if (state.req.productId) state.req.productId = '';
        reqSelectedHost.innerHTML = '<p class="hint sc-req-hint">아직 선택된 제품이 없습니다.</p>';
        return;
      }
      var base = Number(entry.price) || 0;
      var price = resolveStorePrice(entry, state.req.storeId);
      var note = (state.req.storeId && price > 0 && price !== base) ? ' <span class="badge badge-warn">점포별 금액 적용</span>' : '';
      reqSelectedHost.innerHTML =
        '<div class="sc-req-selected-box">' +
          '<div>' +
            '<span class="origin-preview-cap">선택한 제품</span>' +
            '<strong class="sc-req-selected-name">' + esc(entry.canonicalName || entry.name) + '</strong>' +
            '<p class="origin-meta"><span class="badge badge-muted">' + esc(entry.category || '미분류') + '</span>' +
              '<span class="origin-price">' + esc(productsLayer ? productsLayer.formatPrice(price) : '') + '</span>' + note +
            '</p>' +
          '</div>' +
        '</div>';
    }

    function renderReqOptions() {
      if (reqSizeHost) {
        reqSizeHost.innerHTML = SIZE_KEYS.map(function (k) {
          var s = SIZES[k];
          return '<button type="button" class="sc-seg-btn' + (state.req.size === k ? ' is-active' : '') + '" data-action="req-size" data-size="' + k + '">' +
            esc(s.label) + ' <small>' + esc(s.dims) + '</small></button>';
        }).join('');
      }
      if (reqSeasonHost) {
        reqSeasonHost.innerHTML = SEASON_KEYS.map(function (k) {
          var s = SEASONS[k];
          return '<button type="button" class="sc-seg-btn' + (state.req.season === k ? ' is-active' : '') + '" data-action="req-season" data-season="' + k + '">' + esc(s.label) + '</button>';
        }).join('');
      }
      if (reqQtyInput && reqQtyInput.value !== undefined && String(reqQtyInput.value) !== String(state.req.qty)) {
        reqQtyInput.value = String(state.req.qty);
      }
      if (reqOriginInput && reqOriginInput.checked !== undefined) reqOriginInput.checked = state.req.showOrigin !== false;
    }

    function pendingCountForSize(sizeKey, storeId) {
      return mergedRequests().filter(function (r) {
        return r.status === 'pending' && r.size === sizeKey && (!storeId || r.storeId === storeId);
      }).length;
    }

    function renderReqPreview() {
      if (!reqPreviewHost) return;
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        if (state.req.productId) state.req.productId = '';
        reqPreviewHost.innerHTML = '<div class="sc-card-stage-empty"><span class="badge badge-muted">실시간 미리보기</span>' +
          '<p class="hint">점포와 제품을 선택하면 실제 크기 쇼카드가 여기에 나타납니다.</p></div>';
        if (reqMetaHost) reqMetaHost.textContent = '실제 크기(90×60mm · 85×48mm · 60×60mm) 그대로 미리 보여줍니다.';
        if (reqA4InfoHost) reqA4InfoHost.innerHTML = '';
        renderReqSubmitState();
        return;
      }
      var card = reqCardModel();
      reqPreviewHost.innerHTML = '<div class="sc-card-stage-card">' + cardHtml(card) + '</div>';
      var size = SIZES[card.size];
      var pages = Math.ceil(card.qty / size.perPage);
      if (reqMetaHost) {
        reqMetaHost.textContent = card.storeName + ' · ' + size.label + ' ' + size.dims + ' · ' + SEASONS[card.season].label +
          ' · 원산지 표시 ' + (card.showOrigin ? 'ON' : 'OFF') + ' · ' + card.qty + '장';
      }
      if (reqA4InfoHost) {
        var pendingSame = pendingCountForSize(card.size, state.req.storeId);
        reqA4InfoHost.innerHTML =
          '<div class="sc-a4-info-row"><strong>' + card.qty + '장 → A4 ' + pages + '장</strong>' +
            '<span class="hint">1장에 ' + size.perPage + '칸 (' + size.cols + '열 × ' + size.rows + '행) · 이 점포·사이즈 대기 ' + pendingSame + '장</span></div>' +
          '<div class="sc-a4-info-row"><span class="hint">가격 ' + esc(card.priceText) + (card.storePriceApplied ? ' <span class="badge badge-warn">점포별 금액 우선 적용</span>' : ' (기본 금액)') + '</span></div>';
      }
      renderReqSubmitState();
    }

    function renderReqEditing() {
      if (!reqEditingHost) return;
      if (!state.editingId) { reqEditingHost.innerHTML = ''; return; }
      var rec = findMergedRequest(state.editingId);
      reqEditingHost.innerHTML = '<div class="sc-editing-banner"><span class="badge badge-warn">수정 중</span> ' +
        esc(rec ? rec.productName : '') + ' 신청을 수정하고 있습니다. <button type="button" class="btn btn-sm btn-ghost" data-action="req-cancel-edit">수정 취소</button></div>';
    }

    function renderReqSubmitState() {
      if (!reqSubmitHost) return;
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      var editing = !!state.editingId;
      reqSubmitHost.innerHTML =
        '<button type="button" class="btn btn-primary sc-submit-btn" data-action="req-submit"' + (entry ? '' : ' disabled') + '>' + (editing ? '수정 저장' : '신청하기') + '</button>' +
        (editing ? '<button type="button" class="btn btn-ghost" data-action="req-cancel-edit">수정 취소</button>' : '') +
        '<p class="hint sc-submit-hint">' + (entry ? '신청하면 [A4 출력함]에 추가되고 같은 사이즈끼리 A4 한 장에 자동 배치됩니다.' : '제품을 선택하면 신청할 수 있습니다.') + '</p>';
    }

    function renderRequestPanel() {
      renderReqChips();
      renderReqResults();
      renderReqSelected();
      renderReqOptions();
      renderReqPreview();
      renderReqEditing();
    }

    /* ---------------- 탭 2 · A4 출력함 ---------------- */
    function filteredA4Requests() {
      return mergedRequests().filter(function (r) {
        if (r.size !== state.a4.size) return false;
        if (state.a4.status !== 'all' && r.status !== state.a4.status) return false;
        if (state.a4.storeId && r.storeId !== state.a4.storeId) return false;
        return true;
      }).sort(compareRequestsAsc);
    }

    function renderA4Toolbar() {
      if (a4SizeTabsHost) {
        a4SizeTabsHost.innerHTML = SIZE_KEYS.map(function (k) {
          var s = SIZES[k];
          var pending = pendingCountForSize(k, state.a4.storeId);
          return '<button type="button" class="sc-seg-btn' + (state.a4.size === k ? ' is-active' : '') + '" data-action="a4-size" data-size="' + k + '">' +
            esc(s.label) + ' <small>' + esc(s.dims) + ' · ' + s.perPage + '장/장</small>' +
            (pending ? ' <span class="sc-seg-count">' + pending + '</span>' : '') + '</button>';
        }).join('');
      }
      if (a4StatusHost) {
        var statuses = [{ key: 'pending', label: '대기' }, { key: 'printed', label: '완료' }, { key: 'all', label: '전체' }];
        var all = mergedRequests().filter(function (r) { return r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId); });
        a4StatusHost.innerHTML = statuses.map(function (st) {
          var n = st.key === 'all' ? all.length : all.filter(function (r) { return r.status === st.key; }).length;
          return '<button type="button" class="chip-btn' + (state.a4.status === st.key ? ' is-active' : '') + '" data-action="a4-status" data-status="' + st.key + '">' +
            esc(st.label) + ' <span class="chip-count">' + n + '</span></button>';
        }).join('');
      }
      if (a4StoreSel && a4StoreSel.innerHTML !== undefined && !a4StoreBuilt) {
        a4StoreSel.innerHTML = '<option value="">전체 점포</option>' + storeList().map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
        }).join('');
        a4StoreBuilt = true;
      }
      if (a4StoreSel && a4StoreSel.value !== undefined) a4StoreSel.value = state.a4.storeId || '';
    }

    function reqRowHtml(r) {
      var size = SIZES[r.size] || SIZES.std;
      var season = SEASONS[r.season] || SEASONS.basic;
      return '<div class="sc-req-row' + (r.status === 'printed' ? ' is-printed' : '') + '" data-req-row="' + esc(r.id) + '">' +
          '<div class="sc-req-main">' +
            '<strong class="sc-req-name">' + esc(r.productName) + '</strong>' +
            '<div class="sc-req-tags">' +
              '<span class="badge badge-muted">' + esc(size.label + ' ' + size.dims) + '</span>' +
              '<span class="badge badge-muted">' + esc(season.label) + '</span>' +
              (r.showOrigin ? '' : '<span class="badge badge-muted">원산지 OFF</span>') +
              '<span class="badge ' + (r.status === 'printed' ? 'badge-accent' : 'badge-warn') + '">' + (r.status === 'printed' ? '출력 완료' : '대기') + '</span>' +
              '<span class="badge badge-muted">' + (r._source === 'remote' ? '실시간' : '이 기기') + '</span>' +
            '</div>' +
            '<span class="hint sc-req-sub">' + esc(storeLabel(r.storeId)) + ' · 수량 ' + r.qty + '장 · ' + esc(r.priceText) +
              (r.originText ? ' · ' + esc(r.originText) : '') + '</span>' +
          '</div>' +
          '<div class="sc-req-actions">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="req-edit" data-req-id="' + esc(r.id) + '">수정</button>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="req-toggle" data-req-id="' + esc(r.id) + '">' + (r.status === 'printed' ? '대기로' : '완료') + '</button>' +
            '<button type="button" class="btn btn-sm btn-ghost sc-req-del" data-action="req-delete" data-req-id="' + esc(r.id) + '">삭제</button>' +
          '</div>' +
        '</div>';
    }

    function renderRequests() {
      var all = mergedRequests();
      var pendingAll = all.filter(function (r) { return r.status === 'pending'; }).length;
      if (tabCountHost) tabCountHost.textContent = '(' + pendingAll + ')';

      renderA4Toolbar();

      var list = filteredA4Requests();
      var cards = expandCards(list, state.a4.size);
      var size = SIZES[state.a4.size];
      var pages = paginateCards(cards, state.a4.size);

      if (a4SheetsHost) {
        if (pages.length) {
          a4SheetsHost.innerHTML = '<div class="sc-a4-sheet-viewport">' + buildSheetsHtml(cards, state.a4.size) + '</div>';
        } else {
          a4SheetsHost.innerHTML = '<div class="sc-a4-empty"><span class="badge badge-muted">A4 시트</span>' +
            '<p class="hint">' + esc(size.label + ' ' + size.dims) + ' 묶음에 출력할 신청 카드가 없습니다. [점포 신청] 탭에서 쇼카드를 신청해 보세요.</p></div>';
        }
      }
      if (a4ListHost) {
        a4ListHost.innerHTML = list.length
          ? list.slice().sort(compareRequestsDesc).map(reqRowHtml).join('')
          : '<div class="empty dash-empty">조건에 맞는 신청이 없습니다.</div>';
      }
      if (a4SummaryHost) {
        a4SummaryHost.innerHTML = '<strong>' + cards.length + '장 → A4 ' + pages.length + '장</strong>' +
          '<span class="hint">1장에 ' + size.perPage + '칸 (' + size.cols + '열 × ' + size.rows + '행) · 대기 ' + pendingAll + '건</span>';
      }
      if (a4PageInfoHost) {
        a4PageInfoHost.textContent = cards.length
          ? '페이지당 ' + size.perPage + '장 (' + size.cols + '열 × ' + size.rows + '행) · 총 ' + pages.length + '페이지' + (pages.length ? ' · ' + pages[0].length + '장/' + size.perPage + '칸' : '')
          : '신청한 카드가 생기면 같은 사이즈끼리 A4 한 장에 자동으로 배치됩니다.';
      }
      if (a4ListInfoHost) {
        a4ListInfoHost.textContent = '표시 ' + list.length + '건 · 사이즈별 묶음 [' + size.label + ' ' + size.dims + ']';
      }
      if (a4SyncNoteHost) a4SyncNoteHost.innerHTML = syncNoteHtml();
      if (a4PrintBtn && a4PrintBtn.disabled !== undefined) a4PrintBtn.disabled = !cards.length;
      var pendingInFilter = all.filter(function (r) {
        return r.status === 'pending' && r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId);
      }).length;
      if (a4CompleteBtn && a4CompleteBtn.disabled !== undefined) a4CompleteBtn.disabled = !pendingInFilter;
    }

    function buildPrintRoot() {
      var root = null;
      try { root = document.getElementById('showcard-print-root'); } catch (e) { root = null; }
      if (!root) {
        root = document.createElement('div');
        root.id = 'showcard-print-root';
        document.body.appendChild(root);
      }
      var list = filteredA4Requests();
      var cards = expandCards(list, state.a4.size);
      root.innerHTML = buildSheetsHtml(cards, state.a4.size);
      return cards.length > 0;
    }

    function beforePrint() {
      if (state.tab !== 'a4') return;
      if (!buildPrintRoot()) return;
      if (document.body && document.body.classList) document.body.classList.add('showcard-print-mode');
    }

    function afterPrint() {
      if (document.body && document.body.classList) document.body.classList.remove('showcard-print-mode');
    }

    function printA4() {
      if (state.tab !== 'a4') setTab('a4');
      if (!buildPrintRoot()) {
        util.toast('인쇄할 카드가 없습니다. 먼저 쇼카드를 신청해 주세요.', 'error');
        return;
      }
      if (document.body && document.body.classList) document.body.classList.add('showcard-print-mode');
      try {
        window.print();
      } catch (e) {
        afterPrint();
        util.toast('인쇄 창을 열지 못했습니다.', 'error');
        return;
      }
      setTimeout(afterPrint, 1200);
    }

    function setTab(tab) {
      if (['request', 'a4', 'preview'].indexOf(tab) < 0) tab = 'request';
      state.tab = tab;
      var tabs = container.querySelectorAll ? container.querySelectorAll('[data-sc-tab]') : [];
      for (var i = 0; i < tabs.length; i++) {
        var on = tabs[i].getAttribute('data-sc-tab') === tab;
        if (tabs[i].classList) tabs[i].classList.toggle('is-active', on);
        tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
      var panels = container.querySelectorAll ? container.querySelectorAll('[data-sc-panel]') : [];
      for (var j = 0; j < panels.length; j++) {
        panels[j].hidden = panels[j].getAttribute('data-sc-panel') !== tab;
      }
      if (tab === 'a4') renderRequests();
    }

    /* ---------------- 신청 · 수정 · 완료 · 삭제 ---------------- */
    function submitRequest() {
      if (state.loading || state.error) return;
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        util.toast('먼저 제품을 검색해 선택해 주세요.', 'error');
        return;
      }
      var model = buildCardModel(entry, {
        storeId: state.req.storeId,
        size: state.req.size,
        season: state.req.season,
        showOrigin: state.req.showOrigin,
        qty: state.req.qty
      });
      var existing = state.editingId ? findMergedRequest(state.editingId) : null;
      var acc = account();
      var rec = {
        id: state.editingId || newRequestId(),
        storeId: model.storeId,
        productId: model.productId,
        productName: model.productName,
        priceText: model.priceText,
        originText: model.originText,
        allergensText: model.allergensText,
        description: model.description,
        size: model.size,
        season: model.season,
        showOrigin: model.showOrigin,
        qty: model.qty,
        status: existing ? existing.status : 'pending',
        createdAt: existing ? existing.createdAt : new Date().toISOString(),
        createdBy: existing ? existing.createdBy : (acc ? (acc.id || acc.displayName || acc.name || acc.uid || '') : '비로그인')
      };
      var wasEditing = !!state.editingId;
      saveRequest(rec).then(function () {
        util.toast(wasEditing ? '신청을 수정했습니다.' : '쇼카드를 신청했습니다. [A4 출력함]에서 A4로 인쇄하세요.');
        state.editingId = '';
        state.req.qty = 1;
        renderReqOptions();
        renderReqEditing();
        renderReqPreview();
      }).catch(function (err) {
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        util.toast('신청을 저장하지 못했습니다. ' + msg, 'error');
      });
    }

    function startEditRequest(id) {
      var rec = findMergedRequest(id);
      if (!rec) return;
      state.editingId = id;
      state.req.storeId = rec.storeId || '';
      state.req.productId = rec.productId || '';
      state.req.size = rec.size || 'std';
      state.req.season = rec.season || 'basic';
      state.req.showOrigin = rec.showOrigin !== false;
      state.req.qty = rec.qty || 1;
      state.req.search = rec.productName || '';
      if (reqSearchInput) reqSearchInput.value = state.req.search;
      setTab('request');
      renderRequestPanel();
    }

    function toggleRequestStatus(id) {
      var rec = findMergedRequest(id);
      if (!rec) return;
      if (rec._source === 'remote' && !canWriteRealtime()) {
        util.toast('관리자가 저장한 신청은 관리자 로그인 시 변경할 수 있습니다.', 'error');
        return;
      }
      var next = {};
      for (var k in rec) { if (Object.prototype.hasOwnProperty.call(rec, k) && k !== '_source') next[k] = rec[k]; }
      next.status = rec.status === 'printed' ? 'pending' : 'printed';
      saveRequest(next).then(function () {
        util.toast(next.status === 'printed' ? '출력 완료로 표시했습니다.' : '대기로 되돌렸습니다.');
      }).catch(function (err) {
        util.toast('상태를 변경하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function completeAllPending() {
      var targets = mergedRequests().filter(function (r) {
        return r.status === 'pending' && r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId);
      });
      if (!targets.length) return;
      var blocked = 0;
      var jobs = [];
      targets.forEach(function (rec) {
        if (rec._source === 'remote' && !canWriteRealtime()) { blocked++; return; }
        var next = {};
        for (var k in rec) { if (Object.prototype.hasOwnProperty.call(rec, k) && k !== '_source') next[k] = rec[k]; }
        next.status = 'printed';
        jobs.push(saveRequest(next));
      });
      Promise.all(jobs).then(function () {
        var done = targets.length - blocked;
        if (done > 0) util.toast(done + '건을 출력 완료로 처리했습니다.');
        if (blocked > 0) util.toast(blocked + '건은 관리자가 저장한 신청이라 관리자 로그인 시 변경할 수 있습니다.', 'error');
      });
    }

    /* ---------------- 이벤트 ---------------- */
    function handleClick(e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-sc-tab]') : null;
      if (tabBtn && container.contains(tabBtn)) {
        setTab(tabBtn.getAttribute('data-sc-tab'));
        return;
      }
      var actionBtn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!actionBtn || !container.contains(actionBtn)) return;
      var action = actionBtn.getAttribute('data-action');
      var cid = actionBtn.getAttribute('data-canonical-id') || state.selectedId;
      var reqId = actionBtn.getAttribute('data-req-id');

      /* 탭 1 · 점포 신청 */
      if (action === 'req-store') {
        state.req.storeId = actionBtn.getAttribute('data-store-id') || '';
        renderReqChips();
        renderReqResults();
        renderReqSelected();
        renderReqPreview();
        return;
      }
      if (action === 'req-pick') {
        state.req.productId = actionBtn.getAttribute('data-canonical-id') || '';
        renderReqResults();
        renderReqSelected();
        renderReqPreview();
        return;
      }
      if (action === 'req-size') {
        var sz = actionBtn.getAttribute('data-size');
        if (SIZES[sz]) state.req.size = sz;
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-season') {
        var sn = actionBtn.getAttribute('data-season');
        if (SEASONS[sn]) state.req.season = sn;
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-qty-up' || action === 'req-qty-down') {
        state.req.qty = clampQty((state.req.qty || 1) + (action === 'req-qty-up' ? 1 : -1));
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-submit') {
        submitRequest();
        return;
      }
      if (action === 'req-cancel-edit') {
        state.editingId = '';
        renderReqEditing();
        renderReqSubmitState();
        return;
      }

      /* 탭 2 · A4 출력함 */
      if (action === 'a4-size') {
        var asz = actionBtn.getAttribute('data-size');
        if (SIZES[asz]) state.a4.size = asz;
        renderRequests();
        return;
      }
      if (action === 'a4-status') {
        state.a4.status = actionBtn.getAttribute('data-status') || 'pending';
        renderRequests();
        return;
      }
      if (action === 'a4-print') { printA4(); return; }
      if (action === 'a4-complete-all') { completeAllPending(); return; }
      if (action === 'req-edit') { startEditRequest(reqId); return; }
      if (action === 'req-toggle') { toggleRequestStatus(reqId); return; }
      if (action === 'req-delete') { removeRequest(reqId); return; }

      /* 탭 3 · 미리보기 · 원산지 (root-v7) */
      if (action === 'pick') {
        pickProduct(cid);
        return;
      }
      if (action === 'clear-pick') {
        pickProduct('');
        return;
      }
      if (action === 'showcard-ing-view' || action === 'copy-ing-origin') {
        var ingId = actionBtn.getAttribute('data-ing-id');
        var ing = (WS.ingredients && WS.ingredients.getById) ? WS.ingredients.getById(ingId) : null;
        if (!ing) return;
        if (action === 'showcard-ing-view') {
          if (ing.labelImageDataUrl && WS.ingredients.openLightbox) {
            WS.ingredients.openLightbox(ing.labelImageDataUrl, WS.ingredients.displayTitle(ing) + (ing.productName ? ' · ' + ing.productName : ''));
          }
          return;
        }
        var phrase = WS.ingredients.displayTitle ? WS.ingredients.displayTitle(ing) : (ing.ingredientName || '');
        copyToClipboard(phrase).then(function () {
          util.toast('원산지 문구를 복사했습니다. ' + phrase);
        }).catch(function () {
          util.toast('원산지 문구를 복사하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'select-origin') {
        var optionKey = actionBtn.getAttribute('data-option-key');
        if (!cid || !optionKey || !productsLayer) return;
        if (productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()) {
          if (!productsLayer.canManageOriginSelection()) {
            util.toast('원산지 선택은 관리자만 변경할 수 있습니다. (읽기 전용)', 'error');
            return;
          }
          productsLayer.saveOriginSelection(cid, optionKey).then(function () {
            var entryR = findCanonicalEntry(state.index, cid);
            var activeR = entryR ? productsLayer.getActiveOrigin(entryR) : null;
            if (activeR) util.toast((activeR.displayName || '') + ' → ' + activeR.label + ' 선택 (실시간 동기화 — 전 기기 반영)');
            renderAll();
          }).catch(function (err) {
            var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
            util.toast('원산지 선택을 저장하지 못했습니다. ' + msg, 'error');
            renderAll();
          });
          return;
        }
        productsLayer.setOriginSelection(cid, optionKey);
        notifyOriginChange();
        var entry = findCanonicalEntry(state.index, cid);
        var active = entry ? productsLayer.getActiveOrigin(entry) : null;
        if (active) util.toast((active.displayName || '') + ' → ' + active.label + ' 선택 (이 기기 미리보기)');
        renderAll();
        return;
      }
      if (action === 'copy-label' || action === 'copy-showcard') {
        var entry2 = findCanonicalEntry(state.index, cid);
        if (!entry2) return;
        var pv = buildPreviewModel(entry2);
        var text = action === 'copy-showcard' ? buildShowcardText(pv) : pv.labelText;
        copyToClipboard(text).then(function () {
          util.toast(action === 'copy-showcard' ? '쇼카드 문구를 복사했습니다.' : '이름표 문구를 복사했습니다.');
        }).catch(function () {
          util.toast('문구를 복사하지 못했습니다.', 'error');
        });
      }
    }

    function pickProduct(cid) {
      if (cid !== state.selectedId) state.manualIngId = '';
      state.selectedId = cid || '';
      writeSelectedId(state.selectedId);
      renderResults();
      renderPreview();
      if (previewHost && previewHost.scrollIntoView) {
        try { previewHost.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-showcard-search]')) {
        state.search = t.value || '';
        renderResults();
        return;
      }
      if (t.matches('[data-sc-req-search]')) {
        state.req.search = t.value || '';
        renderReqResults();
        return;
      }
      if (t.matches('[data-sc-qty]')) {
        var v = Number(t.value);
        if (isFinite(v) && v >= 1 && v <= MAX_QTY) {
          state.req.qty = Math.round(v);
          renderReqPreview();
        }
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-showcard-ing-select]')) {
        state.manualIngId = t.value || '';
        renderPreview();
        return;
      }
      if (t.matches('[data-sc-origin-toggle]')) {
        state.req.showOrigin = !!t.checked;
        renderReqPreview();
        return;
      }
      if (t.matches('[data-sc-qty]')) {
        state.req.qty = clampQty(t.value);
        if (t.value !== undefined) t.value = String(state.req.qty);
        renderReqPreview();
        return;
      }
      if (t.matches('[data-sc-a4-store]')) {
        state.a4.storeId = t.value || '';
        renderRequests();
      }
    }

    function onStorage(e) {
      if (e && e.key && e.key !== (productsLayer && productsLayer.ORIGIN_SELECTION_KEY) && e.key !== REQUESTS_KEY) return;
      if (e && e.key === REQUESTS_KEY) {
        state.requests.local = readLocalRequestsMap();
        renderRequests();
        return;
      }
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
    }

    function onOriginChange() {
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
      renderRequestPanel();
    }

    function renderAll() {
      if (state.loading || state.error) {
        if (resultsHost) resultsHost.innerHTML = '';
        if (previewHost) previewHost.innerHTML = previewHtml({ loading: state.loading, error: state.error, preview: null });
        renderRequestPanel();
        renderRequests();
        return;
      }
      renderResults();
      renderPreview();
      renderRequestPanel();
      renderRequests();
    }

    /* ---------------- 실시간 구독 ---------------- */
    var offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.loading = false;
      state.error = '';
      renderAll();
    }, function (err) {
      state.loading = false;
      state.error = '제품·원산지 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      renderAll();
    });

    /* 신청함 실시간 읽기 — shared/catalog 는 읽기 공개(200). 쓰기는 관리자만(비로그인/직원은 이 기기 저장). */
    var offRequests = null;
    if (firebaseAvailable()) {
      try {
        offRequests = store.onValue(REQUESTS_PATH, function (raw) {
          state.requests.remote = normalizeRequestsMap(raw);
          state.requests.live = true;
          state.requests.ready = true;
          state.requests.error = '';
          renderRequests();
        }, function (err) {
          state.requests.live = false;
          state.requests.ready = true;
          state.requests.error = err && err.message ? err.message : '권한 없음';
          renderRequests();
        });
      } catch (e) {
        state.requests.live = false;
        state.requests.ready = true;
        state.requests.error = e && e.message ? e.message : '연결 오류';
      }
    }

    var offOriginSync = (productsLayer && productsLayer.subscribeOriginSelection)
      ? productsLayer.subscribeOriginSelection(function () { if (!state.loading && !state.error) renderAll(); })
      : null;
    var offIngredients = (WS.ingredients && WS.ingredients.subscribe)
      ? WS.ingredients.subscribe(function () { if (!state.loading && !state.error) { renderPreview(); } })
      : null;
    var offAuth = (WS.auth && WS.auth.subscribe) ? WS.auth.subscribe(function () { renderAll(); }) : null;

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('hare-ws-origin-change', onOriginChange);
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    renderRequestPanel();
    renderRequests();
    renderAll();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offRequests) { try { offRequests(); } catch (e) { /* ignore */ } }
      if (offOriginSync) { try { offOriginSync(); } catch (e) { /* ignore */ } }
      if (offIngredients) { try { offIngredients(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hare-ws-origin-change', onOriginChange);
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      try {
        var pr = document.getElementById('showcard-print-root');
        if (pr && pr.parentNode) pr.parentNode.removeChild(pr);
      } catch (e) { /* ignore */ }
      if (document.body && document.body.classList) document.body.classList.remove('showcard-print-mode');
    };
  }

  WS.views.showcard = {
    mount: mount,
    helpers: {
      SELECTED_KEY: SELECTED_KEY,
      REQUESTS_KEY: REQUESTS_KEY,
      REQUESTS_PATH: REQUESTS_PATH,
      SHOWCARD_URL: SHOWCARD_URL,
      MAX_QTY: MAX_QTY,
      SIZES: SIZES,
      SIZE_KEYS: SIZE_KEYS,
      SEASONS: SEASONS,
      SEASON_KEYS: SEASON_KEYS,
      A4: A4,
      CARD_POS: CARD_POS,
      FIELD_WIDTH: FIELD_WIDTH,
      buildPreviewModel: buildPreviewModel,
      buildShowcardText: buildShowcardText,
      showcardIngItemHtml: showcardIngItemHtml,
      showcardIngSectionHtml: showcardIngSectionHtml,
      searchResultsHtml: searchResultsHtml,
      previewHtml: previewHtml,
      /* root-v8 */
      clampQty: clampQty,
      parsePriceNumber: parsePriceNumber,
      formatCardPrice: formatCardPrice,
      resolveStorePrice: resolveStorePrice,
      formatCardAllergens: formatCardAllergens,
      formatCardOrigin: formatCardOrigin,
      buildCardModel: buildCardModel,
      recordToCard: recordToCard,
      frameSvgHtml: frameSvgHtml,
      cardHtml: cardHtml,
      expandCards: expandCards,
      paginateCards: paginateCards,
      buildSheetsHtml: buildSheetsHtml,
      reqSearchResultsHtml: reqSearchResultsHtml,
      normalizeRequest: normalizeRequest,
      normalizeRequestsMap: normalizeRequestsMap,
      readLocalRequestsMap: readLocalRequestsMap,
      writeLocalRequestsMap: writeLocalRequestsMap
    }
  };
})();
