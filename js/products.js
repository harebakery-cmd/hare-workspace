/*
 * 단일 제품 마스터 조회 레이어
 * ------------------------------------------------------------
 * 발주표(shared/catalog)의 제품 레코드를 기준으로 제품명·별칭·정규화명(공백/특수문자 무시)으로
 * 제품을 찾고, 가격 · 원산지 · 알레르기 · 카테고리 · 지점 정보를 한 번에 돌려줍니다.
 * 생산일지의 품목명(예: "감자 치아바타")도 이 레이어로 발주표 마스터의 "감자치아바타"와 연결됩니다.
 *
 * - 쓰기 없음: 순수 조회 헬퍼입니다.
 * - 마스터에 없는 이름은 found:false 와 유사 후보(suggestions)를 돌려주어 화면에서 "미연결"로 표시합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config || {};

  function toObjectList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(function (x) { return x && typeof x === 'object'; });
    if (typeof raw !== 'object') return [];
    return Object.keys(raw).map(function (k) { return raw[k]; }).filter(function (x) { return x && typeof x === 'object'; });
  }

  function normalizeText(value) {
    var s = String(value === null || value === undefined ? '' : value);
    try { if (s.normalize) s = s.normalize('NFC'); } catch (e) { /* ignore */ }
    return s.trim();
  }

  function normalizeName(value) {
    return normalizeText(value).toLowerCase().replace(/\s+/g, ' ');
  }

  /* 공백·괄호·문장부호·기호를 모두 제거한 비교용 키 ("갈릭 베이컨" == "갈릭베이컨") */
  function compactKey(value) {
    return normalizeName(value).replace(/[^0-9a-z가-힣]+/g, '');
  }

  function hasUnstableChars(value) {
    return /[\uE000-\uF8FF]|[\uDB40][\uDC00-\uDFFF]/.test(String(value || ''));
  }

  function storeNameList(storeIds, storeMap) {
    return (storeIds || []).map(function (id) { return storeMap[id] || id; });
  }

  function originList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim(); });
  }

  function makeEntry(p, storeMap) {
    var origins = originList(p.origins);
    var aliases = Array.isArray(p.orderAliases)
      ? p.orderAliases.filter(function (x) { return typeof x === 'string' && x.trim(); })
      : [];
    var storeIds = Array.isArray(p.storeIds) ? p.storeIds.slice() : [];
    var price = Number(p.price);
    return {
      id: p.id || '',
      name: String(p.name || ''),
      normName: normalizeName(p.name),
      compact: compactKey(p.name),
      price: isFinite(price) && price > 0 ? price : 0,
      category: String(p.category || '미분류'),
      origin: origins.join(' / '),
      origins: origins,
      allergens: String(p.allergens || ''),
      description: String(p.description || ''),
      storeIds: storeIds,
      stores: storeNameList(storeIds, storeMap),
      aliases: aliases,
      active: p.active !== false,
      orderListed: p.orderListed !== false,
      orderCategories: Array.isArray(p.orderCategories) ? p.orderCategories.slice() : [],
      hiddenStoreIds: Array.isArray(p.hiddenStoreIds) ? p.hiddenStoreIds.slice() : [],
      unstableName: hasUnstableChars(p.name),
      raw: p
    };
  }

  function priorityScore(p) {
    return (p.active !== false ? 2 : 0) + (p.orderListed !== false ? 1 : 0);
  }

  /*
   * buildProductIndex(catalog)
   * catalog: shared/catalog 값 { stores, products, categories, ... } 또는 products 배열
   */
  function buildProductIndex(catalog) {
    var c = (catalog && typeof catalog === 'object') ? catalog : {};
    var rawProducts = Array.isArray(c) ? c : toObjectList(c.products);
    var stores = toObjectList(c.stores);
    if (!stores.length) {
      stores = (cfg.stores || []).map(function (s) { return { id: s.id, name: s.name }; });
    }
    var storeMap = {};
    stores.forEach(function (s) { if (s && s.id) storeMap[s.id] = s.name || s.id; });

    var byId = {};
    var byName = {};
    var byCompact = {};
    var byAlias = {};
    var list = [];

    /* 같은 이름이 여러 개(중단·병합 제품)면 활성·발주표 표시 제품을 대표로 우선 */
    var ordered = rawProducts.filter(function (p) { return p && typeof p === 'object' && p.id; }).slice()
      .sort(function (a, b) { return priorityScore(b) - priorityScore(a); });

    ordered.forEach(function (p) {
      var entry = makeEntry(p, storeMap);
      list.push(entry);
      byId[entry.id] = entry;
      if (entry.normName && !byName[entry.normName]) byName[entry.normName] = entry;
      if (entry.compact && !byCompact[entry.compact]) byCompact[entry.compact] = entry;
      entry.aliases.forEach(function (alias) {
        var nk = normalizeName(alias);
        if (nk && !byName[nk]) byName[nk] = entry;
        var ck = compactKey(alias);
        if (ck && !byAlias[ck]) byAlias[ck] = entry;
      });
    });

    return {
      catalog: c,
      stores: stores,
      storeMap: storeMap,
      products: list,
      byId: byId,
      byName: byName,
      byCompact: byCompact,
      byAlias: byAlias
    };
  }

  function bigrams(s) {
    var out = {};
    for (var i = 0; i < s.length - 1; i++) {
      var g = s.slice(i, i + 2);
      out[g] = (out[g] || 0) + 1;
    }
    return out;
  }

  /* 0~1 유사도 (문자 2-gram Dice + 부분 포함 보정) */
  function similarity(a, b) {
    var x = compactKey(a);
    var y = compactKey(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    var contains = (x.length >= 2 && y.length >= 2 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0));
    var bx = bigrams(x);
    var by = bigrams(y);
    var keys = Object.keys(bx);
    var overlap = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (by[k]) overlap += Math.min(bx[k], by[k]);
    }
    var total = Math.max(x.length - 1, 0) + Math.max(y.length - 1, 0);
    var dice = total > 0 ? (2 * overlap) / total : 0;
    if (contains) dice = Math.max(dice, 0.8);
    return Math.min(1, Math.round(dice * 1000) / 1000);
  }

  function publicEntry(entry, match) {
    return {
      found: true,
      match: match || 'exact',
      id: entry.id,
      name: entry.name,
      price: entry.price,
      category: entry.category,
      origin: entry.origin,
      origins: entry.origins,
      allergens: entry.allergens,
      description: entry.description,
      stores: entry.stores,
      storeIds: entry.storeIds,
      aliases: entry.aliases,
      active: entry.active,
      orderListed: entry.orderListed,
      unstableName: entry.unstableName,
      product: entry
    };
  }

  function emptyResult(query, suggestions) {
    return {
      found: false,
      match: 'none',
      query: String(query === null || query === undefined ? '' : query),
      suggestions: suggestions || []
    };
  }

  function suggestProducts(index, query, limit) {
    if (!index || !index.products || !query) return [];
    var q = normalizeText(query);
    if (!q) return [];
    var out = [];
    for (var i = 0; i < index.products.length; i++) {
      var e = index.products[i];
      var score = similarity(q, e.name);
      if (e.aliases && e.aliases.length) {
        for (var j = 0; j < e.aliases.length; j++) {
          var as = similarity(q, e.aliases[j]);
          if (as > score) score = as;
        }
      }
      if (score >= 0.72) {
        out.push({ score: score, entry: e });
      }
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return priorityScore(b.entry.raw) - priorityScore(a.entry.raw);
    });
    var max = Number(limit) > 0 ? Number(limit) : 5;
    return out.slice(0, max).map(function (x) {
      return { score: x.score, id: x.entry.id, name: x.entry.name, category: x.entry.category, price: x.entry.price, origin: x.entry.origin, stores: x.entry.stores };
    });
  }

  /*
   * resolveProduct(index, nameOrQuery)
   * 1) 정확한 이름  2) 별칭  3) 공백·문장부호 제거 비교 4) 마스터에 없으면 미연결 + 유사 후보
   */
  function resolveProduct(index, query) {
    if (!index) return emptyResult(query, []);
    var raw = normalizeText(query);
    if (!raw) return emptyResult(query, []);
    var nk = normalizeName(raw);
    var ck = compactKey(raw);

    var exact = index.byName[nk];
    if (exact) return publicEntry(exact, exact.name === raw || exact.normName === nk ? 'exact' : 'alias');

    if (ck) {
      var aliasHit = index.byAlias[ck];
      if (aliasHit) return publicEntry(aliasHit, 'alias');
      var compactHit = index.byCompact[ck];
      if (compactHit) return publicEntry(compactHit, 'normalized');
    }

    /* 제품 id 로도 조회 가능 */
    if (index.byId[raw]) return publicEntry(index.byId[raw], 'id');

    return emptyResult(query, suggestProducts(index, raw, 3));
  }

  /*
   * searchProducts(index, query, options)
   * 제품명·별칭·카테고리 부분 검색. 결과에 matchType/score 를 함께 돌려줍니다.
   */
  function searchProducts(index, query, options) {
    var opts = options || {};
    var limit = Number(opts.limit) > 0 ? Number(opts.limit) : 20;
    if (!index || !index.products) return [];
    var raw = normalizeText(query);
    if (!raw) {
      return index.products.slice(0, limit).map(function (e) {
        return { entry: e, matchType: 'all', score: 0 };
      });
    }
    var nk = normalizeName(raw);
    var ck = compactKey(raw);
    var out = [];
    for (var i = 0; i < index.products.length; i++) {
      var e = index.products[i];
      var score = 0;
      var matchType = '';
      if (e.normName === nk) { score = 100; matchType = 'exact'; }
      else if (e.compact && e.compact === ck) { score = 95; matchType = 'normalized'; }
      else if (e.normName.indexOf(nk) === 0) { score = 85; matchType = 'prefix'; }
      else if (e.normName.indexOf(nk) >= 0) { score = 75; matchType = 'contains'; }
      else if (e.compact && ck && e.compact.indexOf(ck) >= 0) { score = 70; matchType = 'contains'; }
      if (!score && e.aliases.length) {
        for (var j = 0; j < e.aliases.length; j++) {
          var an = normalizeName(e.aliases[j]);
          if (an === nk) { score = 90; matchType = 'alias'; break; }
          if (an.indexOf(nk) >= 0) { score = 65; matchType = 'alias'; break; }
        }
      }
      if (!score && String(e.category || '').toLowerCase().indexOf(nk) >= 0) { score = 40; matchType = 'category'; }
      if (score) {
        if (e.active) score += 2;
        if (e.orderListed) score += 1;
        out.push({ entry: e, matchType: matchType, score: score });
      }
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.entry.name).localeCompare(String(b.entry.name), 'ko');
    });
    return out.slice(0, limit);
  }

  function formatPrice(price) {
    var n = Number(price) || 0;
    if (n <= 0) return '가격 미입력';
    return '₩' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /*
   * getPreview(resolved)
   * 화면 표시용 요약. 원산지가 비어 있으면 "원산지 미입력"으로 안내합니다.
   */
  function getPreview(resolved) {
    if (!resolved || !resolved.found) {
      return {
        linked: false,
        title: resolved && resolved.query ? resolved.query : '',
        badge: '미연결',
        priceText: '',
        originText: '',
        allergensText: '',
        categoryText: '',
        storesText: '',
        suggestions: (resolved && resolved.suggestions) || []
      };
    }
    return {
      linked: true,
      match: resolved.match,
      id: resolved.id,
      title: resolved.name,
      badge: resolved.match === 'exact' ? '제품 마스터 연결' : (resolved.match === 'normalized' ? '이름 정규화 연결' : resolved.match === 'alias' ? '별칭 연결' : '제품 마스터 연결'),
      priceText: formatPrice(resolved.price),
      originText: resolved.origin || '원산지 미입력',
      allergensText: resolved.allergens || '알레르기 정보 없음',
      categoryText: resolved.category || '미분류',
      storesText: (resolved.stores && resolved.stores.length) ? resolved.stores.join(' · ') : '지정된 지점 없음',
      suggestions: []
    };
  }

  WS.products = {
    normalizeText: normalizeText,
    normalizeName: normalizeName,
    compactKey: compactKey,
    hasUnstableChars: hasUnstableChars,
    buildProductIndex: buildProductIndex,
    resolveProduct: resolveProduct,
    searchProducts: searchProducts,
    suggestProducts: suggestProducts,
    similarity: similarity,
    getPreview: getPreview,
    formatPrice: formatPrice
  };
})();
