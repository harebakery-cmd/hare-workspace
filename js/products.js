/*
 * 단일 제품 마스터 조회 레이어
 * ------------------------------------------------------------
 * 발주표(shared/catalog)의 제품 레코드를 기준으로 제품명·별칭·정규화명(공백/특수문자 무시)으로
 * 제품을 찾고, 가격 · 원산지 · 알레르기 · 카테고리 · 지점 정보를 한 번에 돌려줍니다.
 * 생산일지의 품목명(예: "감자 치아바타")도 이 레이어로 발주표 마스터의 "감자치아바타"와 연결됩니다.
 *
 * v2 (원산지 선택 통합 · 매칭 규칙):
 *  - 원산지 변형 자동 묶기: 끝 위첨자(¹²³…), 보이지 않는 태그 문자(U+E0000~U+E007F)를 떼어낸
 *    기본 제품명이 같고 "실제 원산지"가 다른 레코드들은 대표 제품 1개로 묶고 originOptions[]에
 *    버전을 모읍니다. (예: 우유마들렌 / 우유마들렌¹ / 우유마들렌² → 우유: 국산 / 폴란드산 / 독일산)
 *  - 선택된 원산지는 Firebase 실시간 동기화(hareharePortal/shared/catalog/originSelection)로
 *    전 기기(원산지·쇼카드)에 즉시 공유합니다. 관리자(isRoot 또는 active admin)만 저장할 수 있고,
 *    DB가 비어 있으면 기본값만 표시하며 자동 write는 0건입니다. getActiveOrigin(product)가
 *    현재 적용 원산지·이름표 문구를 즉시 돌려줍니다.
 *  - Firebase 연결이 없는 테스트/오프라인에서는 기존 localStorage('hare-ws-origin-selection')
 *    v2 미리보기 저장소로 그대로 동작합니다.
 *  - 브랜드 접두어(하레수제/하레하레/하레)가 붙거나 빠진 이름은 같은 제품 별칭으로 연결합니다.
 *  - 딸기 몽블랑 ↔ 몽블랑, 딸기에그타르트 ↔ 에그타르트처럼 추가 재료 수식어(한글)가 붙은
 *    합성어는 유사 후보에서도 제외해 별도 제품으로 구분합니다.
 *
 * - 쓰기: 실시간 모드에서는 관리자가 원산지 버전을 선택할 때만 originSelection 노드에 set.
 *   (로드·구독·기본값 표시 시 자동 write 0건)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config || {};

  var ORIGIN_SELECTION_KEY = 'hare-ws-origin-selection';
  var ORIGIN_SELECTION_PATH = (cfg.paths && cfg.paths.catalogOriginSelection)
    || (((cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog') + '/originSelection');
  var LAST_INDEX = null;

  /* 실시간 원산지 선택값 상태 (origin.js · showcard.js · order/production 미리보기 공용) */
  var originState = {
    started: false,
    live: false,
    ready: false,
    error: '',
    map: {},
    unsub: null,
    listeners: []
  };

  var TAG_CHAR_RE = /[\uE000-\uF8FF]|[\uDB40][\uDC00-\uDFFF]/g;
  var SUPERSCRIPT_END_RE = /[\u00B9\u00B2\u00B3\u2070\u2074-\u2079]+$/;
  var BRAND_PREFIX_RE = /^(하레수제|하레하레|하레)\s*/;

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

  /* 끝 위첨자(¹²³…), 보이지 않는 태그 문자(U+E0000~U+E007F), 앞뒤 공백을 정리한 기본 제품명 */
  function stripOriginSuffix(value) {
    var s = normalizeText(value);
    s = s.replace(TAG_CHAR_RE, '');
    s = s.replace(SUPERSCRIPT_END_RE, '');
    return s.trim();
  }

  function isBaseOriginName(value) {
    var raw = normalizeText(value);
    return raw.replace(TAG_CHAR_RE, '').trim() === stripOriginSuffix(raw);
  }

  /* 끝 위첨자 순위: 없음 0, ¹ 1, ² 2, ³ 3 … */
  function variantRank(value) {
    var s = normalizeText(value).replace(TAG_CHAR_RE, '').trim();
    var m = s.match(SUPERSCRIPT_END_RE);
    if (!m) return 0;
    var first = m[0].charAt(0);
    if (first === '\u00B9') return 1;
    if (first === '\u00B2') return 2;
    if (first === '\u00B3') return 3;
    if (first === '\u2070') return 0;
    return 4;
  }

  /* 브랜드 접두어(하레수제/하레하레/하레)를 뗀 별칭 비교용 이름 */
  function normalizeBrandAlias(value) {
    var original = normalizeText(value);
    var s = original;
    var prev;
    var guard = 0;
    do {
      prev = s;
      s = s.replace(BRAND_PREFIX_RE, '').trim();
      guard++;
    } while (s && s !== prev && guard < 4);
    return s || original;
  }

  function storeNameList(storeIds, storeMap) {
    return (storeIds || []).map(function (id) { return storeMap[id] || id; });
  }

  function originList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim(); });
  }

  /*
   * 원산지 한 칸("우유(원유:국산)", "망고(태국산)")을 재료명과 원산지 값으로 나눕니다.
   *  - ingredient: 첫 괄호/대괄호/중괄호 앞의 재료명 (끝 번호 제거: 생크림1 → 생크림)
   *  - value: 표시용 원산지 값 (우유(원유:국산) → 국산, 망고(태국산) → 태국산)
   *  - normalized: 실제 원산지 비교용 ("재료명|국가") — '산' 유무, '국내산/국산' 차이를 흡수
   */
  function parseOriginSlot(raw) {
    var original = normalizeText(raw);
    if (!original) return { raw: '', ingredient: '', value: '', normalized: '' };
    var s = original.replace(/\s+/g, '');
    var ingMatch = /^([^(\[{]+)/.exec(s);
    var ingredient = ingMatch ? ingMatch[1].replace(/\d+$/, '') : '';
    var value;
    var colon = s.lastIndexOf(':');
    if (colon >= 0) {
      value = s.slice(colon + 1);
    } else {
      var paren = /^[^(]+\(([\s\S]*)\)$/.exec(s);
      value = paren ? paren[1] : s;
    }
    value = value.replace(/[()\[\]{}]+/g, '');
    var normalizedValue = value.replace(/국내산/g, '국산').replace(/산/g, '');
    return {
      raw: original,
      ingredient: ingredient,
      value: value,
      normalized: ingredient + '|' + normalizedValue
    };
  }

  /* 실제 원산지가 같은지 비교하는 서명 (칸 순서·'산' 표기·'생크림1' 표기 차이는 흡수) */
  function originSignature(origins) {
    return originList(origins).map(function (o) { return parseOriginSlot(o).normalized; }).sort().join('||');
  }

  function slotRaw(entry, index) {
    var arr = entry && entry.raw && Array.isArray(entry.raw.origins) ? entry.raw.origins : [];
    var v = arr[index];
    return typeof v === 'string' ? v : '';
  }

  /* 추가 재료/맛 수식어(한글)가 붙은 합성어를 유사 후보에서 제외하기 위한 판별 */
  function hasAddedHangulModifier(a, b) {
    var x = compactKey(normalizeBrandAlias(a));
    var y = compactKey(normalizeBrandAlias(b));
    if (!x || !y || x === y) return false;
    var shorter, longer;
    if (x.length < y.length && y.indexOf(x) >= 0) { shorter = x; longer = y; }
    else if (y.length < x.length && x.indexOf(y) >= 0) { shorter = y; longer = x; }
    else return false;
    var rest = longer.replace(shorter, '');
    return /[가-힣]/.test(rest);
  }

  /*
   * 같은 기본 제품명(공통 꼬리)에 서로 다른 한글 수식어가 붙은 합성어도 구분합니다.
   * 예: 딸기에그타르트 ↔ 별에그타르트, 딸기 몽블랑 ↔ 갈릭몽블랑
   */
  function hasDifferentCompoundModifier(a, b) {
    var x = compactKey(normalizeBrandAlias(a));
    var y = compactKey(normalizeBrandAlias(b));
    if (!x || !y || x === y) return false;
    if (hasAddedHangulModifier(a, b)) return true;
    var max = Math.min(x.length, y.length);
    var suffix = 0;
    while (suffix < max && x.charAt(x.length - 1 - suffix) === y.charAt(y.length - 1 - suffix)) suffix++;
    if (suffix < 3) return false;
    var px = x.slice(0, x.length - suffix);
    var py = y.slice(0, y.length - suffix);
    return /[가-힣]/.test(px) && /[가-힣]/.test(py);
  }

  /* ---------------- 원산지 선택 저장소 (localStorage · 이 기기 v2 미리보기 전용) ---------------- */

  function readOriginSelection() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      var raw = localStorage.getItem(ORIGIN_SELECTION_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeOriginSelection(map) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(ORIGIN_SELECTION_KEY, JSON.stringify(map || {}));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  /* ---------------- 원산지 선택 실시간 Firebase 동기화 (shared/catalog/originSelection) ----------------
   * shared/catalog 는 이미 게시된 규칙상 읽기 공개 · 쓰기 hare01/active admin 이라
   * 규칙을 다시 고치지 않아도 안전하게 실시간 동기화됩니다.
   * DB가 비어 있으면(null) 기본값만 표시하고 자동 write는 0건입니다.
   * 관리자(isRoot 또는 active && role==='admin')가 선택을 바꿀 때만 set 합니다. */

  function originRealtimeAvailable() {
    var st = WS.store;
    return !!(st && st.db && typeof st.ref === 'function' && typeof st.set === 'function' && typeof st.onValue === 'function');
  }

  function originSelectionPath() {
    return ORIGIN_SELECTION_PATH;
  }

  function isOriginRealtime() {
    return originRealtimeAvailable();
  }

  function originAccount() {
    return (WS.auth && typeof WS.auth.getAccount === 'function') ? WS.auth.getAccount() : null;
  }

  /* 관리자(최고관리자 isRoot 또는 승인된 active admin)만 원산지 선택을 저장할 수 있습니다. */
  function canManageOriginSelection(account) {
    var acc = account !== undefined ? account : originAccount();
    if (!acc) return false;
    if (acc.isRoot === true) return true;
    return acc.active === true && acc.role === 'admin';
  }

  function normalizeOriginMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      if (k && typeof v === 'string' && v) out[k] = String(v);
    });
    return out;
  }

  function cloneOriginMap(map) {
    var out = {};
    if (!map || typeof map !== 'object') return out;
    Object.keys(map).forEach(function (k) { out[k] = map[k]; });
    return out;
  }

  function originSyncState() {
    return {
      live: originRealtimeAvailable(),
      started: originState.started,
      ready: originState.ready,
      error: originState.error,
      path: originSelectionPath()
    };
  }

  function notifyOriginSubscribers() {
    var snap = originSyncState();
    snap.map = cloneOriginMap(originState.map);
    originState.listeners.slice().forEach(function (cb) {
      try { cb(snap); } catch (e) { /* ignore */ }
    });
  }

  function startOriginSelectionSync() {
    if (originState.started) return true;
    if (!originRealtimeAvailable()) return false;
    originState.started = true;
    originState.live = true;
    try {
      originState.unsub = WS.store.onValue(originSelectionPath(), function (raw) {
        originState.map = normalizeOriginMap(raw);
        originState.ready = true;
        originState.error = '';
        notifyOriginSubscribers();
      }, function (err) {
        originState.ready = true;
        originState.error = '원산지 선택값을 실시간으로 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        notifyOriginSubscribers();
      });
    } catch (e) {
      originState.ready = true;
      originState.error = '원산지 선택값을 실시간으로 불러오지 못했습니다. ' + (e && e.message ? e.message : '');
    }
    return true;
  }

  /* 뷰(원산지 · 쇼카드)가 실시간 스냅샷 도착 시 다시 그리도록 구독. 해제 함수를 반환합니다. */
  function subscribeOriginSelection(cb) {
    startOriginSelectionSync();
    if (typeof cb === 'function') originState.listeners.push(cb);
    return function () {
      var i = originState.listeners.indexOf(cb);
      if (i >= 0) originState.listeners.splice(i, 1);
    };
  }

  function getOriginSelection() {
    if (originRealtimeAvailable()) return cloneOriginMap(originState.map);
    return readOriginSelection();
  }

  function setOriginSelection(canonicalId, optionKey) {
    if (!canonicalId) return getOriginSelection();
    var map = getOriginSelection();
    if (optionKey === null || optionKey === undefined || optionKey === '') delete map[canonicalId];
    else map[canonicalId] = String(optionKey);
    if (originRealtimeAvailable()) {
      /* 실시간 모드: 메모리 반영 + originSelection 노드에만 set (자동 write 아님 — 사용자 선택 시점) */
      originState.map = cloneOriginMap(map);
      originState.ready = true;
      try {
        var ret = WS.store.set(originSelectionPath(), cloneOriginMap(map));
        if (ret && typeof ret.catch === 'function') ret.catch(function () { /* saveOriginSelection에서 안내 */ });
      } catch (e) { /* ignore — saveOriginSelection에서 안내 */ }
      notifyOriginSubscribers();
      return map;
    }
    writeOriginSelection(map);
    return map;
  }

  /* 뷰에서 사용하는 저장 함수: 실시간 모드에서는 originSelection 노드에 set 후 Promise 반환 */
  function saveOriginSelection(canonicalId, optionKey) {
    if (!canonicalId) return Promise.resolve(getOriginSelection());
    if (!originRealtimeAvailable()) {
      var localMap = setOriginSelection(canonicalId, optionKey);
      return Promise.resolve(localMap);
    }
    var before = cloneOriginMap(originState.map);
    var map = getOriginSelection();
    if (optionKey === null || optionKey === undefined || optionKey === '') delete map[canonicalId];
    else map[canonicalId] = String(optionKey);
    originState.map = cloneOriginMap(map);
    originState.ready = true;
    notifyOriginSubscribers();
    var ret;
    try {
      ret = WS.store.set(originSelectionPath(), cloneOriginMap(map));
    } catch (e) {
      originState.map = before;
      notifyOriginSubscribers();
      return Promise.reject(e);
    }
    return Promise.resolve(ret).then(function () {
      return cloneOriginMap(map);
    }, function (err) {
      originState.map = before;
      notifyOriginSubscribers();
      throw err;
    });
  }

  function clearOriginSelection() {
    if (originRealtimeAvailable()) {
      originState.map = {};
      originState.ready = true;
      notifyOriginSubscribers();
      try {
        var ret = WS.store.set(originSelectionPath(), {});
        if (ret && typeof ret.catch === 'function') ret.catch(function () {});
      } catch (e) { /* ignore */ }
      return {};
    }
    writeOriginSelection({});
    return {};
  }

  function buildOriginLabelText(name, origins) {
    var list = originList(origins);
    var title = normalizeText(name);
    var lines = [title];
    if (list.length) lines.push('원산지: ' + list.join(' / '));
    else lines.push('원산지: 미입력');
    return lines.join('\n');
  }

  function makeEntry(p, storeMap, catalogIndex) {
    var origins = originList(p.origins);
    var aliases = Array.isArray(p.orderAliases)
      ? p.orderAliases.filter(function (x) { return typeof x === 'string' && x.trim(); })
      : [];
    var storeIds = Array.isArray(p.storeIds) ? p.storeIds.slice() : [];
    var price = Number(p.price);
    var name = String(p.name || '').trim();
    var baseName = stripOriginSuffix(name);
    /* 고객 판매명 = name, 발주표/생산일지 약칭 = 선택 필드 (비면 name 자동 사용) */
    var orderName = normalizeText(p.orderName);
    var productionName = normalizeText(p.productionName);
    return {
      id: p.id || '',
      name: name,
      displayName: name,
      orderName: orderName,
      productionName: productionName,
      orderDisplayName: orderName || name,
      productionDisplayName: productionName || name,
      baseName: baseName,
      normName: normalizeName(name),
      compact: compactKey(name),
      originKey: compactKey(baseName) || String(p.id || ''),
      originSignature: originSignature(origins),
      catalogIndex: typeof catalogIndex === 'number' ? catalogIndex : 0,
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
      mergedIntoProductId: p.mergedIntoProductId || '',
      canonicalId: p.id || '',
      canonicalName: baseName || name,
      isOriginVariant: false,
      originOptions: [],
      defaultOptionKey: '',
      originKind: '',
      originVariantNames: {},
      raw: p
    };
  }

  function priorityScore(p) {
    return (p.active !== false ? 2 : 0) + (p.orderListed !== false ? 1 : 0);
  }

  function representativeScore(entry) {
    var p = entry.raw || {};
    var score = 0;
    if (p.active !== false) score += 8;
    if (p.orderListed !== false) score += 4;
    if (isBaseOriginName(entry.name)) score += 2;
    if (Array.isArray(entry.storeIds) && entry.storeIds.length) score += 1;
    if (p.mergedIntoProductId) score -= 100;
    return score;
  }

  function compareRepresentative(a, b) {
    var d = representativeScore(b) - representativeScore(a);
    if (d) return d;
    var au = String((a.raw && a.raw.updatedAt) || '');
    var bu = String((b.raw && b.raw.updatedAt) || '');
    if (au !== bu) return bu.localeCompare(au);
    return a.catalogIndex - b.catalogIndex;
  }

  /*
   * 같은 기본 제품명 묶음 안에서 "실제 원산지"가 다른 레코드들을 originOptions[]로 만듭니다.
   * 반환: { options, defaultOptionKey, originKind, diffSlots } 또는 null(원산지 차이 없음).
   */
  function buildOriginOptionsForGroup(gEntries, rep) {
    var live = gEntries.filter(function (e) { return !e.mergedIntoProductId; });
    if (live.length < 2) return null;

    var sortedByPriority = live.slice().sort(compareRepresentative);
    var bySig = {};
    var sigOrder = [];
    sortedByPriority.forEach(function (e) {
      if (!bySig[e.originSignature]) {
        bySig[e.originSignature] = e;
        sigOrder.push(e.originSignature);
      }
    });
    if (sigOrder.length < 2) return null;

    var optRecords = sigOrder.map(function (sig) { return bySig[sig]; });

    var maxSlots = 5;
    live.forEach(function (e) {
      var arr = e.raw && Array.isArray(e.raw.origins) ? e.raw.origins : [];
      if (arr.length > maxSlots) maxSlots = arr.length;
    });
    var diffSlots = [];
    for (var i = 0; i < maxSlots; i++) {
      var seen = {};
      var distinct = 0;
      optRecords.forEach(function (e) {
        var key = parseOriginSlot(slotRaw(e, i)).normalized;
        if (!seen[key]) { seen[key] = true; distinct++; }
      });
      if (distinct > 1) diffSlots.push(i);
    }

    var simple = diffSlots.length === 1;
    var labelInfo = {};
    if (simple) {
      var slot = diffSlots[0];
      var parsedBy = {};
      var ingSet = {};
      optRecords.forEach(function (e) {
        var pa = parseOriginSlot(slotRaw(e, slot));
        parsedBy[e.id] = pa;
        if (pa.ingredient) ingSet[pa.ingredient] = true;
      });
      var sameIng = Object.keys(ingSet).length === 1;
      var usedLabels = {};
      var labelsUnique = true;
      optRecords.forEach(function (e) {
        var pa = parsedBy[e.id];
        var ing = pa.ingredient || '원재료';
        var val = pa.value || '미입력';
        var label = ing + ': ' + val;
        var shortLabel = sameIng ? val : (ing + ' ' + val);
        if (usedLabels[label]) labelsUnique = false;
        usedLabels[label] = true;
        labelInfo[e.id] = { label: label, shortLabel: shortLabel, ingredient: ing, value: val };
      });
      if (!labelsUnique) simple = false;
    }

    if (simple) {
      /* 기본 이름(위첨자 없음) → ¹ → ² 순, 같으면 카탈로그 순 */
      optRecords.sort(function (a, b) {
        return (variantRank(a.name) - variantRank(b.name)) || (a.catalogIndex - b.catalogIndex);
      });
    } else {
      /* 복잡한 차이: 대표(기본) 버전을 맨 앞(버전 A)으로 */
      var repRec = bySig[rep.originSignature] || optRecords[0];
      optRecords.sort(function (a, b) {
        if (a.id === repRec.id) return -1;
        if (b.id === repRec.id) return 1;
        return (variantRank(a.name) - variantRank(b.name)) || (a.catalogIndex - b.catalogIndex);
      });
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      optRecords.forEach(function (e, idx) {
        var suffix = idx < letters.length ? letters.charAt(idx) : String(idx + 1);
        var parts = [];
        diffSlots.forEach(function (slot) {
          var raw = normalizeText(slotRaw(e, slot));
          if (raw) parts.push((slot + 1) + '순위 ' + raw);
        });
        labelInfo[e.id] = {
          label: '버전 ' + suffix,
          shortLabel: '버전 ' + suffix,
          diffSummary: parts.length ? ('원재료 구성 상이 · ' + parts.join(' · ')) : '원재료 구성 상이'
        };
      });
    }

    var defaultRecord = bySig[rep.originSignature] || optRecords[0];
    var defaultParsed = simple ? parseOriginSlot(slotRaw(defaultRecord, diffSlots[0])) : null;

    var options = optRecords.map(function (e) {
      var info = labelInfo[e.id];
      var diffSummary = info.diffSummary;
      if (simple && !diffSummary) {
        var pa = parseOriginSlot(slotRaw(e, diffSlots[0]));
        var ing = pa.ingredient || '원재료';
        var val = pa.value || '미입력';
        if (e.id === defaultRecord.id) diffSummary = ing + ': ' + val + ' (대표)';
        else diffSummary = ing + ': ' + ((defaultParsed && defaultParsed.value) || '대표') + ' → ' + val;
      }
      return {
        key: e.id,
        label: info.label,
        shortLabel: info.shortLabel,
        sourceId: e.id,
        sourceName: e.name,
        origins: e.origins.slice(),
        diffSummary: diffSummary || info.label,
        active: e.active,
        updatedAt: (e.raw && e.raw.updatedAt) || null,
        isDefault: e.id === defaultRecord.id,
        variantRank: variantRank(e.name)
      };
    });

    var kind = 'other';
    if (!simple) {
      kind = 'recipe';
    } else {
      var anyMango = false;
      var anyMilk = false;
      options.forEach(function (o) {
        if (o.label.indexOf('망고') >= 0) anyMango = true;
        if (o.label.indexOf('우유') >= 0) anyMilk = true;
      });
      if (anyMango) kind = 'mango';
      else if (anyMilk) kind = 'milk';
    }

    return {
      options: options,
      defaultOptionKey: defaultRecord.id,
      originKind: kind,
      diffSlots: diffSlots
    };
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

    /* 같은 이름이 여러 개(중단·병합 제품)면 활성·발주표 표시 제품을 대표로 우선 (기존 순서 유지) */
    var indexedRaw = [];
    rawProducts.forEach(function (p, i) {
      if (p && typeof p === 'object' && p.id) indexedRaw.push({ p: p, i: i });
    });
    var orderedRaw = indexedRaw.slice().sort(function (a, b) {
      return (priorityScore(b.p) - priorityScore(a.p)) || (a.i - b.i);
    });
    var entries = orderedRaw.map(function (x) { return makeEntry(x.p, storeMap, x.i); });

    var groupMap = {};
    var groupOrder = [];
    entries.forEach(function (e) {
      if (!groupMap[e.originKey]) {
        groupMap[e.originKey] = [];
        groupOrder.push(e.originKey);
      }
      groupMap[e.originKey].push(e);
    });

    var byId = {};
    var byName = {};
    var byCompact = {};
    var byAlias = {};
    var byBrand = {};
    var canonicalProducts = [];
    var originGroups = [];

    groupOrder.forEach(function (key) {
      var gEntries = groupMap[key];
      var rep = gEntries.slice().sort(compareRepresentative)[0];
      var built = buildOriginOptionsForGroup(gEntries, rep);
      var options = built ? built.options : [];
      var defaultOptionKey = built ? built.defaultOptionKey : '';
      var kind = built ? built.originKind : '';
      var canonicalName = stripOriginSuffix(rep.name) || rep.name;
      rep.canonicalName = canonicalName;

      gEntries.forEach(function (e) {
        e.canonicalId = rep.id;
        e.canonicalName = canonicalName;
        e.originOptions = options;
        e.defaultOptionKey = defaultOptionKey;
        e.originKind = kind;
        e.isOriginVariant = e.id !== rep.id;
        if (e.id !== rep.id && e.normName && e.normName !== rep.normName) {
          rep.originVariantNames[e.normName] = e.id;
        }
        byId[e.id] = e;
      });
      canonicalProducts.push(rep);
      if (options.length >= 2) originGroups.push(rep);

      gEntries.forEach(function (e) {
        var nk = normalizeName(e.name);
        if (nk && !byName[nk]) byName[nk] = rep;
        var bk = normalizeName(e.baseName);
        if (bk && !byName[bk]) byName[bk] = rep;
        var ck = compactKey(e.name);
        if (ck && !byCompact[ck]) byCompact[ck] = rep;
        var cbk = compactKey(e.baseName);
        if (cbk && !byCompact[cbk]) byCompact[cbk] = rep;
        var brandless = compactKey(normalizeBrandAlias(e.baseName || e.name));
        if (brandless && !byBrand[brandless]) byBrand[brandless] = rep;
        var brandlessFull = compactKey(normalizeBrandAlias(e.name));
        if (brandlessFull && !byBrand[brandlessFull]) byBrand[brandlessFull] = rep;
        e.aliases.forEach(function (alias) {
          var nkA = normalizeName(alias);
          if (nkA && !byName[nkA]) byName[nkA] = rep;
          var ckA = compactKey(alias);
          if (ckA && !byAlias[ckA]) byAlias[ckA] = rep;
          var bkA = compactKey(normalizeBrandAlias(alias));
          if (bkA && !byBrand[bkA]) byBrand[bkA] = rep;
        });
      });
    });

    /*
     * 약칭(orderName · productionName) 별칭 인덱스.
     * 실제 제품명을 먼저 전부 등록한 뒤라, 제품명과 겹치는 약칭은 제품명 쪽이 우선합니다.
     * 예) 쌀카스테라(p0001)의 orderName '밀봉' → '밀봉' 검색/조회로도 같은 제품(p0001)이 연결됩니다.
     */
    entries.forEach(function (e) {
      var rep = byId[e.canonicalId] || e;
      [e.orderName, e.productionName].forEach(function (alias) {
        if (!alias || alias === e.name || alias === rep.name) return;
        var nkA = normalizeName(alias);
        if (nkA && !byName[nkA]) byName[nkA] = rep;
        var ckA = compactKey(alias);
        if (ckA && !byCompact[ckA]) byCompact[ckA] = rep;
        if (ckA && !byAlias[ckA]) byAlias[ckA] = rep;
        var bkA = compactKey(normalizeBrandAlias(alias));
        if (bkA && !byBrand[bkA]) byBrand[bkA] = rep;
      });
    });

    var index = {
      catalog: c,
      stores: stores,
      storeMap: storeMap,
      products: entries,
      canonicalProducts: canonicalProducts,
      originGroups: originGroups,
      byId: byId,
      byName: byName,
      byCompact: byCompact,
      byAlias: byAlias,
      byBrand: byBrand
    };
    LAST_INDEX = index;
    return index;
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
      canonicalId: entry.canonicalId || entry.id,
      name: entry.canonicalName || entry.name,
      displayName: entry.canonicalName || entry.name,
      rawName: entry.name,
      orderName: entry.orderName || '',
      productionName: entry.productionName || '',
      orderDisplayName: entry.orderName || entry.canonicalName || entry.name,
      productionDisplayName: entry.productionName || entry.canonicalName || entry.name,
      price: entry.price,
      category: entry.category,
      origin: entry.origin,
      origins: entry.origins,
      originOptions: entry.originOptions || [],
      defaultOptionKey: entry.defaultOptionKey || '',
      originKind: entry.originKind || '',
      isOriginVariant: entry.id !== (entry.canonicalId || entry.id),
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
    if (!index || !query) return [];
    var source = index.canonicalProducts || index.products || [];
    var q = normalizeText(query);
    if (!q) return [];
    var out = [];
    for (var i = 0; i < source.length; i++) {
      var e = source[i];
      /* 추가 재료/과일/맛 수식어가 붙은 합성어는 유사 후보에서도 제외 (딸기 몽블랑 ↛ 몽블랑) */
      if (hasDifferentCompoundModifier(q, e.canonicalName || e.name)) continue;
      var score = similarity(q, e.canonicalName || e.name);
      if (score < 0.72 && e.baseName && e.baseName !== e.name) score = Math.max(score, similarity(q, e.baseName));
      if (e.orderName) score = Math.max(score, similarity(q, e.orderName));
      if (e.productionName) score = Math.max(score, similarity(q, e.productionName));
      if (e.aliases && e.aliases.length) {
        for (var j = 0; j < e.aliases.length; j++) {
          var aliasName = e.aliases[j];
          if (hasDifferentCompoundModifier(q, aliasName)) continue;
          var as = similarity(q, aliasName);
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
      var e = x.entry;
      var active = getActiveOrigin(e);
      return {
        score: x.score,
        id: e.id,
        name: e.canonicalName || e.name,
        rawName: e.name,
        category: e.category,
        price: e.price,
        origin: active ? active.originText : e.origin,
        originLabel: active && active.options && active.options.length > 1 ? active.label : '',
        originOptions: e.originOptions || [],
        stores: e.stores
      };
    });
  }

  /*
   * resolveProduct(index, nameOrQuery)
   * 1) 정확한 이름  2) 별칭(브랜드 접두어 별칭 포함)  3) 공백·문장부호 제거 비교
   * 4) 원산지 변형 이름(¹/²) → 대표 제품 1개  5) 마스터에 없으면 미연결 + 유사 후보
   */
  function resolveProduct(index, query) {
    if (!index) return emptyResult(query, []);
    var raw = normalizeText(query);
    if (!raw) return emptyResult(query, []);
    var nk = normalizeName(raw);
    var ck = compactKey(raw);

    var hit = index.byName[nk];
    if (hit) {
      var hitCanon = normalizeName(hit.canonicalName || hit.name);
      if (hit.name === raw || hit.normName === nk || hitCanon === nk) return publicEntry(hit, 'exact');
      if (hit.originVariantNames && hit.originVariantNames[nk]) return publicEntry(hit, 'origin');
      return publicEntry(hit, 'alias');
    }

    if (ck) {
      var aliasHit = index.byAlias[ck];
      if (aliasHit) return publicEntry(aliasHit, 'alias');
      var compactHit = index.byCompact[ck];
      if (compactHit) return publicEntry(compactHit, 'normalized');
      var brandHit = index.byBrand[compactKey(normalizeBrandAlias(raw))];
      if (brandHit) {
        if (normalizeName(brandHit.canonicalName || brandHit.name) === nk) return publicEntry(brandHit, 'exact');
        return publicEntry(brandHit, 'alias');
      }
    }

    /* 제품 id 로도 조회 가능 */
    if (index.byId[raw]) {
      var byIdEntry = index.byId[raw];
      var canonicalEntry = index.byId[byIdEntry.canonicalId] || byIdEntry;
      return publicEntry(canonicalEntry, 'id');
    }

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
      var name = e.canonicalName || e.name;
      if (e.normName === nk || normalizeName(name) === nk) { score = 100; matchType = 'exact'; }
      else if (e.compact && e.compact === ck) { score = 95; matchType = 'normalized'; }
      else if (e.normName.indexOf(nk) === 0 || normalizeName(name).indexOf(nk) === 0) { score = 85; matchType = 'prefix'; }
      else if (e.normName.indexOf(nk) >= 0 || normalizeName(name).indexOf(nk) >= 0) { score = 75; matchType = 'contains'; }
      else if (e.compact && ck && e.compact.indexOf(ck) >= 0) { score = 70; matchType = 'contains'; }
      if (!score && e.aliases.length) {
        for (var j = 0; j < e.aliases.length; j++) {
          var an = normalizeName(e.aliases[j]);
          if (an === nk) { score = 90; matchType = 'alias'; break; }
          if (an.indexOf(nk) >= 0) { score = 65; matchType = 'alias'; break; }
        }
      }
      if (!score) {
        var abbrs = [e.orderName, e.productionName];
        for (var a = 0; a < abbrs.length; a++) {
          if (!abbrs[a]) continue;
          var abn = normalizeName(abbrs[a]);
          if (abn === nk) { score = 90; matchType = 'alias'; break; }
          if (abn.indexOf(nk) >= 0) { score = 65; matchType = 'alias'; break; }
        }
      }
      if (!score && compactKey(normalizeBrandAlias(name)) === compactKey(normalizeBrandAlias(raw))) {
        score = 88; matchType = 'alias';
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
      return String(a.entry.canonicalName || a.entry.name).localeCompare(String(b.entry.canonicalName || b.entry.name), 'ko');
    });
    return out.slice(0, limit);
  }

  function formatPrice(price) {
    var n = Number(price) || 0;
    if (n <= 0) return '가격 미입력';
    return '₩' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* ---------------- 현재 선택된 원산지 버전 조회 ---------------- */

  function resolveProductRef(product) {
    if (typeof product === 'string') {
      var idx = LAST_INDEX;
      if (idx && idx.byId[product]) return idx.byId[product];
      return null;
    }
    return product && typeof product === 'object' ? product : null;
  }

  /*
   * getActiveOrigin(product)
   * product: 제품 entry · resolveProduct 결과 · 제품 id 문자열
   * 반환: { canonicalId, optionKey, label, shortLabel, origins, originText, labelText, options, selected, isDefault, option }
   */
  function getActiveOrigin(product) {
    var p = resolveProductRef(product);
    if (!p) return null;
    var options = Array.isArray(p.originOptions) ? p.originOptions : [];
    var canonicalId = p.canonicalId || p.id || '';
    var origins = originList(p.origins);
    var displayName = p.canonicalName || p.name || '';
    var option = null;
    var explicit = false;

    if (options.length) {
      var map = getOriginSelection();
      var wanted = map[canonicalId];
      if (wanted) {
        for (var i = 0; i < options.length; i++) {
          if (options[i].key === wanted) { option = options[i]; explicit = true; break; }
        }
      }
      if (!option) {
        var defKey = p.defaultOptionKey || '';
        for (var j = 0; j < options.length; j++) {
          if (options[j].isDefault || (defKey && options[j].key === defKey)) { option = options[j]; break; }
        }
      }
      if (!option) option = options[0];
      if (option) origins = originList(option.origins);
    }

    var originText = origins.length ? origins.join(' / ') : '원산지 미입력';
    return {
      canonicalId: canonicalId,
      optionKey: option ? option.key : '',
      label: option ? option.label : '',
      shortLabel: option ? option.shortLabel : '',
      origins: origins,
      originText: originText,
      labelText: buildOriginLabelText(displayName, origins),
      options: options,
      option: option,
      selected: explicit,
      isDefault: !!option && !explicit,
      displayName: displayName
    };
  }

  /*
   * getPreview(resolved)
   * 화면 표시용 요약. 원산지가 비어 있으면 "원산지 미입력"으로 안내합니다.
   * 다중 원산지 제품은 현재 선택된 버전 라벨(originLabel)과 이름표 문구(labelText)도 함께 돌려줍니다.
   */
  function getPreview(resolved) {
    if (!resolved || !resolved.found) {
      return {
        linked: false,
        title: resolved && resolved.query ? resolved.query : '',
        displayName: resolved && resolved.query ? resolved.query : '',
        orderName: '',
        productionName: '',
        orderDisplayName: '',
        productionDisplayName: '',
        badge: '미연결',
        priceText: '',
        originText: '',
        originLabel: '',
        originShortLabel: '',
        originOptionKey: '',
        originIsExplicit: false,
        originOptions: [],
        originCount: 0,
        labelText: '',
        allergensText: '',
        categoryText: '',
        storesText: '',
        suggestions: (resolved && resolved.suggestions) || []
      };
    }
    var active = getActiveOrigin(resolved);
    var origins = active ? active.origins : originList(resolved.origins);
    var originText = origins.length ? origins.join(' / ') : '원산지 미입력';
    var hasOptions = !!(active && active.options && active.options.length > 1);
    var badge;
    if (resolved.match === 'exact') badge = '제품 마스터 연결';
    else if (resolved.match === 'normalized') badge = '이름 정규화 연결';
    else if (resolved.match === 'origin') badge = '원산지 변형 연결';
    else if (resolved.match === 'alias') badge = '별칭 연결';
    else badge = '제품 마스터 연결';
    return {
      linked: true,
      match: resolved.match,
      id: resolved.id,
      canonicalId: resolved.canonicalId || resolved.id,
      title: resolved.name,
      displayName: resolved.name,
      rawTitle: resolved.rawName || resolved.name,
      orderName: resolved.orderName || '',
      productionName: resolved.productionName || '',
      orderDisplayName: resolved.orderName || resolved.name,
      productionDisplayName: resolved.productionName || resolved.name,
      badge: badge,
      priceText: formatPrice(resolved.price),
      originText: originText,
      originLabel: hasOptions ? active.label : '',
      originShortLabel: hasOptions ? active.shortLabel : '',
      originOptionKey: active ? active.optionKey : '',
      originIsExplicit: !!(active && active.selected),
      originOptions: active ? active.options : [],
      originCount: active ? active.options.length : 0,
      labelText: active ? active.labelText : buildOriginLabelText(resolved.name, origins),
      allergensText: resolved.allergens || '알레르기 정보 없음',
      categoryText: resolved.category || '미분류',
      storesText: (resolved.stores && resolved.stores.length) ? resolved.stores.join(' · ') : '지정된 지점 없음',
      suggestions: []
    };
  }

  /* 선택 내역 JSON 내보내기용 (운영 DB 일괄 반영 전 검토·백업) */
  function buildOriginExport(index) {
    var idx = index || LAST_INDEX;
    var groups = (idx && idx.originGroups) || [];
    var map = getOriginSelection();
    var rows = [];
    groups.forEach(function (rep) {
      var active = getActiveOrigin(rep);
      if (!active) return;
      var cid = rep.canonicalId || rep.id;
      rows.push({
        canonicalId: cid,
        name: rep.canonicalName || rep.name,
        category: rep.category,
        price: rep.price,
        optionKey: active.optionKey,
        optionLabel: active.label,
        sourceId: active.option ? active.option.sourceId : cid,
        sourceName: active.option ? active.option.sourceName : rep.name,
        origins: active.origins.slice(),
        originText: active.originText,
        labelText: active.labelText,
        explicit: !!map[cid]
      });
    });
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      storageKey: ORIGIN_SELECTION_KEY,
      realtime: originRealtimeAvailable(),
      note: originRealtimeAvailable()
        ? '실시간 동기화 · shared/catalog/originSelection 선택값 기준'
        : 'v2 미리보기 · localStorage 선택값 기준 · 운영 DB(main)에는 쓰지 않음',
      overrides: map,
      selections: rows
    };
  }

  /* Firebase 연결이 있으면 로드 시 바로 원산지 선택값 실시간 구독을 시작합니다 (읽기 전용 · 자동 write 0건). */
  startOriginSelectionSync();

  WS.products = {
    ORIGIN_SELECTION_KEY: ORIGIN_SELECTION_KEY,
    ORIGIN_SELECTION_PATH: ORIGIN_SELECTION_PATH,
    originSelectionPath: originSelectionPath,
    isOriginRealtime: isOriginRealtime,
    canManageOriginSelection: canManageOriginSelection,
    subscribeOriginSelection: subscribeOriginSelection,
    getOriginSyncState: originSyncState,
    saveOriginSelection: saveOriginSelection,
    normalizeText: normalizeText,
    normalizeName: normalizeName,
    compactKey: compactKey,
    hasUnstableChars: hasUnstableChars,
    stripOriginSuffix: stripOriginSuffix,
    normalizeBrandAlias: normalizeBrandAlias,
    parseOriginSlot: parseOriginSlot,
    originSignature: originSignature,
    hasAddedHangulModifier: hasAddedHangulModifier,
    hasDifferentCompoundModifier: hasDifferentCompoundModifier,
    buildProductIndex: buildProductIndex,
    resolveProduct: resolveProduct,
    searchProducts: searchProducts,
    suggestProducts: suggestProducts,
    similarity: similarity,
    getPreview: getPreview,
    formatPrice: formatPrice,
    getOriginSelection: getOriginSelection,
    getSelectedOrigins: getOriginSelection,
    setOriginSelection: setOriginSelection,
    selectOrigin: setOriginSelection,
    clearOriginSelection: clearOriginSelection,
    getActiveOrigin: getActiveOrigin,
    buildOriginLabelText: buildOriginLabelText,
    buildOriginExport: buildOriginExport
  };
})();
