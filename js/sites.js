/*
 * 공통 사업장(매장 · 공장) · 파트 마스터 — js/sites.js
 * ------------------------------------------------------------
 * 스케줄(매장/공장)과 생산일지(분류)가 함께 쓰는 단일 사업장·파트 목록입니다.
 *
 *  · 매장 기본 6곳(kind: 'store') : config.stores의 id/이름 그대로 (다른 화면 호환 100%)
 *      둔산점(dunsan) · 갤러리아점(galleria) · 도안점(doan) · 유성점(yuseong) · 건양대병원점(kundae) · 둔곡점(dungok)
 *  · 공장 기본 4곳(kind: 'factory') : config.factories
 *      도안(factory-doan)  — 파트 빵,파이1 · 빵,파이2 · 케익
 *      둔산(factory-dunsan) — 파트 1개(구분 없음)
 *      갤러리아(factory-galleria) — 파트 1개(구분 없음)
 *      둔곡(factory-dungok) — 파트 빵,파이1 · 빵,파이2 · 케익 · 쿠키,쨈 · 다대파트 · 선물용 및 다대 (실제 catData 기준)
 *    각 파트의 `category`는 생산일지 분류 키(예: '도안(빵,파이1)')와 같은 이름입니다.
 *    새 공장/파트를 추가하면 category가 '공장명(파트명)'으로 만들어지고,
 *    생산일지 화면이 이 마스터의 추가 분류를 분류 그리드에 병합해 보여 줍니다(운영 DB 원본은 건드리지 않음).
 *
 *  · 저장: WS.store.db(Firebase Realtime Database)가 연결된 정식 환경에서는
 *          hareharePortal/shared/sites 를 실시간 onValue 로 구독하고, 최고관리자(hare01)가
 *          추가·수정·숨김 저장할 때만 Firebase DB에 기록합니다.
 *          DB가 비어 있으면(null) 메모리 기본값(매장 6 + 공장 4 · 실제 19개 분류 매핑)을 그대로
 *          표시하고 자동으로 DB에 write하지 않습니다(최고관리자가 처음 저장할 때 기록).
 *          단위 테스트·오프라인(WS.store.db 없음)에서는 기존 localStorage('hare-ws-sites-v2')
 *          미리보기 저장으로 그대로 동작합니다.
 *  · 권한: 매장·공장·파트 추가/이름 수정/숨김은 최고관리자(hare01 = account.isRoot === true) 전용.
 *          Firebase 보안 규칙도 최고관리자 UID(auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2')만 쓰기를 허용합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config || {};

  var STORAGE_KEY = 'hare-ws-sites-v2';
  var FUTURE_BASE_PATH = (cfg.paths && cfg.paths.sites) || 'hareharePortal/shared/sites';
  var PREVIEW_LABEL = '미리보기 · 이 기기 저장';
  var REALTIME_LABEL = '실시간 동기화';
  var fbMaster = null;
  var MAX_NAME_LEN = 30;
  var MAX_PART_NAME_LEN = 40;
  var MAX_PARTS_PER_FACTORY = 24;
  var ROOT_ONLY_MESSAGE = '매장 · 공장 관리는 최고관리자(hare01)만 할 수 있습니다.';

  var seq = 0;

  function trimStr(value) {
    return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function isObject(v) {
    return !!(v && typeof v === 'object' && !Array.isArray(v));
  }

  /* 정식 Firebase 환경(WS.store.db 연결) 여부 — 단위 테스트/오프라인에서는 false */
  function firebaseAvailable() {
    var st = WS.store;
    return !!(st && st.db && typeof st.ref === 'function' && typeof st.set === 'function' && typeof st.onValue === 'function');
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v === undefined ? null : v));
  }

  /* ---------- 기본 마스터 ---------- */

  function defaultStores() {
    var list = Array.isArray(cfg.stores) && cfg.stores.length ? cfg.stores : [
      { id: 'dunsan', name: '둔산점' }, { id: 'galleria', name: '갤러리아점' }, { id: 'doan', name: '도안점' },
      { id: 'yuseong', name: '유성점' }, { id: 'kundae', name: '건양대병원점' }, { id: 'dungok', name: '둔곡점' }
    ];
    return list.map(function (s) {
      return { id: String(s.id), name: String(s.name || s.id), kind: 'store', hidden: false };
    });
  }

  function defaultFactories() {
    var list = Array.isArray(cfg.factories) && cfg.factories.length ? cfg.factories : [];
    return list.map(function (f) {
      var parts = Array.isArray(f.parts) ? f.parts : [];
      return {
        id: String(f.id), name: String(f.name || f.id), kind: 'factory', hidden: false,
        parts: parts.map(function (p, i) {
          return {
            id: String(p.id || ('part-' + f.id + '-' + (i + 1))),
            name: String(p.name || p.id || ('파트 ' + (i + 1))),
            category: String(p.category || ''),
            hidden: false
          };
        })
      };
    });
  }

  function defaultMaster() {
    return { version: 1, updatedAt: null, stores: defaultStores(), factories: defaultFactories() };
  }

  /* ---------- 정규화 ---------- */

  function normalizeStore(raw, i) {
    if (!isObject(raw)) return null;
    var id = trimStr(raw.id).slice(0, 60);
    var name = trimStr(raw.name).slice(0, MAX_NAME_LEN);
    if (!id || !name) return null;
    return { id: id, name: name, kind: 'store', hidden: raw.hidden === true };
  }

  function normalizePart(raw, factoryId, i) {
    if (!isObject(raw)) return null;
    var name = trimStr(raw.name).slice(0, MAX_PART_NAME_LEN);
    if (!name) return null;
    var id = trimStr(raw.id).slice(0, 80) || ('part-' + factoryId + '-' + (i + 1));
    return {
      id: id,
      name: name,
      category: trimStr(raw.category).slice(0, 80),
      hidden: raw.hidden === true
    };
  }

  function normalizeFactory(raw, i) {
    if (!isObject(raw)) return null;
    var id = trimStr(raw.id).slice(0, 60);
    var name = trimStr(raw.name).slice(0, MAX_NAME_LEN);
    if (!id || !name) return null;
    var rawParts = Array.isArray(raw.parts) ? raw.parts : [];
    var parts = [];
    var seen = {};
    rawParts.forEach(function (p, pi) {
      var np = normalizePart(p, id, pi);
      if (!np) return;
      while (seen[np.id]) { np.id = np.id + '-' + (pi + 1); }
      seen[np.id] = true;
      parts.push(np);
    });
    return { id: id, name: name, kind: 'factory', hidden: raw.hidden === true, parts: parts };
  }

  /* 예전·불완전한 저장값도 크래시 없이 안전하게 기본값과 병합 */
  function normalizeMaster(raw) {
    var base = defaultMaster();
    if (!isObject(raw)) return base;
    var out = { version: 1, updatedAt: raw.updatedAt || null, stores: [], factories: [] };
    var seenStore = {};
    (Array.isArray(raw.stores) ? raw.stores : []).forEach(function (s, i) {
      var ns = normalizeStore(s, i);
      if (!ns || seenStore[ns.id]) return;
      seenStore[ns.id] = true;
      out.stores.push(ns);
    });
    var seenFactory = {};
    (Array.isArray(raw.factories) ? raw.factories : []).forEach(function (f, i) {
      var nf = normalizeFactory(f, i);
      if (!nf || seenFactory[nf.id]) return;
      seenFactory[nf.id] = true;
      out.factories.push(nf);
    });
    /* 저장값에 매장/공장 목록이 통째로 비어 있으면 기본값 사용 (처음 저장 전 상태와 호환) */
    if (!out.stores.length) out.stores = base.stores;
    if (!out.factories.length && !(Array.isArray(raw.factories) && raw.factories.length)) out.factories = base.factories;
    return out;
  }

  /* ---------- 저장 (Firebase 실시간 ↔ localStorage 미리보기) ---------- */

  function loadMaster() {
    if (firebaseAvailable()) return fbMaster ? normalizeMaster(fbMaster) : defaultMaster();
    var raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
    if (!raw) return defaultMaster();
    try { return normalizeMaster(JSON.parse(raw)); } catch (e2) { return defaultMaster(); }
  }

  function saveMaster(master) {
    var norm = normalizeMaster(master);
    norm.updatedAt = new Date().toISOString();
    if (firebaseAvailable()) {
      /* 최고관리자 저장 시에만 호출됩니다(규칙이 최고관리자 UID 외 쓰기를 차단). */
      fbMaster = norm;
      try {
        return WS.store.set(FUTURE_BASE_PATH, norm);
      } catch (e) {
        return Promise.reject(e);
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(norm));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* Firebase 실시간 구독 — DB가 비어 있으면(null) 기본값을 유지하고 DB에 자동 write하지 않습니다. */
  function subscribeMaster(cb, errCb) {
    if (!firebaseAvailable()) return function () {};
    return WS.store.onValue(FUTURE_BASE_PATH, function (raw) {
      if (raw && typeof raw === 'object') fbMaster = normalizeMaster(raw);
      else fbMaster = null;
      if (cb) cb(fbMaster ? normalizeMaster(fbMaster) : defaultMaster(), { exists: !!raw });
    }, errCb);
  }

  function getMaster() {
    return loadMaster();
  }

  /* 스케줄 허브·대상 목록: 보임 처리된 매장 + 공장(보임 파트만) */
  function listTargets(master) {
    var m = master ? normalizeMaster(master) : loadMaster();
    var out = [];
    m.stores.forEach(function (s) {
      if (s.hidden) return;
      out.push({ id: s.id, name: s.name, kind: 'store', parts: [] });
    });
    m.factories.forEach(function (f) {
      if (f.hidden) return;
      out.push({
        id: f.id, name: f.name, kind: 'factory',
        parts: (f.parts || []).filter(function (p) { return !p.hidden; }).map(function (p) {
          return { id: p.id, name: p.name, category: p.category };
        })
      });
    });
    return out;
  }

  /* 생산일지 분류 키 표기 규칙: 공장명(파트명) — 예: '새공장(빵,파이1)' */
  function categoryForPart(factoryName, partName) {
    return trimStr(factoryName) + '(' + trimStr(partName) + ')';
  }

  /* ---------- 권한 ---------- */

  /* 최고관리자(hare01) 전용 — auth.js의 rootAccount만 isRoot: true */
  function canManageSites(account) {
    return !!(account && account.isRoot === true);
  }

  function denyRoot(account) {
    if (canManageSites(account)) return null;
    return ROOT_ONLY_MESSAGE;
  }

  /* ---------- id 생성 ---------- */

  function existingIds(master) {
    var ids = {};
    master.stores.forEach(function (s) { ids[s.id] = true; });
    master.factories.forEach(function (f) {
      ids[f.id] = true;
      (f.parts || []).forEach(function (p) { ids[p.id] = true; });
    });
    return ids;
  }

  function newId(prefix, ids) {
    var id;
    do {
      seq += 1;
      id = prefix + '-' + Date.now().toString(36) + '-' + seq;
    } while (ids[id]);
    ids[id] = true;
    return id;
  }

  /* ---------- 매장 추가 / 수정 / 숨김 ---------- */

  function addStore(master, input, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var name = trimStr(input && input.name).slice(0, MAX_NAME_LEN);
    if (!name) return { ok: false, error: '매장 이름을 입력하세요.' };
    var dup = master.stores.some(function (s) { return s.name === name; });
    if (dup) return { ok: false, error: '같은 이름의 매장이 이미 있습니다.' };
    var ids = existingIds(master);
    var store = { id: newId('store', ids), name: name, kind: 'store', hidden: false };
    master.stores.push(store);
    return { ok: true, store: store };
  }

  function updateStore(master, id, patch, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var store = null;
    master.stores.forEach(function (s) { if (s.id === id) store = s; });
    if (!store) return { ok: false, error: '매장을 찾을 수 없습니다.' };
    var p = patch || {};
    if (p.name !== undefined) {
      var name = trimStr(p.name).slice(0, MAX_NAME_LEN);
      if (!name) return { ok: false, error: '매장 이름을 입력하세요.' };
      var dup = master.stores.some(function (s) { return s.id !== id && s.name === name; });
      if (dup) return { ok: false, error: '같은 이름의 매장이 이미 있습니다.' };
      store.name = name;
    }
    if (p.hidden !== undefined) store.hidden = p.hidden === true;
    store.kind = 'store';
    return { ok: true, store: store };
  }

  /* ---------- 공장 추가 / 수정 / 숨김 ---------- */

  /* 파트 이름 목록 입력: 줄바꿈 · '/' · ';' 로 구분 (파트 이름 안의 쉼표 '빵,파이1' 보존) */
  function splitPartNames(text) {
    var raw = String(text === null || text === undefined ? '' : text);
    return raw.split(/[\n\r;\/]+/).map(function (x) { return trimStr(x).slice(0, MAX_PART_NAME_LEN); })
      .filter(function (x) { return !!x; });
  }

  function makePart(factoryName, name, ids) {
    return {
      id: newId('part', ids),
      name: name,
      category: categoryForPart(factoryName, name),
      hidden: false
    };
  }

  function addFactory(master, input, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var p = input || {};
    var name = trimStr(p.name).slice(0, MAX_NAME_LEN);
    if (!name) return { ok: false, error: '공장 이름을 입력하세요.' };
    var dup = master.factories.some(function (f) { return f.name === name; });
    if (dup) return { ok: false, error: '같은 이름의 공장이 이미 있습니다.' };
    var names = Array.isArray(p.parts) ? p.parts.map(function (x) { return trimStr(x).slice(0, MAX_PART_NAME_LEN); }).filter(function (x) { return !!x; }) : splitPartNames(p.partsText);
    if (names.length > MAX_PARTS_PER_FACTORY) return { ok: false, error: '파트는 한 공장에 ' + MAX_PARTS_PER_FACTORY + '개까지 추가할 수 있습니다.' };
    var seenName = {};
    var unique = [];
    names.forEach(function (n) { if (!seenName[n]) { seenName[n] = true; unique.push(n); } });
    /* 파트를 비워 두면 공장 이름 그대로 1개 파트(파트 구분 없음) */
    if (!unique.length) unique.push(name);
    var ids = existingIds(master);
    var factory = {
      id: newId('factory', ids), name: name, kind: 'factory', hidden: false,
      parts: unique.map(function (n) { return makePart(name, n, ids); })
    };
    master.factories.push(factory);
    return { ok: true, factory: factory };
  }

  function updateFactory(master, id, patch, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var factory = null;
    master.factories.forEach(function (f) { if (f.id === id) factory = f; });
    if (!factory) return { ok: false, error: '공장을 찾을 수 없습니다.' };
    var p = patch || {};
    if (p.name !== undefined) {
      var name = trimStr(p.name).slice(0, MAX_NAME_LEN);
      if (!name) return { ok: false, error: '공장 이름을 입력하세요.' };
      var dup = master.factories.some(function (f) { return f.id !== id && f.name === name; });
      if (dup) return { ok: false, error: '같은 이름의 공장이 이미 있습니다.' };
      factory.name = name;
    }
    if (p.hidden !== undefined) factory.hidden = p.hidden === true;
    factory.kind = 'factory';
    return { ok: true, factory: factory };
  }

  /* ---------- 파트 추가 / 수정 / 숨김 ---------- */

  function addPart(master, factoryId, nameInput, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var factory = null;
    master.factories.forEach(function (f) { if (f.id === factoryId) factory = f; });
    if (!factory) return { ok: false, error: '공장을 찾을 수 없습니다.' };
    var name = trimStr(nameInput).slice(0, MAX_PART_NAME_LEN);
    if (!name) return { ok: false, error: '파트 이름을 입력하세요.' };
    if ((factory.parts || []).length >= MAX_PARTS_PER_FACTORY) return { ok: false, error: '파트는 한 공장에 ' + MAX_PARTS_PER_FACTORY + '개까지 추가할 수 있습니다.' };
    var dup = (factory.parts || []).some(function (p) { return p.name === name; });
    if (dup) return { ok: false, error: '같은 이름의 파트가 이미 있습니다.' };
    var ids = existingIds(master);
    var part = makePart(factory.name, name, ids);
    if (!Array.isArray(factory.parts)) factory.parts = [];
    factory.parts.push(part);
    return { ok: true, part: part };
  }

  function updatePart(master, factoryId, partId, patch, account) {
    var deny = denyRoot(account);
    if (deny) return { ok: false, error: deny };
    var factory = null;
    master.factories.forEach(function (f) { if (f.id === factoryId) factory = f; });
    if (!factory) return { ok: false, error: '공장을 찾을 수 없습니다.' };
    var part = null;
    (factory.parts || []).forEach(function (p) { if (p.id === partId) part = p; });
    if (!part) return { ok: false, error: '파트를 찾을 수 없습니다.' };
    var p = patch || {};
    if (p.name !== undefined) {
      var name = trimStr(p.name).slice(0, MAX_PART_NAME_LEN);
      if (!name) return { ok: false, error: '파트 이름을 입력하세요.' };
      var dup = (factory.parts || []).some(function (x) { return x.id !== partId && x.name === name; });
      if (dup) return { ok: false, error: '같은 이름의 파트가 이미 있습니다.' };
      part.name = name;
      /* category(생산일지 분류 키)는 처음 만든 이름 그대로 유지해 기존 분류와의 연결을 끊지 않습니다 */
    }
    if (p.hidden !== undefined) part.hidden = p.hidden === true;
    return { ok: true, part: part };
  }

  /* ---------- 생산일지 연동 ---------- */

  /* 마스터의 (보임) 공장 파트 중 category가 있는데 생산일지 catData에 없는 것 → 추가 분류로 병합 표시 */
  function productionExtraCategories(master, existingCategories) {
    var m = master ? normalizeMaster(master) : loadMaster();
    var existing = {};
    (existingCategories || []).forEach(function (c) { existing[c] = true; });
    var out = [];
    m.factories.forEach(function (f) {
      if (f.hidden) return;
      (f.parts || []).forEach(function (p) {
        if (p.hidden) return;
        var cat = trimStr(p.category);
        if (!cat || existing[cat]) return;
        existing[cat] = true;
        out.push({ category: cat, factoryId: f.id, factoryName: f.name, partId: p.id, partName: p.name });
      });
    });
    return out;
  }

  /* Firebase 실시간 어댑터 — 경로 hareharePortal/shared/sites (공개 읽기 / 최고관리자 쓰기) */
  function createFirebaseAdapter() {
    return {
      id: 'firebase',
      async: true,
      label: REALTIME_LABEL,
      basePath: FUTURE_BASE_PATH,
      subscribe: function (cb, errCb) {
        var store = WS.store;
        if (!store || !store.onValue) {
          if (errCb) errCb(new Error('Firebase 저장소를 사용할 수 없습니다.'));
          return function () {};
        }
        return store.onValue(FUTURE_BASE_PATH, function (raw) {
          fbMaster = (raw && typeof raw === 'object') ? normalizeMaster(raw) : null;
          cb(fbMaster ? normalizeMaster(fbMaster) : defaultMaster());
        }, errCb);
      },
      saveMaster: function (master) {
        var store = WS.store;
        if (!store || !store.set) return false;
        fbMaster = normalizeMaster(master);
        return store.set(FUTURE_BASE_PATH, fbMaster);
      }
    };
  }

  WS.sites = {
    STORAGE_KEY: STORAGE_KEY,
    FUTURE_BASE_PATH: FUTURE_BASE_PATH,
    PREVIEW_LABEL: PREVIEW_LABEL,
    REALTIME_LABEL: REALTIME_LABEL,
    MAX_NAME_LEN: MAX_NAME_LEN,
    MAX_PART_NAME_LEN: MAX_PART_NAME_LEN,
    MAX_PARTS_PER_FACTORY: MAX_PARTS_PER_FACTORY,
    ROOT_ONLY_MESSAGE: ROOT_ONLY_MESSAGE,
    defaultStores: defaultStores,
    defaultFactories: defaultFactories,
    defaultMaster: defaultMaster,
    normalizeMaster: normalizeMaster,
    firebaseAvailable: firebaseAvailable,
    subscribeMaster: subscribeMaster,
    loadMaster: loadMaster,
    saveMaster: saveMaster,
    getMaster: getMaster,
    listTargets: listTargets,
    categoryForPart: categoryForPart,
    canManageSites: canManageSites,
    splitPartNames: splitPartNames,
    addStore: addStore,
    updateStore: updateStore,
    addFactory: addFactory,
    updateFactory: updateFactory,
    addPart: addPart,
    updatePart: updatePart,
    productionExtraCategories: productionExtraCategories,
    createFirebaseAdapter: createFirebaseAdapter,
    trimStr: trimStr,
    clone: clone
  };
})();
