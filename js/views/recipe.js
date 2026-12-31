/*
 * 배합표 — 제품별 배합 재료 · 단가 · 원가 계산 (운영 포털 배합표 규칙 이관)
 * ------------------------------------------------------------
 * main 브랜치 index.html 의 배합표(recipePage · updateRecipeTotals · save-recipe) 규칙을 그대로 계승합니다.
 *
 *  - 데이터 경로(운영과 동일 스키마): hareharePortal/shared/catalog → products[{key}] 의
 *      · 배합표      : [{ name, qty, unit, unitPrice, cost }]   ← 재료 행 (name = 제품 구분명)
 *      · 배합표설정  : { 생산량, 오버헤드, 목표마진 }          ← 기본 12개 / 15% / 30%
 *      · recipeUpdatedAt : ISO 시각
 *      · updatedAt       : ISO 시각 (main 의 updateProduct 와 동일하게 함께 갱신)
 *    ※ 별도 recipes/master 테이블은 운영 DB 규칙에 없습니다(읽기 401). 기존처럼 제품 레코드에 붙여 저장합니다.
 *
 *  - 단위 환산(main 과 동일): g .001 · kg 1 · ml .001 · L 1 · 개 1 · tbsp .015 · tsp .005 · 꼬집 .001
 *      금액 = 사용량 × 환산계수 × 단가(원/kg·L·개, 1단위당)
 *      재료비 = 행 금액 합계
 *      오버헤드 = 재료비 × 오버헤드% / 100
 *      총 원가 = 재료비 + 오버헤드
 *      개당 원가 = 총 원가 ÷ 생산량
 *      개당 권장 판매가 = 개당 원가 ÷ (1 − 목표마진% / 100)  → 100원 단위 반올림 (표시: ₩ 1,400)
 *      생산량 전체 권장가 = 개당 권장 판매가 × 생산량
 *
 *  - DB 쓰기: shared/catalog 는 규칙상 .write: true(계정 제한 없음)이므로,
 *    main 처럼 로그인 없이 저장되지 않고 v2 에서는 관리자(hare01=isRoot 또는 승인된 role==='admin' && active)
 *    로그인 상태에서만 저장 버튼을 허용합니다. 저장 시 제품 레코드 전체를 덮어쓰지 않고
 *    바뀐 필드만 multi-path update 합니다. (규칙 자체는 변경하지 않음)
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

  /* ---------- 1) 규칙 상수 · 순수 계산 함수 (DOM 없이 동작 — QuickJS 테스트 가능) ---------- */

  var UNITS = ['g', 'kg', 'ml', 'L', '개', 'tbsp', 'tsp', '꼬집'];
  var UNIT_FACTORS = { g: 0.001, kg: 1, ml: 0.001, L: 1, '개': 1, tbsp: 0.015, tsp: 0.005, '꼬집': 0.001 };
  var DEFAULT_SETTINGS = { 생산량: 12, 오버헤드: 15, 목표마진: 30 };
  var BOARD_PAGE_SIZE = 60;

  /* 설정 항목 ? 도움말 팝오버 문구 (에디터의 오버헤드·목표 마진 라벨 옆 아이콘) */
  var SETTING_HELP = {
    '오버헤드': '재료비 외에 가스·전기·인건비·포장재 등 간접비를 더하는 비율이에요. 기본값 15% (예: 재료비 10,000원 × 15% = 1,500원 추가).',
    '목표마진': '총 원가를 기준으로 판매가에 남기고 싶은 이익 비율이에요. 기본값 30% (권장 판매가 = 개당 원가 ÷ (1 − 마진율), 100원 단위 반올림).'
  };
  var SETTING_HELP_IDS = { '오버헤드': 'overhead', '목표마진': 'margin' };

  var rowSeq = 0;
  function nextRowId() { rowSeq += 1; return rowSeq; }

  function toNum(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback || 0;
    var n = Number(value);
    return isFinite(n) ? n : (fallback || 0);
  }

  function unitFactor(unit) {
    return Object.prototype.hasOwnProperty.call(UNIT_FACTORS, unit) ? UNIT_FACTORS[unit] : 1;
  }

  function formatNumber(value) {
    var n = Math.round(toNum(value, 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(value) { return formatNumber(value) + '원'; }

  /* 수량 표시: 소수(예: 0.2kg)는 유지하고 천 단위 쉼표만 넣습니다. */
  function formatQty(value) {
    var n = Math.round(toNum(value, 0) * 100) / 100;
    var parts = String(n).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  /* main: '₩ ' + (Math.round(recommended/100)*100).toLocaleString('ko-KR') */
  function formatFinalWon(value) {
    var n = Math.round(toNum(value, 0) / 100) * 100;
    return '₩ ' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function roundQty(value) {
    var n = toNum(value, 0);
    return Math.round(n * 100) / 100;
  }

  function calcRowCost(row) {
    var r = row || {};
    var qty = toNum(r.qty, 0);
    var price = toNum(r.unitPrice, 0);
    return qty * unitFactor(r.unit || 'g') * price;
  }

  /* 저장된 배합표설정이 없으면 main 화면 기본값(12 / 15 / 30)을 씁니다. */
  function settingsWithDefaults(raw) {
    var s = raw || {};
    var out = {};
    out['생산량'] = s['생산량'] !== undefined && s['생산량'] !== null && isFinite(Number(s['생산량'])) && Number(s['생산량']) > 0
      ? Math.max(1, Number(s['생산량'])) : DEFAULT_SETTINGS['생산량'];
    out['오버헤드'] = s['오버헤드'] !== undefined && s['오버헤드'] !== null && isFinite(Number(s['오버헤드']))
      ? Math.max(0, Math.min(100, Number(s['오버헤드']))) : DEFAULT_SETTINGS['오버헤드'];
    out['목표마진'] = s['목표마진'] !== undefined && s['목표마진'] !== null && isFinite(Number(s['목표마진']))
      ? Math.max(0, Math.min(95, Number(s['목표마진']))) : DEFAULT_SETTINGS['목표마진'];
    return out;
  }

  /* main save-recipe 의 클램핑 그대로: 생산량 max(1, n||1) · 오버헤드 0~100 · 목표마진 0~95 */
  function clampSettings(raw) {
    var s = raw || {};
    var y = Number(s['생산량']);
    var o = Number(s['오버헤드']);
    var m = Number(s['목표마진']);
    return {
      '생산량': Math.max(1, isFinite(y) ? y : 1),
      '오버헤드': Math.max(0, Math.min(100, isFinite(o) ? o : 0)),
      '목표마진': Math.max(0, Math.min(95, isFinite(m) ? m : 0))
    };
  }

  function computeSummary(rows, settings) {
    var list = Array.isArray(rows) ? rows : [];
    var rawTotal = 0;
    for (var i = 0; i < list.length; i++) rawTotal += calcRowCost(list[i]);
    var s = clampSettings(settings || {});
    var yieldCount = Math.max(1, s['생산량']);
    var overhead = s['오버헤드'];
    var margin = s['목표마진'];
    var overheadCost = rawTotal * overhead / 100;
    var total = rawTotal + overheadCost;
    var perUnit = total / yieldCount;
    var recommended = margin < 100 ? perUnit / (1 - margin / 100) : 0;
    var finalPrice = Math.round(recommended / 100) * 100;
    return {
      rawTotal: rawTotal,
      overheadCost: overheadCost,
      total: total,
      yieldCount: yieldCount,
      perUnit: perUnit,
      recommended: recommended,
      recommendedTotal: recommended * yieldCount,
      finalPrice: finalPrice,
      overhead: overhead,
      margin: margin
    };
  }

  function recipeRowsOf(product) {
    var raw = product && Array.isArray(product['배합표']) ? product['배합표'] : [];
    return raw.filter(function (r) { return r && String(r.name || '').trim(); });
  }

  function hasRecipe(product) { return recipeRowsOf(product).length > 0; }

  function recipeSettingsOf(product) {
    return settingsWithDefaults(product && product['배합표설정']);
  }

  /* main recipeDefaults: 저장된 행이 있으면 그대로, 없으면 빈 행 1개(g, 0, 0) */
  function recipeDefaults(product) {
    var saved = recipeRowsOf(product);
    if (saved.length) {
      return saved.map(function (r) {
        return {
          name: String(r.name || ''),
          qty: toNum(r.qty, 0),
          unit: UNITS.indexOf(r.unit) >= 0 ? r.unit : 'g',
          unitPrice: toNum(r.unitPrice, 0),
          _rowId: nextRowId()
        };
      });
    }
    return [{ name: '', qty: 0, unit: 'g', unitPrice: 0, _rowId: nextRowId() }];
  }

  function rawProductList(rawCatalog) {
    var raw = rawCatalog && rawCatalog.products;
    if (Array.isArray(raw)) return raw.filter(function (p) { return p && typeof p === 'object'; });
    if (raw && typeof raw === 'object') {
      return Object.keys(raw).map(function (k) { return raw[k]; }).filter(function (p) { return p && typeof p === 'object'; });
    }
    return [];
  }

  /* 배합표 게시판 목록: 이름 있는 재료 행이 1개 이상인 제품. main 과 같이 분류 → 제품명 순 */
  function savedRecipesFrom(products) {
    var list = Array.isArray(products) ? products : rawProductList(products);
    return list.filter(hasRecipe).slice().sort(function (a, b) {
      var d = String(a.category || '').localeCompare(String(b.category || ''), 'ko');
      if (d) return d;
      return String(a.name || '').localeCompare(String(b.name || ''), 'ko');
    });
  }

  /* main ingredientNames(): 저장된 모든 배합표의 제품 구분명(재료명) 목록 — 원라벨 구분 선택에 공유 */
  function ingredientNamesFrom(products) {
    var list = Array.isArray(products) ? products : rawProductList(products);
    var seen = {};
    var out = [];
    list.forEach(function (p) {
      var rows = p && Array.isArray(p['배합표']) ? p['배합표'] : [];
      rows.forEach(function (r) {
        var name = String(r && r.name || '').trim();
        if (name && !seen[name]) { seen[name] = true; out.push(name); }
      });
    });
    out.sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    return out;
  }

  /* raw catalog 의 products 배열/객체에서 제품 id → 실제 저장 키(배열 인덱스 등) */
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
   * 저장 payload (main save-recipe · catalogWrite 와 같은 스키마):
   *   products/{key}/배합표          = [{ name, qty, unit, unitPrice, cost }]
   *   products/{key}/배합표설정      = { 생산량, 오버헤드, 목표마진 }
   *   products/{key}/recipeUpdatedAt = ISO
   *   products/{key}/updatedAt       = ISO
   * 제품 레코드 전체를 덮어쓰지 않고 바뀐 필드만 multi-path update 합니다.
   */
  function buildRecipePatch(rawCatalog, productId, rows, settings, nowIso) {
    var keys = productKeyMap(rawCatalog);
    var key = keys[productId];
    if (key === undefined || key === null) throw new Error('제품 마스터에서 제품을 찾을 수 없습니다.');
    var cleanRows = (Array.isArray(rows) ? rows : []).map(function (r) {
      var unit = String(r && r.unit || 'g');
      return {
        name: String(r && r.name || '').trim(),
        qty: Math.max(0, toNum(r && r.qty, 0)),
        unit: UNITS.indexOf(unit) >= 0 ? unit : 'g',
        unitPrice: Math.max(0, toNum(r && r.unitPrice, 0))
      };
    }).filter(function (r) { return r.name; });
    if (!cleanRows.length) throw new Error('제품 구분명을 한 개 이상 입력해주세요.');
    var savedRows = cleanRows.map(function (r) {
      return { name: r.name, qty: r.qty, unit: r.unit, unitPrice: r.unitPrice, cost: Math.round(calcRowCost(r)) };
    });
    var s = clampSettings(settings);
    var stamp = nowIso || new Date().toISOString();
    var prefix = 'products/' + key + '/';
    var patch = {};
    patch[prefix + '배합표'] = savedRows;
    patch[prefix + '배합표설정'] = { '생산량': s['생산량'], '오버헤드': s['오버헤드'], '목표마진': s['목표마진'] };
    patch[prefix + 'recipeUpdatedAt'] = stamp;
    patch[prefix + 'updatedAt'] = stamp;
    return {
      patch: patch,
      key: key,
      rows: savedRows,
      settings: s,
      paths: Object.keys(patch)
    };
  }

  /* 배율 환산: 재료 사용량(qty)만 같은 배율로 곱합니다. 단가는 그대로. */
  function scaleRecipeRows(rows, factor) {
    var f = Number(factor);
    if (!isFinite(f) || f <= 0) return Array.isArray(rows) ? rows.slice() : [];
    return (Array.isArray(rows) ? rows : []).map(function (r) {
      return {
        name: r.name,
        qty: roundQty(toNum(r.qty, 0) * f),
        unit: r.unit,
        unitPrice: r.unitPrice,
        _rowId: r._rowId
      };
    });
  }

  /* 저장 전 초안을 내보내기 할 때 main 스키마 모양의 제품 객체로 감쌉니다. */
  function draftExportProduct(product, rows, settings) {
    var p = product || {};
    var clean = (Array.isArray(rows) ? rows : []).map(function (r) {
      var unit = String(r && r.unit || 'g');
      return {
        name: String(r && r.name || '').trim(),
        qty: Math.max(0, toNum(r && r.qty, 0)),
        unit: UNITS.indexOf(unit) >= 0 ? unit : 'g',
        unitPrice: Math.max(0, toNum(r && r.unitPrice, 0))
      };
    }).filter(function (r) { return r.name; }).map(function (r) {
      return { name: r.name, qty: r.qty, unit: r.unit, unitPrice: r.unitPrice, cost: Math.round(calcRowCost(r)) };
    });
    return {
      id: p.id || '',
      name: p.name || '',
      labelName: p.labelName || p.name || '',
      category: p.category || '',
      price: toNum(p.price, 0),
      allergens: p.allergens || '',
      origins: Array.isArray(p.origins) ? p.origins.slice() : [],
      orderName: p.orderName || '',
      productionName: p.productionName || '',
      '배합표': clean,
      '배합표설정': clampSettings(settings),
      recipeUpdatedAt: ''
    };
  }

  /* 저장/계산용 요약 데이터 */
  function recipeSummaryFor(product) {
    return computeSummary(recipeRowsOf(product), recipeSettingsOf(product));
  }

  function recipeDisplayDate(value) {
    if (!value) return '';
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      return String(value).slice(0, 10);
    }
  }

  /* 배합표 등록·수정·저장 권한: v2 발주표 품목관리와 같은 기준(로그인 + 승인된 관리자) */
  function canEditRecipe(account) {
    if (!account || account.active !== true) return false;
    return account.isRoot === true || account.role === 'admin';
  }

  /* 제품 마스터 검색(단일 제품 마스터 js/products.js) → 대표 제품 기준 중복 제거 */
  function pickerResults(index, query, limit) {
    if (!index) return [];
    var max = Number(limit) > 0 ? Number(limit) : 10;
    var q = String(query || '').trim();
    var out = [];
    var seen = {};
    function pushEntry(entry) {
      if (!entry) return;
      var rep = index.byId && index.byId[entry.canonicalId || entry.id] ? index.byId[entry.canonicalId || entry.id] : entry;
      var id = rep.id;
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push(rep);
    }
    if (q) {
      var found = productsLayer ? productsLayer.searchProducts(index, q, { limit: max * 2 }) : [];
      found.forEach(function (f) { if (out.length < max) pushEntry(f.entry); });
    } else {
      var source = (index.canonicalProducts || []).filter(function (e) { return e.active !== false; });
      source.slice().sort(function (a, b) {
        var d = String(a.category || '').localeCompare(String(b.category || ''), 'ko');
        if (d) return d;
        return String(a.canonicalName || a.name || '').localeCompare(String(b.canonicalName || b.name || ''), 'ko');
      }).forEach(function (e) { if (out.length < max) pushEntry(e); });
    }
    return out;
  }

  function filterRecipes(products, query) {
    var list = Array.isArray(products) ? products : rawProductList(products);
    var saved = savedRecipesFrom(list);
    var q = String(query || '').trim().toLowerCase();
    if (!q) return saved;
    return saved.filter(function (p) {
      var rows = recipeRowsOf(p);
      var hay = [
        p.name || '', p.labelName || '', p.category || '', p.id || '',
        p.allergens || '', Array.isArray(p.origins) ? p.origins.join(' ') : '',
        p.orderName || '', p.productionName || '',
        rows.map(function (r) { return r.name || ''; }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function abbrLabelsOf(entry) {
    if (!entry) return [];
    var name = String(entry.canonicalName || entry.name || '');
    var labels = [];
    var o = String(entry.orderName || '').trim();
    var pr = String(entry.productionName || '').trim();
    if (o && o !== name && labels.indexOf(o) < 0) labels.push(o);
    if (pr && pr !== name && labels.indexOf(pr) < 0) labels.push(pr);
    return labels;
  }

  function buildRecipeExport(products, opts) {
    var o = opts || {};
    var list = savedRecipesFrom(products);
    if (o.productId) list = list.filter(function (p) { return p.id === o.productId; });
    var recipes = list.map(function (p) {
      var settings = recipeSettingsOf(p);
      var rows = recipeRowsOf(p).map(function (r) {
        var row = { name: String(r.name || ''), qty: toNum(r.qty, 0), unit: String(r.unit || 'g'), unitPrice: toNum(r.unitPrice, 0), cost: Math.round(calcRowCost(r)) };
        return row;
      });
      var sum = computeSummary(rows, settings);
      return {
        productId: p.id || '',
        productName: p.name || '',
        labelName: p.labelName || p.name || '',
        category: p.category || '',
        price: toNum(p.price, 0),
        allergens: p.allergens || '',
        origins: Array.isArray(p.origins) ? p.origins.slice() : [],
        orderName: p.orderName || '',
        productionName: p.productionName || '',
        recipeUpdatedAt: p.recipeUpdatedAt || '',
        settings: settings,
        rows: rows,
        summary: {
          rawTotal: Math.round(sum.rawTotal),
          overheadCost: Math.round(sum.overheadCost),
          total: Math.round(sum.total),
          perUnit: Math.round(sum.perUnit),
          recommendedTotal: Math.round(sum.recommendedTotal),
          finalPrice: sum.finalPrice
        }
      };
    });
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      source: 'hareharePortal/shared/catalog → products[].배합표 · 배합표설정 · recipeUpdatedAt',
      note: '운영(main) 배합표와 같은 스키마입니다. 이 파일은 내보내기 사본이며 운영 DB를 바꾸지 않습니다.',
      unitFactors: UNIT_FACTORS,
      recipes: recipes
    };
  }

  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  var CSV_HEADER = ['제품ID', '제품명', '카테고리', '제품 구분명', '사용량', '단위', '단가(원/kg·L·개)', '금액(원)', '생산량(개)', '오버헤드(%)', '목표마진(%)', '수정일시'];

  function buildRecipeCsv(products, opts) {
    var o = opts || {};
    var list = savedRecipesFrom(products);
    if (o.productId) list = list.filter(function (p) { return p.id === o.productId; });
    var lines = [CSV_HEADER.map(csvCell).join(',')];
    list.forEach(function (p) {
      var settings = recipeSettingsOf(p);
      var rows = recipeRowsOf(p);
      rows.forEach(function (r) {
        lines.push([
          p.id || '', p.name || '', p.category || '', String(r.name || '').trim(),
          toNum(r.qty, 0), r.unit || 'g', toNum(r.unitPrice, 0), Math.round(calcRowCost(r)),
          settings['생산량'], settings['오버헤드'], settings['목표마진'], p.recipeUpdatedAt || ''
        ].map(csvCell).join(','));
      });
    });
    return lines.join('\r\n');
  }

  /* ---------- 2) HTML 조각 (모두 esc() 로 이스케이프 — QuickJS 테스트 가능) ---------- */

  function optionListHtml(selected, list) {
    return (list || UNITS).map(function (u) {
      return '<option value="' + esc(u) + '"' + (u === selected ? ' selected' : '') + '>' + esc(u) + '</option>';
    }).join('');
  }

  function boardRowHtml(product) {
    var p = product || {};
    var rows = recipeRowsOf(p);
    var sum = computeSummary(rows, recipeSettingsOf(p));
    var updated = recipeDisplayDate(p.recipeUpdatedAt || p.updatedAt);
    return '<article class="recipe-board-row" data-recipe-id="' + esc(p.id || '') + '">' +
      '<div class="recipe-board-main">' +
        '<div class="recipe-board-title">' +
          '<strong>' + esc(p.name || '') + '</strong>' +
          '<span class="badge badge-muted">' + esc(p.category || '미분류') + '</span>' +
        '</div>' +
        '<p class="recipe-board-meta">재료 ' + rows.length + '개 · 생산량 ' + formatNumber(sum.yieldCount) + '개 · 개당 원가 ' + formatWon(sum.perUnit) + ' · 개당 권장 ' + formatFinalWon(sum.finalPrice) + '</p>' +
        (updated ? '<p class="recipe-board-sub">' + esc(updated) + ' 수정</p>' : '') +
      '</div>' +
      '<div class="recipe-board-actions">' +
        '<button type="button" class="btn btn-sm" data-action="open-preview" data-id="' + esc(p.id || '') + '" aria-label="' + esc((p.name || '') + ' 배합표 보기') + '">보기</button>' +
        '<button type="button" class="btn btn-sm" data-action="open-edit" data-id="' + esc(p.id || '') + '" aria-label="' + esc((p.name || '') + ' 배합표 편집') + '">편집</button>' +
      '</div>' +
    '</article>';
  }

  function emptyStateHtml(productCount) {
    var count = Number(productCount) || 0;
    return '<div class="recipe-empty" id="recipe-empty">' +
      '<div class="recipe-empty-art" aria-hidden="true">' +
        '<svg viewBox="0 0 64 64" width="54" height="54" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M12 30h40a20 20 0 0 1-40 0Z"/><path d="M8 30h48"/><path d="M26 14c0 4 4 4 4 8s-4 4-4 8"/><path d="M36 12c0 4 4 4 4 8s-4 4-4 8"/>' +
        '</svg>' +
      '</div>' +
      '<h3>아직 등록된 배합표가 없습니다</h3>' +
      '<p>운영 포털의 배합표 규칙(단위 환산 · 오버헤드 · 목표 마진)을 그대로 가져왔습니다.<br>제품을 선택하고 재료와 단가를 입력하면 재료비와 개당 권장 판매가를 바로 계산합니다.</p>' +
      '<div class="recipe-empty-actions">' +
        '<button type="button" class="btn btn-primary" data-action="open-register">＋ 첫 배합표 등록하기</button>' +
      '</div>' +
      '<p class="hint">' + (count > 0 ? ('제품 마스터 ' + formatNumber(count) + '개 제품과 자동으로 연결됩니다. ') : '') + '저장은 관리자 로그인 후 가능합니다.</p>' +
    '</div>';
  }

  function recipeRefHtml(entry, preview) {
    var e = entry || {};
    if (!e.id && !e.canonicalName && !e.name) return '';
    var name = e.canonicalName || e.name || '';
    var pv = preview || null;
    var active = null;
    try { active = productsLayer && productsLayer.getActiveOrigin ? productsLayer.getActiveOrigin(entry) : null; } catch (err) { active = null; }
    var originText = active ? active.originText : (Array.isArray(e.origins) && e.origins.length ? e.origins.join(' / ') : '원산지 미입력');
    var abbrs = abbrLabelsOf(e);
    var priceText = productsLayer && productsLayer.formatPrice ? productsLayer.formatPrice(e.price) : formatWon(e.price);
    var allergens = String(e.allergens || '').trim() || '알레르기 정보 없음';
    var stores = (e.stores && e.stores.length) ? e.stores.join(' · ') : '지정된 지점 없음';
    var originOptions = (active && active.options && active.options.length > 1)
      ? '<div class="recipe-ref-origin-options">' + active.options.map(function (o) {
          return '<span class="badge ' + (active.optionKey === o.key ? 'badge-accent' : 'badge-muted') + '">' + esc(o.shortLabel || o.label || '') + '</span>';
        }).join('') + '</div>' : '';
    return '<div class="recipe-ref-card" data-recipe-ref="' + esc(e.id || '') + '">' +
      '<div class="recipe-ref-head">' +
        '<div>' +
          '<strong class="recipe-ref-name">' + esc(name) + '</strong>' +
          '<div class="recipe-ref-badges">' +
            '<span class="badge badge-muted">' + esc(e.category || '미분류') + '</span>' +
            '<span class="badge badge-accent">' + esc(priceText) + '</span>' +
            (pv && pv.badge ? '<span class="badge badge-ok">' + esc(pv.badge) + '</span>' : '') +
            abbrs.map(function (a) { return '<span class="badge badge-abbr" title="발주표 · 생산일지 약칭">약칭 · ' + esc(a) + '</span>'; }).join('') +
          '</div>' +
        '</div>' +
        '<code class="recipe-ref-id">' + esc(e.id || '') + '</code>' +
      '</div>' +
      '<dl class="recipe-ref-grid">' +
        '<div><dt>원산지</dt><dd>' + esc(originText) + '</dd>' + (originOptions ? '<dd class="recipe-ref-origin-dd">' + originOptions + '</dd>' : '') + '</div>' +
        '<div><dt>알레르기</dt><dd>' + esc(allergens) + '</dd></div>' +
        '<div><dt>약칭</dt><dd>' + esc(abbrs.length ? abbrs.join(' / ') : '약칭 없음') + '</dd></div>' +
        '<div><dt>판매 지점</dt><dd>' + esc(stores) + '</dd></div>' +
      '</dl>' +
    '</div>';
  }

  /* ---------- 재료 · 원산지 라벨 라이브러리(WS.ingredients) 연동 ---------- */

  function ingredientOf(name) {
    var api = WS.ingredients;
    if (!api || !api.findByIngredientName) return null;
    try { return api.findByIngredientName(name); } catch (e) { return null; }
  }

  /* 해당 재료명과 일치하는 라이브러리 재료의 원산지 배지 + 라벨 사진 보기 버튼 */
  function ingredientRowMetaHtml(row) {
    var api = WS.ingredients;
    var ing = ingredientOf(row && row.name);
    if (!ing || !api) return '';
    var label = api.formatOriginLabel(ing.origin);
    var title = api.displayTitle(ing);
    var subParts = [];
    if (ing.productName) subParts.push(ing.productName);
    if (ing.weight) subParts.push(ing.weight);
    return '<span class="ing-row-ing" title="' + esc(title + (subParts.length ? ' · ' + subParts.join(' · ') : '')) + '">' +
        '<span class="badge badge-accent ing-origin-badge">' + esc(label || '원산지') + '</span>' +
        (ing.labelImageDataUrl
          ? '<button type="button" class="btn btn-sm ing-mini-btn" data-action="ing-view" data-ing-id="' + esc(ing.id) + '" aria-label="' + esc(title + ' 라벨 사진 보기') + '">라벨 사진</button>'
          : '') +
      '</span>';
  }

  function ingredientRowToolsHtml(row) {
    var rowId = row && row._rowId;
    return '<div class="recipe-name-tools">' +
        '<button type="button" class="btn btn-sm ing-pick-btn" data-action="pick-ingredient" data-row-id="' + esc(rowId) + '" title="재료·라벨 라이브러리에서 재료명 · 원산지 불러오기">라벨 불러오기</button>' +
        '<span class="ing-row-meta" data-ing-meta="' + esc(rowId) + '">' + ingredientRowMetaHtml(row) + '</span>' +
      '</div>';
  }

  function ingredientPickerItemsHtml(rowId, search) {
    var api = WS.ingredients;
    if (!api) return '';
    var list = api.getList();
    if (!list.length) {
      return '<div class="empty ing-picker-empty">등록된 재료·라벨이 없습니다.<br><a class="btn btn-sm ing-link-to-origin" href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></div>';
    }
    var q = String(search || '').trim().toLowerCase();
    var shown = !q ? list : list.filter(function (ing) {
      var hay = [ing.ingredientName, ing.productName, ing.origin, api.formatOriginLabel(ing.origin), ing.weight,
        ing.ingredients, (ing.allergens || []).join(' '), ing.importer].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!shown.length) return '<div class="empty ing-picker-empty">검색어에 맞는 재료·라벨이 없습니다.</div>';
    return shown.map(function (ing) {
      return api.pickItemHtml(ing, 'data-action="ing-choose" data-row-id="' + esc(rowId) + '"');
    }).join('');
  }

  function ingPickerHtml(state) {
    if (!state || !state.ingPickerRowId) return '';
    var api = WS.ingredients;
    var list = (api && api.getList) ? api.getList() : [];
    var rowId = state.ingPickerRowId;
    var row = null;
    (state.rows || []).some(function (r) {
      if (String(r._rowId) === String(rowId)) { row = r; return true; }
      return false;
    });
    var body;
    if (!list.length) {
      body = '<div class="empty ing-picker-empty">등록된 재료·라벨이 없습니다.<br><a class="btn btn-sm ing-link-to-origin" href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></div>';
    } else {
      body = '<input type="search" class="ing-picker-search" data-ing-picker-search value="' + esc(state.ingPickerSearch || '') + '" placeholder="재료명 · 제품명 · 원산지 검색" aria-label="재료·라벨 검색" autocomplete="off">' +
        '<div class="ing-picker-list" id="recipe-ing-picker-list">' + ingredientPickerItemsHtml(rowId, state.ingPickerSearch) + '</div>';
    }
    return '<div class="ing-picker-backdrop" data-ing-picker-backdrop="1">' +
        '<div class="ing-picker-card" role="dialog" aria-modal="true" aria-label="재료·라벨 라이브러리에서 불러오기">' +
          '<div class="ing-picker-head">' +
            '<div><strong>재료 · 라벨 라이브러리</strong>' +
              '<span class="hint">' + esc((row && row.name) ? ('"' + row.name + '" 행에 재료명 · 원산지를 불러옵니다.') : '재료명과 원산지를 골라 불러옵니다.') + '</span></div>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="ing-picker-close">닫기</button>' +
          '</div>' +
          body +
        '</div>' +
      '</div>';
  }

  function editorRowHtml(row, index) {
    var r = row || {};
    var id = r._rowId;
    var unit = UNITS.indexOf(r.unit) >= 0 ? r.unit : 'g';
    return '<tr class="recipe-row" data-recipe-row="' + esc(id) + '">' +
      '<td data-label="제품 구분명">' +
        '<div class="recipe-name-field">' +
          '<input type="text" data-recipe-field="name" value="' + esc(r.name || '') + '" list="recipe-ingredient-options" placeholder="제품 구분명 / 재료명" aria-label="제품 구분명" maxlength="80" autocomplete="off">' +
          ingredientRowToolsHtml(r) +
        '</div>' +
      '</td>' +
      '<td data-label="사용량"><input type="number" data-recipe-field="qty" value="' + esc(r.qty === 0 || r.qty === undefined || r.qty === null ? '' : r.qty) + '" min="0" step="any" inputmode="decimal" placeholder="0" aria-label="사용량"></td>' +
      '<td data-label="단위"><select data-recipe-field="unit" aria-label="단위">' + optionListHtml(unit) + '</select></td>' +
      '<td data-label="단가 (원/kg·L·개)"><input type="number" data-recipe-field="unitPrice" value="' + esc(r.unitPrice === 0 || r.unitPrice === undefined || r.unitPrice === null ? '' : r.unitPrice) + '" min="0" step="1" inputmode="numeric" placeholder="0" aria-label="단가 (원/kg·L·개)"></td>' +
      '<td class="recipe-cost-cell" data-label="금액" data-recipe-cost="' + esc(id) + '">' + esc(formatWon(calcRowCost(r))) + '</td>' +
      '<td class="recipe-row-del"><button type="button" class="btn btn-sm btn-ghost recipe-del-btn" data-action="remove-row" data-row-id="' + esc(id) + '" aria-label="' + esc((r.name || '재료') + ' 삭제') + '">삭제</button></td>' +
    '</tr>';
  }

  function summaryHtml(sum) {
    var s = sum || computeSummary([], {});
    return '<div class="recipe-summary" id="recipe-summary" aria-label="원가 요약" aria-live="polite">' +
      '<div class="recipe-summary-card"><span>재료비</span><strong data-recipe-summary="raw">' + esc(formatWon(s.rawTotal)) + '</strong></div>' +
      '<div class="recipe-summary-card"><span>오버헤드</span><strong data-recipe-summary="overhead">' + esc(formatWon(s.overheadCost)) + '</strong></div>' +
      '<div class="recipe-summary-card"><span>총 원가</span><strong data-recipe-summary="total">' + esc(formatWon(s.total)) + '</strong></div>' +
      '<div class="recipe-summary-card"><span>개당 원가</span><strong data-recipe-summary="unit">' + esc(formatWon(s.perUnit)) + '</strong></div>' +
      '<div class="recipe-summary-card"><span>생산량 전체 권장가</span><strong data-recipe-summary="price">' + esc(formatWon(s.recommendedTotal)) + '</strong></div>' +
      '<div class="recipe-summary-card recipe-summary-final"><span>개당 권장 판매가</span><strong data-recipe-summary="final">' + esc(formatFinalWon(s.recommended)) + '</strong></div>' +
    '</div>';
  }

  function rulesDetailsHtml() {
    return '<details class="card recipe-rule-card">' +
      '<summary class="recipe-rule-summary">' +
        '<span class="recipe-rule-title">계산 규칙 · 단위 환산</span>' +
        '<span class="recipe-rule-brief">금액 = 사용량 × 환산계수 × 단가 · 개당 권장가 = 개당 원가 ÷ (1 − 목표마진%)</span>' +
      '</summary>' +
      '<div class="recipe-rule-body">' +
        '<p>운영 포털(<code>main</code>)의 배합표 계산식을 그대로 사용합니다. 데이터는 <code>hareharePortal/shared/catalog → products[].배합표 · 배합표설정</code>에 저장되어 기존 포털과 호환됩니다.</p>' +
        '<ul>' +
          '<li><strong>단위 환산</strong> — g · ml = 0.001, kg · L · 개 = 1, tbsp = 0.015, tsp = 0.005, 꼬집 = 0.001 (단가는 1 kg · L · 개 기준 금액)</li>' +
          '<li><strong>재료비</strong> — 각 행 금액(사용량 × 환산계수 × 단가)의 합계</li>' +
          '<li><strong>총 원가</strong> — 재료비 + 재료비 × 오버헤드%</li>' +
          '<li><strong>개당 원가</strong> — 총 원가 ÷ 생산량</li>' +
          '<li><strong>개당 권장 판매가</strong> — 개당 원가 ÷ (1 − 목표마진% ÷ 100), 100원 단위 반올림 · 생산량 전체 권장가 = 개당 권장가 × 생산량</li>' +
          '<li><strong>제품 구분명</strong> — 저장된 배합표의 이름은 원라벨(원산지) 구분 선택 목록에 함께 쓰입니다.</li>' +
        '</ul>' +
      '</div>' +
    '</details>';
  }

  function boardHtml(state) {
    var canEdit = canEditRecipe(auth && auth.getAccount ? auth.getAccount() : null);
    var filtered = filterRecipes(state.rawProducts, state.query);
    var allSaved = savedRecipesFrom(state.rawProducts);
    var visible = filtered.slice(0, state.boardLimit || BOARD_PAGE_SIZE);
    var listHtml;
    if (!state.loading && !state.error && !allSaved.length) {
      listHtml = emptyStateHtml(state.index && state.index.canonicalProducts ? state.index.canonicalProducts.length : 0);
    } else if (!visible.length) {
      listHtml = '<div class="empty">' + (state.query ? '검색어에 맞는 배합표가 없습니다.' : '저장된 배합표가 없습니다.') + '</div>';
    } else {
      listHtml = visible.map(boardRowHtml).join('') +
        (filtered.length > visible.length
          ? '<div class="recipe-more-row"><button type="button" class="btn btn-sm" data-action="board-more">더 보기 (+' + Math.min(BOARD_PAGE_SIZE, filtered.length - visible.length) + ')</button></div>'
          : '');
    }
    var body;
    if (state.loading) body = '<div class="empty">배합표와 제품 마스터를 불러오는 중입니다…</div>';
    else if (state.error) body = '<div class="empty is-error" role="alert">' + esc(state.error) + '</div>';
    else body = listHtml;

    return '<section class="card recipe-board">' +
      '<div class="recipe-toolbar">' +
        '<div class="recipe-toolbar-title"><h3>배합표 게시판</h3><span class="count" id="recipe-count">' + allSaved.length + '건</span></div>' +
        '<div class="recipe-toolbar-actions">' +
          '<label class="recipe-search"><span class="recipe-search-icon" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>' +
          '</span><input type="search" data-recipe-board-search value="' + esc(state.query || '') + '" placeholder="제품명 · 재료 검색" aria-label="배합표 검색" autocomplete="off"></label>' +
          '<button type="button" class="btn btn-sm" data-action="export-json-all"' + (allSaved.length ? '' : ' disabled') + '>전체 JSON</button>' +
          '<button type="button" class="btn btn-sm" data-action="export-csv-all"' + (allSaved.length ? '' : ' disabled') + '>전체 CSV</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="open-register">＋ 배합표 등록</button>' +
        '</div>' +
      '</div>' +
      '<div id="recipe-board-list" class="recipe-board-list">' + body + '</div>' +
      (canEdit ? '' : '<div class="recipe-board-foot">저장(등록·수정)은 관리자 로그인 후 사용할 수 있습니다. 보기·미리보기·내보내기는 누구나 가능합니다.</div>') +
    '</section>';
  }

  function helpIconHtml() {
    return '<svg class="recipe-help-icon" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">' +
      '<circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
      '<path d="M7.7 7.5a2.35 2.35 0 1 1 3.5 2.05c-.8.45-1.2.9-1.2 1.75" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="10" cy="14.15" r=".95" fill="currentColor"/>' +
      '</svg>';
  }

  /* 설정 필드 1개: 라벨 + (도움말이 있으면) ? 아이콘 버튼 + 인라인 팝오버 + 입력 */
  function settingFieldHtml(opts) {
    var o = opts || {};
    var key = o.key || '';
    var helpText = SETTING_HELP[key] || '';
    var helpId = 'recipe-help-' + (SETTING_HELP_IDS[key] || key);
    var open = !!helpText && o.helpOpen === key;
    var labelRow = '<div class="recipe-field-label"><label for="' + esc(o.id) + '">' + esc(o.label || '') + '</label>';
    var popover = '';
    if (helpText) {
      labelRow += '<button type="button" class="recipe-help-btn" data-action="setting-help" data-help="' + esc(key) +
        '" aria-label="' + esc((o.label || key) + ' 설명') + '" aria-expanded="' + (open ? 'true' : 'false') +
        '" aria-controls="' + esc(helpId) + '">' + helpIconHtml() + '</button>';
      popover = '<div class="recipe-help-pop" id="' + esc(helpId) + '" data-recipe-help-pop="' + esc(key) + '" role="note"' +
        (open ? '' : ' hidden') + '>' + esc(helpText) + '</div>';
    }
    labelRow += '</div>';
    return '<div class="field recipe-setting-field' + (helpText ? ' recipe-setting-field--help' : '') + (o.alignEnd ? ' recipe-setting-field--end' : '') + '">' +
      labelRow +
      '<input id="' + esc(o.id) + '" type="number" data-recipe-setting="' + esc(key) + '" value="' + esc(o.value) +
      '" min="' + esc(o.min) + '"' + (o.max !== undefined && o.max !== null ? ' max="' + esc(o.max) + '"' : '') +
      ' step="1" inputmode="numeric">' +
      popover +
      '</div>';
  }

  function editorHtml(state) {
    var account = auth && auth.getAccount ? auth.getAccount() : null;
    var helpOpen = state.helpOpen || '';
    var canEdit = canEditRecipe(account);
    var product = state.productId && state.rawProducts
      ? state.rawProducts.filter(function (p) { return p.id === state.productId; })[0] : null;
    var entry = state.productId && state.index && state.index.byId ? (state.index.byId[state.productId] || null) : null;
    var preview = null;
    if (state.productId && state.index) {
      try {
        var resolved = productsLayer.resolveProduct(state.index, state.productId);
        if (resolved && resolved.found) preview = productsLayer.getPreview(resolved);
      } catch (err) { preview = null; }
    }
    var ingredientOptions = ingredientNamesFrom(state.rawProducts).map(function (n) {
      return '<option value="' + esc(n) + '"></option>';
    }).join('');
    var sum = computeSummary(state.rows, state.settings);
    var title = product && hasRecipe(product) ? '배합표 수정' : '배합표 등록';

    var productSection;
    var pickerQuery = String(state.productQuery || '').trim();
    var pickerOpen = state.pickerOpen === true || pickerQuery !== '';
    var pickerTitle = '제품 연결 · ' + (state.productId ? ((product && product.name) || '연결된 제품') : '선택된 제품 없음');
    var pickerSummary;
    if (state.productId) {
      var pickerCat = (entry && entry.category) || (product && product.category) || '미분류';
      var pickerPriceVal = entry && entry.price !== undefined && entry.price !== null ? entry.price : (product ? product.price : null);
      var pickerPriceText = '';
      if (pickerPriceVal !== null && pickerPriceVal !== undefined) {
        try { pickerPriceText = productsLayer && productsLayer.formatPrice ? productsLayer.formatPrice(pickerPriceVal) : String(pickerPriceVal); }
        catch (errPrice) { pickerPriceText = String(pickerPriceVal); }
      }
      pickerSummary = pickerCat + (pickerPriceText ? ' · ' + pickerPriceText : '');
    } else {
      pickerSummary = '제품명을 검색해 연결하세요 · 가격·원산지·알레르기·약칭을 자동으로 불러옵니다';
    }
    var pickerAccordionHtml =
      '<div class="recipe-picker-accordion' + (pickerOpen ? ' is-open' : '') + '" data-recipe-picker-accordion>' +
        '<button type="button" class="recipe-picker-toggle" data-action="toggle-product-picker" aria-expanded="' + (pickerOpen ? 'true' : 'false') + '" aria-controls="recipe-picker-panel">' +
          '<span class="recipe-picker-toggle-main">' +
            '<span class="recipe-picker-toggle-title" data-recipe-picker-title>' + esc(pickerTitle) + '</span>' +
            '<span class="recipe-picker-toggle-sum" data-recipe-picker-summary>' + esc(pickerSummary) + '</span>' +
          '</span>' +
          '<span class="recipe-picker-toggle-chevron" data-recipe-picker-chevron>' + (pickerOpen ? '접기' : '검색 열기') + ' <span aria-hidden="true">' + (pickerOpen ? '▴' : '▾') + '</span></span>' +
        '</button>' +
        '<div id="recipe-picker-panel" class="recipe-picker-panel" data-recipe-picker-panel' + (pickerOpen ? '' : ' hidden') + '>' +
          '<div class="recipe-picker-search">' +
            '<label class="field recipe-picker-field">제품명 검색' +
              '<input type="search" data-recipe-product-search value="' + esc(state.productQuery || '') + '" placeholder="제품명 또는 약칭 검색 (예: 우유마들렌, 밀봉)" aria-label="제품 마스터 검색" autocomplete="off">' +
            '</label>' +
            '<p class="hint">제품명을 입력하면 가격 · 원산지 · 알레르기 · 약칭을 제품 마스터에서 자동으로 불러옵니다.</p>' +
          '</div>' +
          '<div id="recipe-auto-ref" class="recipe-auto-ref">' + autoRefHtml(state.index, state.productQuery) + '</div>' +
          '<div id="recipe-picker-results" class="recipe-picker-results">' + pickerResultsHtml(state.index, state.productQuery) + '</div>' +
        '</div>' +
      '</div>';
    if (state.productId) {
      productSection =
        '<div class="recipe-selected-head">' +
          '<div class="recipe-selected-label"><span class="badge badge-accent">연결된 제품</span><span class="hint">제품 마스터에서 가격 · 원산지 · 알레르기 · 약칭을 불러왔습니다.</span></div>' +
          '<button type="button" class="btn btn-sm" data-action="clear-product">제품 변경</button>' +
        '</div>' +
        (entry ? recipeRefHtml(entry, preview) : '<div class="empty">선택한 제품을 제품 마스터에서 찾을 수 없습니다. 제품을 다시 선택해 주세요.</div>') +
        pickerAccordionHtml;
    } else {
      productSection = pickerAccordionHtml;
    }

    var rowsHtml = state.rows.length
      ? state.rows.map(editorRowHtml).join('')
      : '<tr class="recipe-row is-empty"><td colspan="6" class="empty">재료가 없습니다. <strong>+ 재료 추가</strong>를 눌러 시작하세요.</td></tr>';
    var ingCount = (WS.ingredients && WS.ingredients.getList) ? WS.ingredients.getList().length : 0;
    var ingEmptyLink = ingCount === 0
      ? '<div class="ing-empty-link" data-ing-empty-link>등록된 재료·라벨이 아직 없습니다. <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></div>'
      : '';

    return '<div class="recipe-editor-head">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="back-to-board">← 목록으로</button>' +
        '<div class="recipe-editor-title"><span class="eyebrow">RECIPE · EDIT</span><h2>' + esc(title) + '</h2></div>' +
      '</div>' +
      (canEdit ? '' :
        '<div class="banner banner-warn recipe-no-print" role="status">' +
          '<span>' + (account ? '지금 계정은 관리자가 아니어서 배합표를 저장할 수 없습니다. 입력 · 미리보기 · 내보내기는 자유롭게 사용할 수 있습니다.' : '지금은 로그인 전입니다. 입력 · 미리보기 · 내보내기는 할 수 있지만 저장은 관리자 로그인 후 가능합니다.') + '</span>' +
          (account ? '' : '<span class="banner-actions"><button type="button" class="btn btn-sm" data-action="open-login">로그인</button></span>') +
        '</div>') +
      '<section class="card recipe-product-card">' +
        '<div class="card-head"><h3>제품 연결</h3></div>' +
        productSection +
      '</section>' +
      '<section class="card recipe-settings-card">' +
        '<div class="recipe-settings-grid">' +
          settingFieldHtml({ key: '생산량', id: 'recipe-setting-yield', label: '생산량 (개)', value: state.settings['생산량'], min: 1, helpOpen: helpOpen }) +
          settingFieldHtml({ key: '오버헤드', id: 'recipe-setting-overhead', label: '오버헤드 (%)', value: state.settings['오버헤드'], min: 0, max: 100, helpOpen: helpOpen }) +
          settingFieldHtml({ key: '목표마진', id: 'recipe-setting-margin', label: '목표 마진 (%)', value: state.settings['목표마진'], min: 0, max: 95, helpOpen: helpOpen, alignEnd: true }) +
        '</div>' +
        '<div class="recipe-scale-row">' +
          '<label class="recipe-scale-field">배율 환산 <span class="recipe-scale-hint">목표 생산량</span>' +
            '<input type="number" data-recipe-scale-input value="' + esc(state.settings['생산량']) + '" min="1" step="1" inputmode="numeric" aria-label="배율 환산 목표 생산량">' +
          '</label>' +
          '<button type="button" class="btn btn-sm" data-action="apply-scale">배율 환산 적용</button>' +
          '<button type="button" class="btn btn-sm" data-action="quick-scale" data-factor="2">×2</button>' +
          '<button type="button" class="btn btn-sm" data-action="quick-scale" data-factor="0.5">÷2</button>' +
          '<span class="hint">생산량을 바꾸면서 재료 사용량을 같은 배율로 환산합니다. (단가 유지)</span>' +
        '</div>' +
      '</section>' +
      '<section class="card recipe-rows-card">' +
        '<div class="card-head recipe-rows-head"><h3>배합 재료</h3><span class="hint">단가는 1 kg · L · 개 기준 금액입니다. 재료명 옆 <strong>라벨 불러오기</strong>로 재료·라벨 라이브러리의 재료명 · 원산지를 채웁니다.</span></div>' +
        '<div class="recipe-table-wrap">' +
          '<table class="data-table recipe-table">' +
            '<thead><tr><th class="col-name">제품 구분명</th><th>사용량</th><th>단위</th><th>단가 (원/kg·L·개)</th><th>금액</th><th><span class="sr-only">삭제</span></th></tr></thead>' +
            '<tbody id="recipe-rows">' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
        '<datalist id="recipe-ingredient-options">' + ingredientOptions + '</datalist>' +
        '<div class="recipe-rows-foot">' +
          '<button type="button" class="btn btn-sm" data-action="add-row">＋ 재료 추가</button>' +
          '<span class="recipe-raw-total">재료비 합계 <strong id="recipe-raw-total">' + esc(formatWon(sum.rawTotal)) + '</strong></span>' +
        '</div>' +
        ingEmptyLink +
      '</section>' +
      summaryHtml(sum) +
      '<div class="recipe-editor-actions recipe-no-print">' +
        '<button type="button" class="btn" data-action="preview-draft">미리보기 · 인쇄</button>' +
        '<button type="button" class="btn btn-sm" data-action="export-json-one">JSON 내보내기</button>' +
        '<button type="button" class="btn btn-sm" data-action="export-csv-one">CSV 내보내기</button>' +
        '<button type="button" class="btn btn-primary" data-action="save-recipe"' + (state.saving ? ' disabled' : '') + '>' + (state.saving ? '저장 중…' : '배합표 저장') + '</button>' +
        '<span id="recipe-dirty" class="hint">' + (state.dirty ? '저장 전 변경사항' : '') + '</span>' +
        '<p class="form-message is-error" id="recipe-save-error" role="alert">' + esc(state.saveError || '') + '</p>' +
      '</div>' +
      ingPickerHtml(state);
  }

  function pickerResultsHtml(index, query) {
    var results = pickerResults(index, query, 10);
    if (!index) return '';
    if (!results.length) {
      return query ? '<div class="empty recipe-picker-empty">제품 마스터에서 일치하는 제품이 없습니다. 제품명을 다시 확인해 주세요.</div>' : '';
    }
    return '<p class="recipe-picker-caption">' + (query ? '검색 결과 ' + results.length + '개' : '제품 선택 (최근 분류순)') + '</p>' +
      results.map(function (e) {
        var active = null;
        try { active = productsLayer.getActiveOrigin ? productsLayer.getActiveOrigin(e) : null; } catch (err) { active = null; }
        return '<button type="button" class="recipe-picker-item" data-action="select-product" data-id="' + esc(e.id) + '">' +
          '<span class="recipe-picker-name">' + esc(e.canonicalName || e.name) + '</span>' +
          '<span class="recipe-picker-meta">' + esc(e.category || '미분류') + ' · ' + esc(productsLayer.formatPrice(e.price)) +
            (active && active.label ? ' · ' + esc(active.label) : '') + '</span>' +
        '</button>';
      }).join('');
  }

  function autoRefHtml(index, query) {
    var q = String(query || '').trim();
    if (!index || !q || !productsLayer) return '';
    var resolved = productsLayer.resolveProduct(index, q);
    if (resolved && resolved.found) {
      var entry = index.byId && index.byId[resolved.canonicalId || resolved.id] ? index.byId[resolved.canonicalId || resolved.id] : null;
      var pv = productsLayer.getPreview(resolved);
      return '<div class="recipe-auto-ref-card">' +
        recipeRefHtml(entry, pv) +
        '<div class="recipe-auto-ref-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="select-product" data-id="' + esc(resolved.canonicalId || resolved.id) + '">이 제품으로 배합표 작성</button>' +
        '</div>' +
      '</div>';
    }
    var sug = (resolved && resolved.suggestions) || [];
    if (!sug.length) return '';
    return '<div class="recipe-suggestions"><span class="hint">비슷한 제품</span>' +
      sug.map(function (s) {
        return '<button type="button" class="chip-btn" data-action="select-product" data-id="' + esc(s.id) + '">' + esc(s.name) + '</button>';
      }).join('') + '</div>';
  }

  function previewSheetHtml(data) {
    var d = data || {};
    var product = d.product || {};
    var entry = d.entry || null;
    var preview = d.preview || null;
    var rows = Array.isArray(d.rows) ? d.rows : [];
    var settings = settingsWithDefaults(d.settings);
    var sum = computeSummary(rows, settings);
    var updated = recipeDisplayDate(d.updatedAt);
    var rowsHtml = rows.length ? rows.map(function (r) {
      return '<tr>' +
        '<td>' + esc(String(r.name || '').trim() || '(이름 없음)') + '</td>' +
        '<td class="recipe-num">' + esc(formatQty(r.qty)) + '</td>' +
        '<td>' + esc(r.unit || 'g') + '</td>' +
        '<td class="recipe-num">' + esc(formatNumber(r.unitPrice)) + '원</td>' +
        '<td class="recipe-num">' + esc(formatWon(calcRowCost(r))) + '</td>' +
      '</tr>';
    }).join('') : '<tr><td colspan="5" class="empty">입력된 재료가 없습니다.</td></tr>';
    var title = d.isDraft ? '배합표 미리보기 (저장 전)' : '배합표';
    return '<article class="card recipe-sheet recipe-print-area" id="recipe-print-area">' +
      '<header class="recipe-sheet-head">' +
        '<div>' +
          '<span class="eyebrow">HARE,HARE · RECIPE SHEET</span>' +
          '<h2 class="recipe-sheet-title">' + esc(product.name || '(제품 미선택)') + '</h2>' +
          '<p class="recipe-sheet-meta">' +
            '<span class="badge badge-muted">' + esc(product.category || '미분류') + '</span>' +
            (d.isDraft ? '<span class="badge badge-warn">저장 전 초안</span>' : '') +
            (updated ? '<span class="recipe-sheet-date">' + esc(updated) + ' 수정</span>' : '') +
          '</p>' +
        '</div>' +
        '<div class="recipe-sheet-tag">' + esc(title) + '</div>' +
      '</header>' +
      (entry || preview ? recipeRefHtml(entry || product, preview) : '') +
      '<div class="recipe-sheet-settings">' +
        '<div><span>생산량</span><strong>' + esc(formatNumber(settings['생산량'])) + '개</strong></div>' +
        '<div><span>오버헤드</span><strong>' + esc(settings['오버헤드']) + '%</strong></div>' +
        '<div><span>목표 마진</span><strong>' + esc(settings['목표마진']) + '%</strong></div>' +
      '</div>' +
      '<div class="recipe-table-wrap">' +
        '<table class="data-table recipe-table recipe-sheet-table">' +
          '<thead><tr><th class="col-name">제품 구분명</th><th>사용량</th><th>단위</th><th>단가 (원/kg·L·개)</th><th>금액</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      summaryHtml(sum) +
      '<footer class="recipe-sheet-foot">' +
        '<span>금액 = 사용량 × 단위 환산계수 × 단가 · 개당 권장 판매가 = 개당 원가 ÷ (1 − 목표마진% ÷ 100), 100원 단위 반올림</span>' +
        '<span>HARE,HARE 업무 포털 · 배합표</span>' +
      '</footer>' +
    '</article>';
  }

  function previewHtml(data) {
    var product = (data && data.product) || {};
    var backEditId = product.id || '';
    return '<div class="recipe-preview-head recipe-no-print">' +
        '<button type="button" class="btn btn-ghost btn-sm" data-action="back-to-board">← 목록으로</button>' +
        '<div class="recipe-preview-actions">' +
          (backEditId ? '<button type="button" class="btn btn-sm" data-action="open-edit" data-id="' + esc(backEditId) + '">편집</button>' : '') +
          '<button type="button" class="btn btn-sm" data-action="export-json-one">JSON</button>' +
          '<button type="button" class="btn btn-sm" data-action="export-csv-one">CSV</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-action="print-recipe">인쇄 / PDF</button>' +
        '</div>' +
      '</div>' +
      previewSheetHtml(data);
  }

  /* ---------- 3) 다운로드 도우미 ---------- */

  function downloadText(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
    } catch (err) {
      util.toast('내보내지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
    }
  }

  /* ---------- 4) 뷰 (mount) ---------- */

  function mount(container, item, params) {
    var state = {
      rawCatalog: null,
      rawProducts: [],
      index: null,
      loading: true,
      error: '',
      mode: 'board',
      query: '',
      boardLimit: BOARD_PAGE_SIZE,
      productId: '',
      productQuery: '',
      pickerOpen: false,
      rows: [],
      settings: settingsWithDefaults(null),
      dirty: false,
      saving: false,
      saveError: '',
      previewData: null,
      helpOpen: '',
      ingPickerRowId: '',
      ingPickerSearch: '',
      pendingProductId: (params && params.product) || '',
      pendingMode: (params && params.mode) || ''
    };

    var canEditNow = function () { return canEditRecipe(auth && auth.getAccount ? auth.getAccount() : null); };

    function findProduct(id) {
      if (!id) return null;
      for (var i = 0; i < state.rawProducts.length; i++) if (state.rawProducts[i].id === id) return state.rawProducts[i];
      return null;
    }

    function entryOf(id) {
      if (!id || !state.index || !state.index.byId) return null;
      var e = state.index.byId[id];
      if (!e) return null;
      return state.index.byId[e.canonicalId || e.id] || e;
    }

    function previewOf(id) {
      if (!id || !state.index || !productsLayer) return null;
      try {
        var r = productsLayer.resolveProduct(state.index, id);
        return r && r.found ? productsLayer.getPreview(r) : null;
      } catch (e) { return null; }
    }

    function draftPreviewData() {
      var product = findProduct(state.productId) || { id: state.productId, name: '' };
      var entry = entryOf(state.productId) || (state.productId ? product : null);
      return {
        product: product,
        entry: entry,
        preview: previewOf(state.productId),
        rows: state.rows.map(function (r) { return { name: r.name, qty: r.qty, unit: r.unit, unitPrice: r.unitPrice }; }),
        settings: settingsWithDefaults(state.settings),
        updatedAt: null,
        isDraft: true
      };
    }

    function savedPreviewData(product) {
      var p = product || {};
      var entry = entryOf(p.id);
      return {
        product: p,
        entry: entry || (state.index && state.index.byId && state.index.byId[p.id]) || null,
        preview: previewOf(p.id),
        rows: recipeRowsOf(p).map(function (r) { return { name: r.name, qty: toNum(r.qty, 0), unit: r.unit || 'g', unitPrice: toNum(r.unitPrice, 0) }; }),
        settings: recipeSettingsOf(p),
        updatedAt: p.recipeUpdatedAt || p.updatedAt || null,
        isDraft: false
      };
    }

    function setPrintMode() {
      try {
        if (document && document.body && document.body.classList) {
          document.body.classList.toggle('recipe-print-mode', state.mode === 'preview');
        }
      } catch (e) { /* ignore */ }
    }

    function render() {
      setPrintMode();
      if (state.mode === 'edit') {
        container.innerHTML =
          '<div class="page-head recipe-page-head"><div><span class="eyebrow">RECIPE · COST</span><h2>배합표</h2><p>제품별 배합 재료와 원가 계산표를 등록 · 수정합니다.</p></div></div>' +
          editorHtml(state);
        return;
      }
      if (state.mode === 'preview' && state.previewData) {
        container.innerHTML =
          '<div class="page-head recipe-page-head"><div><span class="eyebrow">RECIPE · COST</span><h2>배합표</h2><p>제품별 배합 재료와 원가 계산표를 확인 · 인쇄합니다.</p></div></div>' +
          previewHtml(state.previewData);
        return;
      }
      container.innerHTML =
        '<div class="page-head recipe-page-head">' +
          '<div><span class="eyebrow">RECIPE · COST</span><h2>배합표</h2><p>제품별 배합 재료와 원가 계산표를 관리합니다.</p></div>' +
          '<div class="page-actions recipe-head-actions"><a class="link-quiet" href="https://harebakery-cmd.github.io/hare-allergen/" target="_blank" rel="noopener noreferrer">알레르기 앱 열기 ↗</a></div>' +
        '</div>' +
        rulesDetailsHtml() +
        boardHtml(state);
    }

    function markDirty() {
      state.dirty = true;
      var hint = container.querySelector('#recipe-dirty');
      if (hint) hint.textContent = '저장 전 변경사항';
    }

    function updateSummaryDom() {
      var sum = computeSummary(state.rows, state.settings);
      var rawTotal = container.querySelector('#recipe-raw-total');
      if (rawTotal) rawTotal.textContent = formatWon(sum.rawTotal);
      var map = {
        raw: formatWon(sum.rawTotal),
        overhead: formatWon(sum.overheadCost),
        total: formatWon(sum.total),
        unit: formatWon(sum.perUnit),
        price: formatWon(sum.recommendedTotal),
        final: formatFinalWon(sum.recommended)
      };
      Object.keys(map).forEach(function (key) {
        var el = container.querySelector('[data-recipe-summary="' + key + '"]');
        if (el) el.textContent = map[key];
      });
      state.rows.forEach(function (r) {
        var cell = container.querySelector('[data-recipe-cost="' + r._rowId + '"]');
        if (cell) cell.textContent = formatWon(calcRowCost(r));
      });
    }

    function findRow(rowId) {
      for (var i = 0; i < state.rows.length; i++) if (String(state.rows[i]._rowId) === String(rowId)) return state.rows[i];
      return null;
    }

    function refreshPickerDom() {
      var host = container.querySelector('#recipe-picker-results');
      if (host) host.innerHTML = pickerResultsHtml(state.index, state.productQuery);
      var auto = container.querySelector('#recipe-auto-ref');
      if (auto) auto.innerHTML = autoRefHtml(state.index, state.productQuery);
    }

    function refreshBoardDom() {
      var host = container.querySelector('#recipe-board-list');
      if (!host) return;
      var tmp = document.createElement('div');
      tmp.innerHTML = boardHtml(state);
      var next = tmp.querySelector('#recipe-board-list');
      if (next) host.innerHTML = next.innerHTML;
      var count = container.querySelector('#recipe-count');
      var tmpCount = tmp.querySelector('#recipe-count');
      if (count && tmpCount) count.textContent = tmpCount.textContent;
      var allBtns = container.querySelectorAll('[data-action="export-json-all"],[data-action="export-csv-all"]');
      var savedCount = savedRecipesFrom(state.rawProducts).length;
      for (var i = 0; i < allBtns.length; i++) allBtns[i].disabled = !savedCount;
    }

    function startRegister() {
      if (!leaveGuard()) return;
      state.mode = 'edit';
      state.productId = '';
      state.productQuery = '';
      state.pickerOpen = false;
      state.rows = recipeDefaults(null);
      state.settings = settingsWithDefaults(null);
      state.dirty = false;
      state.saveError = '';
      render();
    }

    function startEdit(productId) {
      var product = findProduct(productId);
      if (!product) { util.toast('제품 마스터에서 제품을 찾을 수 없습니다.', 'error'); return; }
      if (!leaveGuard()) return;
      state.mode = 'edit';
      state.productId = product.id;
      state.productQuery = '';
      state.pickerOpen = false;
      state.rows = recipeDefaults(product);
      state.settings = recipeSettingsOf(product);
      state.dirty = false;
      state.saveError = '';
      render();
    }

    function startPreviewSaved(productId) {
      var product = findProduct(productId);
      if (!product || !hasRecipe(product)) { util.toast('저장된 배합표가 없습니다.', 'error'); return; }
      state.mode = 'preview';
      state.previewData = savedPreviewData(product);
      render();
    }

    function leaveGuard() {
      if (!state.dirty) return true;
      if (typeof window.confirm === 'function') {
        if (!window.confirm('저장하지 않은 변경사항을 버리고 이동할까요?')) return false;
      }
      state.dirty = false;
      return true;
    }

    function applyScaleTo(targetYield) {
      var target = Math.round(Number(targetYield));
      if (!isFinite(target) || target < 1) { util.toast('목표 생산량은 1 이상의 숫자로 입력해 주세요.', 'error'); return; }
      var current = Math.max(1, Number(state.settings['생산량']) || 1);
      var factor = target / current;
      state.rows = scaleRecipeRows(state.rows, factor);
      state.settings['생산량'] = target;
      markDirty();
      render();
      util.toast('배율 ×' + (Math.round(factor * 100) / 100) + ' 적용 · 생산량 ' + target + '개');
    }

    function applyQuickScale(factorValue) {
      var f = Number(factorValue);
      if (!isFinite(f) || f <= 0) return;
      var current = Math.max(1, Number(state.settings['생산량']) || 1);
      state.rows = scaleRecipeRows(state.rows, f);
      state.settings['생산량'] = Math.max(1, Math.round(current * f));
      markDirty();
      render();
      util.toast('배율 ×' + f + ' 적용 · 생산량 ' + state.settings['생산량'] + '개');
    }

    function validateDraftForExport() {
      if (!state.productId) throw new Error('제품을 먼저 선택해주세요.');
      var cleanRows = state.rows.map(function (r) {
        return { name: String(r.name || '').trim(), qty: toNum(r.qty, 0), unit: r.unit, unitPrice: toNum(r.unitPrice, 0) };
      }).filter(function (r) { return r.name; });
      if (!cleanRows.length) throw new Error('제품 구분명을 한 개 이상 입력해주세요.');
      var product = findProduct(state.productId) || { id: state.productId, name: '' };
      var settings = clampSettings(state.settings);
      return {
        productId: product.id,
        productName: product.name || '',
        category: product.category || '',
        settings: settings,
        rows: cleanRows.map(function (r) { return { name: r.name, qty: r.qty, unit: r.unit, unitPrice: r.unitPrice, cost: Math.round(calcRowCost(r)) }; }),
        summary: computeSummary(cleanRows, settings)
      };
    }

    function doSave() {
      if (state.saving) return;
      var account = auth && auth.getAccount ? auth.getAccount() : null;
      if (!account) {
        util.toast('배합표 저장은 관리자 로그인 후 사용할 수 있습니다.', 'error');
        if (auth && auth.openDialog) auth.openDialog('login');
        return;
      }
      if (!canEditRecipe(account)) {
        util.toast('배합표 저장은 관리자만 할 수 있습니다.', 'error');
        return;
      }
      state.saveError = '';
      var built;
      try {
        if (!state.productId) throw new Error('배합표에 연결할 제품을 선택해주세요.');
        built = buildRecipePatch(state.rawCatalog, state.productId, state.rows, state.settings);
      } catch (err) {
        state.saveError = err && err.message ? err.message : '배합표를 저장할 수 없습니다.';
        render();
        return;
      }
      state.saving = true;
      render();
      var productId = state.productId;
      store.update(CATALOG_PATH, built.patch).then(function () {
        state.saving = false;
        state.dirty = false;
        util.toast('배합표를 저장했습니다.');
        var product = findProduct(productId);
        if (product && hasRecipe(product)) {
          state.mode = 'preview';
          state.previewData = savedPreviewData(product);
        } else {
          var fallback = Object.assign({}, product || { id: productId, name: '' }, {
            '배합표': built.rows,
            '배합표설정': built.settings,
            'recipeUpdatedAt': built.patch['products/' + built.key + '/recipeUpdatedAt']
          });
          state.mode = 'preview';
          state.previewData = savedPreviewData(fallback);
        }
        render();
      }).catch(function (err) {
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다.';
        state.saveError = '저장하지 못했습니다. ' + msg;
        render();
      });
    }

    function handleAction(btn) {
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      if (action === 'setting-help') { toggleHelp(btn.getAttribute('data-help')); return; }
      if (action === 'open-register') { startRegister(); return; }
      if (action === 'open-edit') { startEdit(id); return; }
      if (action === 'open-preview') { startPreviewSaved(id); return; }
      if (action === 'back-to-board') {
        if (!leaveGuard()) return;
        state.mode = 'board';
        state.saveError = '';
        render();
        return;
      }
      if (action === 'toggle-product-picker') {
        state.pickerOpen = !state.pickerOpen;
        render();
        if (state.pickerOpen) {
          var pickerInput = container.querySelector('[data-recipe-product-search]');
          if (pickerInput && pickerInput.focus) { try { pickerInput.focus(); } catch (errPicker) { /* ignore */ } }
        }
        return;
      }
      if (action === 'select-product') {
        var product = findProduct(id);
        if (!product) { util.toast('제품을 찾을 수 없습니다.', 'error'); return; }
        state.productId = product.id;
        state.productQuery = '';
        state.pickerOpen = false;
        state.rows = recipeDefaults(product);
        state.settings = recipeSettingsOf(product);
        state.dirty = false;
        state.saveError = '';
        render();
        return;
      }
      if (action === 'clear-product') {
        state.productId = '';
        state.productQuery = '';
        state.pickerOpen = true;
        state.rows = recipeDefaults(null);
        state.settings = settingsWithDefaults(null);
        state.dirty = false;
        state.saveError = '';
        render();
        var search = container.querySelector('[data-recipe-product-search]');
        if (search && search.focus) { try { search.focus(); } catch (e) { /* ignore */ } }
        return;
      }
      if (action === 'add-row') {
        if (!state.productId) { util.toast('제품을 먼저 선택해주세요.', 'error'); return; }
        state.rows.push({ name: '', qty: 0, unit: 'g', unitPrice: 0, _rowId: nextRowId() });
        markDirty();
        render();
        var inputs = container.querySelectorAll('#recipe-rows [data-recipe-field="name"]');
        if (inputs.length) { try { inputs[inputs.length - 1].focus(); } catch (e) { /* ignore */ } }
        return;
      }
      if (action === 'pick-ingredient') {
        var pickRowId = btn.getAttribute('data-row-id');
        if (!pickRowId) return;
        state.ingPickerRowId = pickRowId;
        state.ingPickerSearch = '';
        render();
        var ingSearch = container.querySelector('[data-ing-picker-search]');
        if (ingSearch && ingSearch.focus) { try { ingSearch.focus(); } catch (e) { /* ignore */ } }
        return;
      }
      if (action === 'ing-choose') {
        var chooseIngId = btn.getAttribute('data-ing-id');
        var chooseRowId = btn.getAttribute('data-row-id') || state.ingPickerRowId;
        var pickRow = findRow(chooseRowId);
        var pickIng = (WS.ingredients && WS.ingredients.getById) ? WS.ingredients.getById(chooseIngId) : null;
        if (!pickRow || !pickIng) { util.toast('재료 정보를 찾을 수 없습니다.', 'error'); return; }
        var pickName = pickIng.ingredientName || pickIng.productName || '';
        if (pickName) pickRow.name = pickName;
        state.ingPickerRowId = '';
        state.ingPickerSearch = '';
        markDirty();
        render();
        util.toast('재료·라벨에서 "' + (WS.ingredients.displayTitle ? WS.ingredients.displayTitle(pickIng) : pickName) + '" 불러왔습니다.');
        return;
      }
      if (action === 'ing-picker-close') {
        state.ingPickerRowId = '';
        state.ingPickerSearch = '';
        render();
        return;
      }
      if (action === 'ing-view') {
        var viewIng = (WS.ingredients && WS.ingredients.getById) ? WS.ingredients.getById(btn.getAttribute('data-ing-id')) : null;
        if (viewIng && viewIng.labelImageDataUrl && WS.ingredients.openLightbox) {
          WS.ingredients.openLightbox(viewIng.labelImageDataUrl, WS.ingredients.displayTitle(viewIng) + (viewIng.productName ? ' · ' + viewIng.productName : ''));
        }
        return;
      }
      if (action === 'remove-row') {
        var rowId = btn.getAttribute('data-row-id');
        state.rows = state.rows.filter(function (r) { return String(r._rowId) !== String(rowId); });
        markDirty();
        render();
        return;
      }
      if (action === 'apply-scale') {
        var scaleInput = container.querySelector('[data-recipe-scale-input]');
        applyScaleTo(scaleInput ? scaleInput.value : '');
        return;
      }
      if (action === 'quick-scale') {
        applyQuickScale(btn.getAttribute('data-factor'));
        return;
      }
      if (action === 'preview-draft') {
        var previewData;
        try {
          var draft = validateDraftForExport();
          var product = findProduct(state.productId) || { id: state.productId, name: '' };
          previewData = {
            product: product,
            entry: entryOf(state.productId) || product,
            preview: previewOf(state.productId),
            rows: draft.rows,
            settings: draft.settings,
            updatedAt: null,
            isDraft: true
          };
        } catch (err) {
          util.toast(err && err.message ? err.message : '미리보기를 열 수 없습니다.', 'error');
          return;
        }
        state.mode = 'preview';
        state.previewData = previewData;
        render();
        return;
      }
      if (action === 'save-recipe') { doSave(); return; }
      if (action === 'print-recipe') {
        try { window.print(); } catch (e) { util.toast('인쇄 창을 열지 못했습니다.', 'error'); }
        return;
      }
      if (action === 'open-login') {
        if (auth && auth.openDialog) auth.openDialog('login');
        return;
      }
      if (action === 'board-more') {
        state.boardLimit = (state.boardLimit || BOARD_PAGE_SIZE) + BOARD_PAGE_SIZE;
        render();
        return;
      }
      if (action === 'export-json-all' || action === 'export-csv-all') {
        var saved = savedRecipesFrom(state.rawProducts);
        if (!saved.length) { util.toast('내보낼 배합표가 없습니다.', 'error'); return; }
        var stamp = util.todayKST().replace(/-/g, '');
        if (action === 'export-json-all') {
          downloadText('hare-recipes-' + stamp + '.json', JSON.stringify(buildRecipeExport(state.rawProducts), null, 2), 'application/json;charset=utf-8');
          util.toast('배합표 JSON을 내보냈습니다. (' + saved.length + '개 제품)');
        } else {
          downloadText('hare-recipes-' + stamp + '.csv', '\ufeff' + buildRecipeCsv(state.rawProducts), 'text/csv;charset=utf-8');
          util.toast('배합표 CSV를 내보냈습니다. (' + saved.length + '개 제품)');
        }
        return;
      }
      if (action === 'export-json-one' || action === 'export-csv-one') {
        var stampOne = util.todayKST().replace(/-/g, '');
        try {
          var pvData = state.previewData || {};
          var isDraftExport = state.mode === 'edit' || (state.mode === 'preview' && pvData.isDraft);
          var exportProduct, oneProduct;
          if (isDraftExport) {
            if (state.mode === 'edit') {
              var draftOne = validateDraftForExport();
              var srcProduct = findProduct(state.productId) || { id: state.productId, name: '' };
              exportProduct = draftExportProduct(srcProduct, draftOne.rows, draftOne.settings);
            } else {
              var pvProduct = pvData.product || { id: state.productId, name: '' };
              exportProduct = draftExportProduct(pvProduct, pvData.rows, pvData.settings);
            }
            if (!exportProduct['배합표'].length) throw new Error('내보낼 배합표가 없습니다. 제품 구분명을 한 개 이상 입력해주세요.');
            oneProduct = exportProduct;
            if (action === 'export-json-one') {
              downloadText('hare-recipe-' + (oneProduct.id || 'draft') + '-' + stampOne + '.json', JSON.stringify(buildRecipeExport([exportProduct], { productId: oneProduct.id }), null, 2), 'application/json;charset=utf-8');
            } else {
              downloadText('hare-recipe-' + (oneProduct.id || 'draft') + '-' + stampOne + '.csv', '\ufeff' + buildRecipeCsv([exportProduct], { productId: oneProduct.id }), 'text/csv;charset=utf-8');
            }
            util.toast('입력 중인 배합표를 내보냈습니다. (저장 전 초안)');
          } else {
            oneProduct = pvData.product;
            if (!oneProduct || !oneProduct.id) throw new Error('내보낼 배합표가 없습니다.');
            if (action === 'export-json-one') {
              downloadText('hare-recipe-' + oneProduct.id + '-' + stampOne + '.json', JSON.stringify(buildRecipeExport(state.rawProducts, { productId: oneProduct.id }), null, 2), 'application/json;charset=utf-8');
            } else {
              downloadText('hare-recipe-' + oneProduct.id + '-' + stampOne + '.csv', '\ufeff' + buildRecipeCsv(state.rawProducts, { productId: oneProduct.id }), 'text/csv;charset=utf-8');
            }
            util.toast('배합표를 내보냈습니다. (' + (oneProduct.name || oneProduct.id) + ')');
          }
        } catch (err) {
          util.toast(err && err.message ? err.message : '내보내지 못했습니다.', 'error');
        }
        return;
      }
    }

    function handleClick(e) {
      var backdrop = e.target && e.target.closest ? e.target.closest('[data-ing-picker-backdrop]') : null;
      if (backdrop && e.target === backdrop) {
        state.ingPickerRowId = '';
        state.ingPickerSearch = '';
        render();
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      if (action !== 'setting-help' && state.helpOpen) closeHelp();
      handleAction(btn);
    }

    /* 설정 도움말 팝오버: 한 번에 하나만 열림 (DOM 속성 직접 갱신, 안되면 render 대체) */
    function applyHelpDom() {
      var btns = container.querySelectorAll('[data-action="setting-help"]');
      var pops = container.querySelectorAll('[data-recipe-help-pop]');
      if (!btns || !btns.length || !pops || !pops.length) return false;
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        b.setAttribute('aria-expanded', b.getAttribute('data-help') === state.helpOpen ? 'true' : 'false');
      }
      for (var j = 0; j < pops.length; j++) {
        var p = pops[j];
        if (p.getAttribute('data-recipe-help-pop') === state.helpOpen) p.removeAttribute('hidden');
        else p.setAttribute('hidden', '');
      }
      return true;
    }

    function toggleHelp(key) {
      if (!key) return;
      state.helpOpen = state.helpOpen === key ? '' : key;
      if (!applyHelpDom()) { if (state.mode === 'edit') render(); }
    }

    function closeHelp() {
      if (!state.helpOpen) return '';
      var prev = state.helpOpen;
      state.helpOpen = '';
      if (!applyHelpDom()) { if (state.mode === 'edit') render(); }
      return prev;
    }

    function onDocClick(e) {
      if (!state.helpOpen) return;
      var t = e && e.target;
      if (t && t.closest && (t.closest('[data-action="setting-help"]') || t.closest('[data-recipe-help-pop]'))) return;
      closeHelp();
    }

    function onDocKeydown(e) {
      if (!e || e.key !== 'Escape' || !state.helpOpen) return;
      var prev = closeHelp();
      var btn = prev ? container.querySelector('[data-action="setting-help"][data-help="' + prev + '"]') : null;
      if (btn && btn.focus) { try { btn.focus(); } catch (err) { /* ignore */ } }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-recipe-board-search]')) {
        state.query = t.value || '';
        state.boardLimit = BOARD_PAGE_SIZE;
        refreshBoardDom();
        return;
      }
      if (t.matches('[data-recipe-product-search]')) {
        state.productQuery = t.value || '';
        state.pickerOpen = true;
        refreshPickerDom();
        return;
      }
      if (t.matches('[data-ing-picker-search]')) {
        state.ingPickerSearch = t.value || '';
        var ingHost = container.querySelector('#recipe-ing-picker-list');
        if (ingHost) ingHost.innerHTML = ingredientPickerItemsHtml(state.ingPickerRowId, state.ingPickerSearch);
        return;
      }
      if (t.matches('[data-recipe-field]')) {
        var rowEl = t.closest('[data-recipe-row]');
        var row = rowEl ? findRow(rowEl.getAttribute('data-recipe-row')) : null;
        if (!row) return;
        var field = t.getAttribute('data-recipe-field');
        if (field === 'name') row.name = t.value;
        else if (field === 'qty') row.qty = toNum(t.value, 0);
        else if (field === 'unitPrice') row.unitPrice = toNum(t.value, 0);
        else if (field === 'unit') row.unit = t.value;
        markDirty();
        updateSummaryDom();
        return;
      }
      if (t.matches('[data-recipe-setting]')) {
        var key = t.getAttribute('data-recipe-setting');
        state.settings[key] = toNum(t.value, 0);
        markDirty();
        updateSummaryDom();
        return;
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-recipe-field="unit"]')) {
        var rowEl = t.closest('[data-recipe-row]');
        var row = rowEl ? findRow(rowEl.getAttribute('data-recipe-row')) : null;
        if (row) { row.unit = t.value; markDirty(); updateSummaryDom(); }
        return;
      }
      if (t.matches('[data-recipe-setting]')) {
        var key = t.getAttribute('data-recipe-setting');
        state.settings[key] = toNum(t.value, 0);
        markDirty();
        updateSummaryDom();
        return;
      }
    }

    function handleKeydown(e) {
      if (e.key !== 'Enter') return;
      var t = e.target;
      if (t && t.matches && t.matches('[data-recipe-product-search]')) {
        e.preventDefault();
        if (!state.index || !productsLayer) return;
        var resolved = productsLayer.resolveProduct(state.index, state.productQuery);
        if (resolved && resolved.found) {
          var pid = resolved.canonicalId || resolved.id;
          state.productId = pid;
          state.productQuery = '';
          state.pickerOpen = false;
          var product = findProduct(pid);
          if (product) {
            state.rows = recipeDefaults(product);
            state.settings = recipeSettingsOf(product);
          }
          state.dirty = false;
          render();
        }
      }
    }

    var offCatalog = store && store.onValue ? store.onValue(CATALOG_PATH, function (raw) {
      state.rawCatalog = raw;
      state.rawProducts = rawProductList(raw);
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.loading = false;
      state.error = '';
      var pendingApplied = false;
      if (state.pendingProductId) {
        var pid = state.pendingProductId;
        var pmode = state.pendingMode;
        state.pendingProductId = '';
        state.pendingMode = '';
        var product = findProduct(pid);
        if (product) {
          state.productId = product.id;
          state.rows = recipeDefaults(product);
          state.settings = recipeSettingsOf(product);
          if (pmode === 'preview' && hasRecipe(product)) {
            state.mode = 'preview';
            state.previewData = savedPreviewData(product);
          } else {
            state.mode = 'edit';
          }
          pendingApplied = true;
        }
      }
      if (state.mode === 'edit') {
        /* 첫 진입(딥링크 포함)에는 전체를 그리고, 편집 중에는 입력값을 덮어쓰지 않고 제품 참조 카드만 갱신 */
        if (pendingApplied || !container.querySelector('.recipe-editor-head')) { render(); return; }
        var refHost = container.querySelector('.recipe-ref-card');
        if (refHost && state.productId) {
          var entry = entryOf(state.productId);
          if (entry) {
            var tmp = document.createElement('div');
            tmp.innerHTML = recipeRefHtml(entry, previewOf(state.productId));
            var nextRef = tmp.querySelector('.recipe-ref-card');
            if (nextRef) refHost.parentNode.replaceChild(nextRef, refHost);
          }
        }
        return;
      }
      if (state.mode === 'preview' && state.previewData && state.previewData.product && state.previewData.product.id && !state.previewData.isDraft) {
        var fresh = findProduct(state.previewData.product.id);
        if (fresh && hasRecipe(fresh)) state.previewData = savedPreviewData(fresh);
      }
      render();
    }, function (err) {
      state.loading = false;
      state.error = '배합표 · 제품 마스터를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      render();
    }) : function () {};

    var offAuth = auth && auth.subscribe ? auth.subscribe(function () {
      /* 관리자 로그인 상태 변화 시 저장 버튼/안내 배너 갱신 (입력값은 state 에 있으므로 다시 그려도 유지) */
      if (state.saving) return;
      if (state.mode === 'edit' || state.mode === 'board') render();
    }) : function () {};

    /* 재료·라벨 라이브러리 실시간 변경 → 편집 중인 행의 원산지 배지/사진 버튼만 갱신 (입력값 유지) */
    function refreshIngredientBadges() {
      if (state.mode !== 'edit') return;
      state.rows.forEach(function (row) {
        var host = container.querySelector('[data-ing-meta="' + String(row._rowId) + '"]');
        if (host) host.innerHTML = ingredientRowMetaHtml(row);
      });
      var emptyLink = container.querySelector('[data-ing-empty-link]');
      if (emptyLink) {
        var count = (WS.ingredients && WS.ingredients.getList) ? WS.ingredients.getList().length : 0;
        if (count > 0) emptyLink.parentNode.removeChild(emptyLink);
      }
      if (state.ingPickerRowId) {
        var pickerHost = container.querySelector('#recipe-ing-picker-list');
        if (pickerHost) pickerHost.innerHTML = ingredientPickerItemsHtml(state.ingPickerRowId, state.ingPickerSearch);
      }
    }
    var offIngredients = (WS.ingredients && WS.ingredients.subscribe)
      ? WS.ingredients.subscribe(function () {
          if (state.loading || state.saving) return;
          if (state.mode === 'edit') refreshIngredientBadges();
          else if (state.mode === 'board') render();
        })
      : null;

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    try { if (document && document.addEventListener) document.addEventListener('click', onDocClick); } catch (e) { /* ignore */ }
    try { if (document && document.addEventListener) document.addEventListener('keydown', onDocKeydown); } catch (e) { /* ignore */ }
    render();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      if (offIngredients) { try { offIngredients(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
      try {
        if (document && document.removeEventListener) {
          document.removeEventListener('click', onDocClick);
          document.removeEventListener('keydown', onDocKeydown);
        }
      } catch (e) { /* ignore */ }
      try {
        if (document && document.body && document.body.classList) document.body.classList.remove('recipe-print-mode');
      } catch (e) { /* ignore */ }
    };
  }

  WS.views.recipe = {
    mount: mount,
    helpers: {
      UNITS: UNITS,
      UNIT_FACTORS: UNIT_FACTORS,
      DEFAULT_SETTINGS: DEFAULT_SETTINGS,
      BOARD_PAGE_SIZE: BOARD_PAGE_SIZE,
      toNum: toNum,
      unitFactor: unitFactor,
      formatNumber: formatNumber,
      formatWon: formatWon,
      formatFinalWon: formatFinalWon,
      formatQty: formatQty,
      roundQty: roundQty,
      calcRowCost: calcRowCost,
      settingsWithDefaults: settingsWithDefaults,
      clampSettings: clampSettings,
      computeSummary: computeSummary,
      recipeRowsOf: recipeRowsOf,
      hasRecipe: hasRecipe,
      recipeSettingsOf: recipeSettingsOf,
      recipeDefaults: recipeDefaults,
      rawProductList: rawProductList,
      savedRecipesFrom: savedRecipesFrom,
      ingredientNamesFrom: ingredientNamesFrom,
      productKeyMap: productKeyMap,
      buildRecipePatch: buildRecipePatch,
      scaleRecipeRows: scaleRecipeRows,
      recipeSummaryFor: recipeSummaryFor,
      recipeDisplayDate: recipeDisplayDate,
      canEditRecipe: canEditRecipe,
      pickerResults: pickerResults,
      filterRecipes: filterRecipes,
      abbrLabelsOf: abbrLabelsOf,
      draftExportProduct: draftExportProduct,
      buildRecipeExport: buildRecipeExport,
      buildRecipeCsv: buildRecipeCsv,
      csvCell: csvCell,
      optionListHtml: optionListHtml,
      boardRowHtml: boardRowHtml,
      emptyStateHtml: emptyStateHtml,
      recipeRefHtml: recipeRefHtml,
      ingredientRowMetaHtml: ingredientRowMetaHtml,
      ingredientRowToolsHtml: ingredientRowToolsHtml,
      ingredientPickerItemsHtml: ingredientPickerItemsHtml,
      ingPickerHtml: ingPickerHtml,
      editorRowHtml: editorRowHtml,
      summaryHtml: summaryHtml,
      SETTING_HELP: SETTING_HELP,
      helpIconHtml: helpIconHtml,
      settingFieldHtml: settingFieldHtml,
      rulesDetailsHtml: rulesDetailsHtml,
      boardHtml: boardHtml,
      editorHtml: editorHtml,
      pickerResultsHtml: pickerResultsHtml,
      autoRefHtml: autoRefHtml,
      previewSheetHtml: previewSheetHtml,
      previewHtml: previewHtml
    }
  };
})();
