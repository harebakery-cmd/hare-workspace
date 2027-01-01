/*
 * HARE,HARE 업무 포털 — 데이터 계층
 * ------------------------------------------------------------
 * 1) Firebase 초기화 및 Realtime Database 래퍼
 * 2) 기존 공지사항(bulletin) · 일정(calendarEvents) · 전달사항(ticker) 연결
 * 3) 회원 신청(requests) · 승인 프로필(profiles) 연결
 * 4) products / ingredients / recipes / storeRules 4-테이블 마스터 구조 헬퍼
 *
 * 주의: 현재 Firebase 규칙(FIREBASE-IDENTITY-RULES.md)은 hareharePortal/shared/*
 *       경로만 열려 있습니다. 4-테이블 마스터는 아직 로컬 구조 헬퍼이며,
 *       Firebase에 저장하려면 별도 규칙 추가가 필요합니다. (README-SKELETON.md 참고)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config;
  var P = cfg.paths;

  /* ---------- 1) Firebase 초기화 ---------- */
  var app = null, auth = null, db = null, bootError = '';
  try {
    if (!window.firebase) throw new Error('Firebase SDK를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');
    if (firebase.apps && firebase.apps.length) app = firebase.app();
    else app = firebase.initializeApp(cfg.firebase);
    auth = firebase.auth();
    db = firebase.database();
  } catch (err) {
    bootError = err && err.message ? err.message : String(err);
    if (window.console && console.error) console.error('[hare-ws] Firebase 초기화 실패', err);
  }

  WS.fb = { app: app, auth: auth, db: db, error: bootError };

  function requireDb() {
    if (!db) throw new Error(bootError || 'Firebase에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.');
    return db;
  }

  /* ---------- 2) Realtime Database 저수준 래퍼 ---------- */
  function r(path) { return requireDb().ref(path); }
  function get(path) { return r(path).once('value').then(function (snap) { return snap.val(); }); }
  function set(path, value) { return r(path).set(value); }
  function update(path, value) { return r(path).update(value); }
  function remove(path) { return r(path).remove(); }
  function push(path) { return r(path).push(); }

  /*
   * Realtime 구독. 반환값(cleanup)을 호출하면 리스너를 해제합니다.
   * path가 함수이면 현재 db로 경로를 계산합니다? (불필요) — 문자열 경로만 사용합니다.
   */
  function onValue(path, cb, errCb) {
    if (!db) {
      if (errCb) errCb(new Error(bootError || 'Firebase에 연결하지 못했습니다.'));
      return function () {};
    }
    var ref = db.ref(path);
    var handler = function (snap) { cb(snap.val()); };
    var onError = function (err) { if (errCb) errCb(err); };
    ref.on('value', handler, onError);
    return function () { ref.off('value', handler); };
  }

  /* 키를 uid로 유지한 목록으로 정규화 (profiles/requests용) */
  function toKeyedList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(function (row, i) {
        return row && typeof row === 'object' ? Object.assign({ uid: String(i) }, row) : null;
      }).filter(function (x) { return x; });
    }
    if (typeof raw !== 'object') return [];
    return Object.keys(raw).map(function (key) {
      var row = raw[key];
      if (!row || typeof row !== 'object') return null;
      return Object.assign({ uid: key }, row);
    }).filter(function (x) { return x; });
  }

  function listFrom(raw) { return WS.util.toList(raw); }

  /* ---------- 3) 기존 공지사항 · 일정 · 전달사항 ---------- */
  function subscribeTicker(cb, errCb) {
    return onValue(P.ticker, function (raw) { cb(listFrom(raw)); }, errCb);
  }

  function subscribeBulletin(cb, errCb) {
    return onValue(P.bulletin, function (raw) {
      var rows = listFrom(raw).filter(function (x) { return x && x.id && x.title; });
      rows.sort(function (a, b) {
        return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
      });
      cb(rows);
    }, errCb);
  }

  /* id가 있으면 수정(update), 없으면 새 글(push + id 포함 set) */
  function saveBulletin(id, data) {
    var ref = requireDb().ref(P.bulletin);
    if (id) {
      return ref.child(id).update(data).then(function () { return id; });
    }
    var child = ref.push();
    return child.set(Object.assign({ id: child.key }, data)).then(function () { return child.key; });
  }

  function deleteBulletin(id) {
    return requireDb().ref(P.bulletin).child(id).remove();
  }

  function subscribeCalendarEvents(cb, errCb) {
    return onValue(P.calendarEvents, function (raw) { cb(listFrom(raw)); }, errCb);
  }

  /* 일정 저장: 기존 형식 { date, time, title, description, createdAt, updatedAt } 그대로 사용 */
  function saveCalendarEvent(id, payload) {
    var ref = id ? requireDb().ref(P.calendarEvents).child(id) : requireDb().ref(P.calendarEvents).push();
    var now = new Date().toISOString();
    var data = {
      date: String(payload.date || ''),
      time: String(payload.time || ''),
      title: String(payload.title || '').trim(),
      description: String(payload.description || '').trim(),
      createdAt: payload.createdAt || now,
      updatedAt: payload.updatedAt || now
    };
    return ref.set(data).then(function () { return ref.key || id; });
  }

  function deleteCalendarEvent(id) {
    return requireDb().ref(P.calendarEvents).child(id).remove();
  }

  /* ---------- 4) 회원 신청(requests) · 승인 프로필(profiles) ---------- */
  function getProfile(uid) { return get(P.identityProfiles + '/' + uid); }
  function getRequest(uid) { return get(P.identityRequests + '/' + uid); }

  function subscribeRequests(cb, errCb) {
    return onValue(P.identityRequests, function (raw) {
      var rows = toKeyedList(raw).filter(function (x) { return x && x.status === 'pending'; });
      rows.sort(function (a, b) { return Number(a.createdAt || 0) - Number(b.createdAt || 0); });
      cb(rows);
    }, errCb);
  }

  function subscribeProfiles(cb, errCb) {
    return onValue(P.identityProfiles, function (raw) {
      var rows = toKeyedList(raw);
      rows.sort(function (a, b) { return String(a.id || '').localeCompare(String(b.id || '')); });
      cb(rows);
    }, errCb);
  }

  function setProfile(uid, profile) {
    return requireDb().ref(P.identityProfiles + '/' + uid).set(profile);
  }

  function setProfileActive(uid, active) {
    return requireDb().ref(P.identityProfiles + '/' + uid + '/active').set(active === true);
  }

  function setProfileRole(uid, role) {
    return requireDb().ref(P.identityProfiles + '/' + uid + '/role').set(String(role || ''));
  }

  /* ---------- 게시판별 열람 권한 (shared/catalog/boardPermissions) ---------- */
  /* 공개 읽기 · 관리자 쓰기 규칙 아래 자식 노드 — 읽기는 비로그인도 가능, 쓰기는 관리자만 */
  function subscribeBoardPermissions(cb, errCb) {
    return onValue(P.catalogBoardPermissions, function (raw) { cb(raw || null); }, errCb);
  }

  function getBoardPermissions() { return get(P.catalogBoardPermissions); }

  function setBoardPermissions(map) {
    return requireDb().ref(P.catalogBoardPermissions).set(map);
  }

  /* 신청 문서 삭제 (현재 규칙상 status를 바꿀 수 없어 승인·거절 시 문서를 정리합니다) */
  function removeRequest(uid) {
    return requireDb().ref(P.identityRequests + '/' + uid).remove();
  }

  /* ---------- 5) 4-테이블 마스터 구조 헬퍼 ---------- */
  /* products · ingredients · recipes · storeRules */
  var MASTER_TABLES = ['products', 'ingredients', 'recipes', 'storeRules'];

  function normalizeProduct(input) {
    var p = input || {};
    var price = Number(p.price);
    return {
      id: p.id || '',
      name: p.name || '',
      labelName: p.labelName || p.name || '',
      price: isFinite(price) ? price : 0,
      category: p.category || '',
      storeIds: Array.isArray(p.storeIds) ? p.storeIds.slice() : [],
      allergens: Array.isArray(p.allergens) ? p.allergens.slice() : [],
      originProfiles: Array.isArray(p.originProfiles) ? p.originProfiles.slice() : [],
      recipe: Array.isArray(p.recipe) ? p.recipe.slice() : [],
      imageUrl: p.imageUrl || '',
      active: p.active !== false,
      sourceRefs: p.sourceRefs && typeof p.sourceRefs === 'object' ? Object.assign({}, p.sourceRefs) : {},
      updatedAt: p.updatedAt || null
    };
  }

  function normalizeIngredient(input) {
    var i = input || {};
    return {
      id: i.id || '',
      name: i.name || '',
      allergens: Array.isArray(i.allergens) ? i.allergens.slice() : [],
      originHistory: Array.isArray(i.originHistory) ? i.originHistory.slice() : [],
      updatedAt: i.updatedAt || null
    };
  }

  function normalizeRecipe(input) {
    var rec = input || {};
    var ratio = Number(rec.ratio);
    return {
      id: rec.id || '',
      productId: rec.productId || '',
      ingredientId: rec.ingredientId || '',
      ratio: isFinite(ratio) ? ratio : 0,
      updatedAt: rec.updatedAt || null
    };
  }

  function normalizeStoreRule(input) {
    var s = input || {};
    return {
      id: s.id || '',
      name: s.name || '',
      active: s.active !== false,
      orderEnabled: s.orderEnabled !== false,
      note: s.note || '',
      updatedAt: s.updatedAt || null
    };
  }

  var NORMALIZERS = {
    products: normalizeProduct,
    ingredients: normalizeIngredient,
    recipes: normalizeRecipe,
    storeRules: normalizeStoreRule
  };

  function seedStoreRules() {
    var rules = {};
    cfg.stores.forEach(function (store) {
      rules[store.id] = normalizeStoreRule({ id: store.id, name: store.name });
    });
    return rules;
  }

  /* 빈 마스터 구조 (storeRules는 설정의 점포 6곳으로 기본 채움) */
  function emptyMaster() {
    return {
      version: 1,
      products: {},
      ingredients: {},
      recipes: {},
      storeRules: seedStoreRules(),
      updatedAt: null
    };
  }

  function newId(prefix) {
    var random = '';
    try {
      if (window.crypto && crypto.randomUUID) random = crypto.randomUUID().replace(/-/g, '');
    } catch (e) { random = ''; }
    if (!random) random = String(Date.now()) + Math.random().toString(16).slice(2);
    return (prefix || 'id') + '-' + random.slice(0, 12);
  }

  /* 마스터 객체에 레코드 하나를 정규화해 넣은 새 객체를 반환 (불변 갱신) */
  function putRecord(master, table, record) {
    if (MASTER_TABLES.indexOf(table) < 0) throw new Error('알 수 없는 마스터 테이블: ' + table);
    var normalize = NORMALIZERS[table];
    var row = normalize(record);
    if (!row.id) row.id = newId(table.slice(0, 3));
    var next = Object.assign({}, master);
    next[table] = Object.assign({}, master[table] || {});
    next[table][row.id] = row;
    return next;
  }

  function listRecords(master, table) {
    if (MASTER_TABLES.indexOf(table) < 0) throw new Error('알 수 없는 마스터 테이블: ' + table);
    var map = (master && master[table]) || {};
    return Object.keys(map).map(function (key) { return map[key]; });
  }

  /* 날짜 기준 가장 최근 원산지 이력 (PRODUCT_IDENTITY.md 규칙) */
  function latestOrigin(history, at) {
    var date = at || (WS.util ? WS.util.todayKST() : '');
    return (history || []).filter(function (h) {
      return h && h.effectiveDate && h.effectiveDate <= date;
    }).sort(function (a, b) {
      return String(b.effectiveDate).localeCompare(String(a.effectiveDate));
    })[0] || null;
  }

  /* ---------- export ---------- */
  WS.store = {
    /* 저수준 */
    db: db, auth: auth, ref: r,
    r: r, get: get, set: set, update: update, remove: remove, push: push,
    onValue: onValue, toKeyedList: toKeyedList,
    /* 공지 · 일정 · 전달사항 */
    subscribeTicker: subscribeTicker,
    subscribeBulletin: subscribeBulletin,
    saveBulletin: saveBulletin,
    deleteBulletin: deleteBulletin,
    subscribeCalendarEvents: subscribeCalendarEvents,
    saveCalendarEvent: saveCalendarEvent,
    deleteCalendarEvent: deleteCalendarEvent,
    /* 회원 신청 · 승인 */
    getProfile: getProfile,
    getRequest: getRequest,
    subscribeRequests: subscribeRequests,
    subscribeProfiles: subscribeProfiles,
    setProfile: setProfile,
    setProfileActive: setProfileActive,
    setProfileRole: setProfileRole,
    removeRequest: removeRequest,
    /* 게시판별 열람 권한 */
    subscribeBoardPermissions: subscribeBoardPermissions,
    getBoardPermissions: getBoardPermissions,
    setBoardPermissions: setBoardPermissions,
    /* 4-테이블 마스터 */
    master: {
      tables: MASTER_TABLES.slice(),
      empty: emptyMaster,
      newId: newId,
      put: putRecord,
      list: listRecords,
      latestOrigin: latestOrigin,
      normalizeProduct: normalizeProduct,
      normalizeIngredient: normalizeIngredient,
      normalizeRecipe: normalizeRecipe,
      normalizeStoreRule: normalizeStoreRule,
      seedStoreRules: seedStoreRules
    }
  };
})();
