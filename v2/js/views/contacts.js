/*
 * 직원 연락처 및 서류 — js/views/contacts.js
 * ------------------------------------------------------------
 * 점포를 크게 6곳(공통 사업장 마스터 js/sites.js 의 kind === 'store')으로 나누어
 *   · 사업자 정보(상호 · 대표자 · 사업자등록번호 · 개업일 · 업태/종목 · 주소 · 매장 전화)
 *   · 통장 / 계좌 정보(은행 · 계좌번호 · 예금주 · 정산 메모)
 *   · 서류 / 참고 자료(제목 + 메모 + 외부 링크 + 선택적 이미지 미리보기)
 *   · 담당자 연락처(직급 · 이름 · 연락처 · 메모)
 * 를 한 화면에서 조회하고, 담당자(행·카드·번호)를 누르면 바로
 *   📞 전화 걸기(tel:) · 💬 문자 보내기(sms:) · 📋 번호 복사(클립보드 + 토스트)
 * 작은 액션 팝업을 띄웁니다.
 *
 *  · 점포 목록은 js/sites.js 마스터에서 읽으므로 최고관리자가 매장을 추가하면
 *    이 화면의 점포 탭에도 자동으로 나타납니다.
 *  · 저장: 운영 DB에 storeContacts 경로 규칙이 아직 없으므로(읽기 401)
 *    브라우저 localStorage('hare-ws-contacts-v2') 미리보기 저장만 사용합니다. 운영 DB 쓰기 0건.
 *  · 권한: 조회 · 검색 · 전화/문자/복사는 누구나(미리보기 열람 포함),
 *    사업자/통장 수정 · 서류 추가/수정/삭제 · 담당자 추가/수정/삭제 · CSV 내보내기는
 *    최고관리자(isRoot) 또는 관리자(role ∈ super/admin/manager/store_manager)만 가능합니다.
 *  · 개인정보: 첫 진입 샘플은 실제 정보가 아닌 '(예시)' 가상 값으로만 채우고,
 *    기존 localStorage 값이 있으면 절대 덮어쓰지 않습니다.
 *  · 향후 Firebase 이관 시 경로: hareharePortal/shared/storeContacts/{storeId}
 *    (읽기: 승인된 활성 직원 이상 / 쓰기: 해당 매장 관리자·최고관리자만 — README-SKELETON.md 10-4 규칙 초안)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var cfg = WS.config || {};
  var sites = WS.sites;
  var esc = util.esc;

  var STORAGE_KEY = 'hare-ws-contacts-v2';
  var CORRUPT_BACKUP_KEY = 'hare-ws-contacts-v2-backup';
  var FUTURE_BASE_PATH = (cfg.paths && cfg.paths.storeContacts) || 'hareharePortal/shared/storeContacts';
  var PREVIEW_LABEL = '미리보기 · 이 기기 저장';
  var SENSITIVE_NOTICE = '사업자등록번호 · 계좌번호 · 개인 연락처가 들어 있는 화면입니다. 화면 공유와 캡처에 주의해 주세요. 이 미리보기의 저장값은 이 기기에만 남고 다른 사람에게 전송되지 않습니다.';
  var LOCK_TEXT = '🔒 정보·연락처 수정은 관리자만 가능';
  var LOCK_MESSAGE = '사업자 · 통장 정보와 서류 · 담당자 수정은 관리자(최고관리자 · 관리자 · 매니저 · 매장 관리자)만 할 수 있습니다.';
  var ACTION_HINT = '이 번호로 연결하거나 복사할 수 있어요.';
  var SAMPLE_HINT = '처음 화면 구성을 위한 예시 값입니다. 실제 정보는 관리자가 수정해 주세요.';
  var EMPTY_VALUE = '미등록';
  var MAX_TEXT = 120;
  var MAX_MEMO = 300;
  var MAX_URL = 500;
  var MAX_DOCS = 40;
  var MAX_STAFF = 80;
  var MAX_IMAGE_LEN = 320000;
  var MANAGE_ROLES = ['super', 'admin', 'manager', 'store_manager'];

  /* ---------- 1) 작은 도구 ---------- */

  function trimStr(value) {
    return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function isObject(v) {
    return !!(v && typeof v === 'object' && !Array.isArray(v));
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v === undefined ? null : v));
  }

  function cut(value, max) {
    return trimStr(value).slice(0, max);
  }

  function nowIso() {
    try { return new Date().toISOString(); } catch (e) { return ''; }
  }

  function digitsOnly(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[^0-9]/g, '');
  }

  /* 전화번호 표시용 포맷: 01012345678 → 010-1234-5678 (지역번호 042 · 대표번호 1588 포함) */
  function formatPhone(value) {
    var raw = trimStr(value);
    if (!raw) return '';
    var plus = raw.charAt(0) === '+';
    var d = digitsOnly(raw);
    if (!d) return '';
    var out = d;
    if (d.length === 12 && d.slice(0, 4) === '8210') {
      out = '82-10-' + d.slice(4, 8) + '-' + d.slice(8);
    } else if (d.length === 11) {
      out = d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    } else if (d.length === 10 && d.slice(0, 2) === '02') {
      out = '02-' + d.slice(2, 6) + '-' + d.slice(6);
    } else if (d.length === 10) {
      out = d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    } else if (d.length === 9 && d.slice(0, 2) === '02') {
      out = '02-' + d.slice(2, 5) + '-' + d.slice(5);
    } else if (d.length === 8) {
      out = d.slice(0, 4) + '-' + d.slice(4);
    } else if (d.length === 7) {
      out = d.slice(0, 3) + '-' + d.slice(3);
    }
    return (plus ? '+' : '') + out;
  }

  /*
   * tel: / sms: 링크는 숫자와 맨 앞 '+'만 허용합니다.
   * javascript: · data: 같은 스킴이 섞여 들어와도 숫자만 남기므로 주입될 수 없습니다.
   */
  function numberHref(scheme, value) {
    var raw = trimStr(value);
    if (!raw) return '';
    var plus = raw.charAt(0) === '+';
    var d = digitsOnly(raw);
    if (d.length < 3 || d.length > 20) return '';
    return scheme + ':' + (plus ? '+' : '') + d;
  }

  function telHref(value) { return numberHref('tel', value); }

  function smsHref(value) { return numberHref('sms', value); }

  /* 링크 정리: http(s)만 허용, 스킴이 없으면 도메인 형태일 때만 https:// 를 붙입니다. */
  function safeUrl(value) {
    var raw = trimStr(value).slice(0, MAX_URL);
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
    if (/\s/.test(raw)) return '';
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$|\?)/i.test(raw)) return '';
    return 'https://' + raw;
  }

  function isSafeImageData(value) {
    var raw = String(value === null || value === undefined ? '' : value);
    if (!raw) return false;
    if (raw.length > MAX_IMAGE_LEN) return false;
    return /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(raw);
  }

  /* CSV 셀: 수식 인젝션 방어(=,+,-,@,탭,CR 로 시작하면 ' 붙임) + RFC4180 인용부호 */
  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(s) || /^\s+[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function csvFilename(storeName) {
    var name = storeName ? String(storeName) : '전체';
    return ('연락처_' + name + '.csv').replace(/[\\/:*?"<>|]/g, '_');
  }

  /* ---------- 2) 권한 ---------- */

  /* 최고관리자(hare01 = isRoot) 또는 관리자 계열 역할만 정보·연락처를 수정할 수 있습니다. */
  function canManageContacts(account, storeId) {
    if (!account || account.active !== true) return false;
    if (account.isRoot === true) return true;
    if (cfg && cfg.admin && account.id && account.id === cfg.admin.id) return true;
    var role = String(account.role || '');
    if (MANAGE_ROLES.indexOf(role) >= 0) return true;
    if (storeId && Array.isArray(account.managedStores) && account.managedStores.indexOf(storeId) >= 0) return true;
    return false;
  }

  /* ---------- 3) 데이터 모델 · 정규화 ---------- */

  function emptyBiz() {
    return { name: '', owner: '', bizNo: '', openDate: '', bizType: '', address: '', phone: '', memo: '' };
  }

  function emptyBank() {
    return { bank: '', account: '', holder: '', memo: '' };
  }

  function emptyEntry() {
    return { sample: false, biz: emptyBiz(), bank: emptyBank(), docs: [], staff: [] };
  }

  function normalizeBiz(raw) {
    var r = isObject(raw) ? raw : {};
    return {
      name: cut(r.name, MAX_TEXT),
      owner: cut(r.owner, 40),
      bizNo: cut(r.bizNo, 40),
      openDate: cut(r.openDate, 20),
      bizType: cut(r.bizType, MAX_TEXT),
      address: cut(r.address, 200),
      phone: cut(r.phone, 40),
      memo: cut(r.memo, MAX_MEMO)
    };
  }

  function normalizeBank(raw) {
    var r = isObject(raw) ? raw : {};
    return {
      bank: cut(r.bank, 40),
      account: cut(r.account, 60),
      holder: cut(r.holder, 40),
      memo: cut(r.memo, MAX_MEMO)
    };
  }

  var docSeq = 0;

  function newId(prefix) {
    docSeq += 1;
    return prefix + '-' + Date.now().toString(36) + '-' + docSeq;
  }

  function normalizeDoc(raw, i, used) {
    if (!isObject(raw)) return null;
    var title = cut(raw.title, MAX_TEXT);
    if (!title) return null;
    var id = cut(raw.id, 80) || ('doc-' + (i + 1));
    used = used || {};
    while (used[id]) { id = id + '-' + (i + 1); }
    used[id] = true;
    var image = String(raw.image || '');
    return {
      id: id,
      title: title,
      memo: cut(raw.memo, MAX_MEMO),
      url: safeUrl(raw.url),
      image: isSafeImageData(image) ? image : ''
    };
  }

  function normalizeStaff(raw, i, used) {
    if (!isObject(raw)) return null;
    var name = cut(raw.name, 40);
    if (!name) return null;
    var id = cut(raw.id, 80) || ('staff-' + (i + 1));
    used = used || {};
    while (used[id]) { id = id + '-' + (i + 1); }
    used[id] = true;
    return {
      id: id,
      rank: cut(raw.rank, 30),
      name: name,
      phone: cut(raw.phone, 40),
      memo: cut(raw.memo, MAX_MEMO)
    };
  }

  function normalizeEntry(raw) {
    var r = isObject(raw) ? raw : {};
    var docs = [];
    var docIds = {};
    (Array.isArray(r.docs) ? r.docs : []).forEach(function (d, i) {
      var nd = normalizeDoc(d, i, docIds);
      if (nd && docs.length < MAX_DOCS) docs.push(nd);
    });
    var staff = [];
    var staffIds = {};
    (Array.isArray(r.staff) ? r.staff : []).forEach(function (s, i) {
      var ns = normalizeStaff(s, i, staffIds);
      if (ns && staff.length < MAX_STAFF) staff.push(ns);
    });
    return {
      sample: r.sample === true,
      biz: normalizeBiz(r.biz),
      bank: normalizeBank(r.bank),
      docs: docs,
      staff: staff
    };
  }

  function normalizeData(raw) {
    var out = { version: 1, updatedAt: null, sample: false, stores: {} };
    if (!isObject(raw)) return out;
    out.updatedAt = raw.updatedAt || null;
    out.sample = raw.sample === true;
    var stores = isObject(raw.stores) ? raw.stores : {};
    Object.keys(stores).forEach(function (id) {
      var key = cut(id, 60);
      if (!key) return;
      out.stores[key] = normalizeEntry(stores[key]);
    });
    return out;
  }

  function emptyData() {
    return { version: 1, updatedAt: null, sample: false, stores: {} };
  }

  function getEntry(data, storeId) {
    if (data && data.stores && data.stores[storeId]) return data.stores[storeId];
    return emptyEntry();
  }

  function ensureEntry(data, storeId) {
    if (!data.stores) data.stores = {};
    var entry = normalizeEntry(data.stores[storeId] || {});
    data.stores[storeId] = entry;
    return entry;
  }

  /* ---------- 4) 점포 목록 (공통 사업장 마스터 연동) ---------- */

  function storeList() {
    if (sites && typeof sites.listTargets === 'function') {
      var targets = sites.listTargets();
      return (targets || []).filter(function (t) { return t && t.kind === 'store'; }).map(function (t) {
        return { id: String(t.id), name: String(t.name) };
      });
    }
    return (cfg.stores || []).map(function (s) { return { id: String(s.id), name: String(s.name) }; });
  }

  function findStore(stores, storeId) {
    var found = null;
    (stores || []).forEach(function (s) { if (s.id === storeId) found = s; });
    return found;
  }

  function findStaff(entry, staffId) {
    var found = null;
    ((entry && entry.staff) || []).forEach(function (s) { if (s.id === staffId) found = s; });
    return found;
  }

  function findDoc(entry, docId) {
    var found = null;
    ((entry && entry.docs) || []).forEach(function (d) { if (d.id === docId) found = d; });
    return found;
  }

  /* ---------- 5) 첫 진입 샘플 (빈 localStorage 한정 · 실제 정보 아님) ---------- */

  var SAMPLE_RANKS = ['점장', '매니저', '파트장'];

  function buildSampleData(stores) {
    var list = stores && stores.length ? stores : storeList();
    var data = emptyData();
    data.sample = true;
    data.updatedAt = nowIso();
    list.forEach(function (store, si) {
      var base = si * 3;
      var staff = SAMPLE_RANKS.map(function (rank, ri) {
        var n = base + ri + 1;
        return {
          id: 'staff-sample-' + store.id + '-' + (ri + 1),
          rank: rank,
          name: '(예시)' + ['김하레', '이둔산', '박도안'][ri % 3],
          phone: '010-0000-01' + (n < 10 ? '0' + n : n),
          memo: ri === 0 ? '(예시) 매장 대표 연락처' : '(예시) 근무 시간 문의'
        };
      });
      data.stores[store.id] = {
        sample: true,
        biz: {
          name: store.name + '(예시)',
          owner: '(예시)홍길동',
          bizNo: '000-00-00000',
          openDate: '2020-01-01',
          bizType: '제과점업 / (예시) 빵 · 케이크',
          address: '(예시) 대전광역시 서구 둔산로 0',
          phone: '042-000-0000',
          memo: '(예시) 실제 사업자 정보가 아닙니다.'
        },
        bank: {
          bank: '예시은행',
          account: '000-00-00000',
          holder: '(예시)홍길동',
          memo: '(예시) 정산 계좌 · 실제 계좌번호가 아닙니다.'
        },
        docs: ['사업자등록증', '통장사본', '영업신고증', '보건증'].map(function (title, di) {
          return {
            id: 'doc-sample-' + store.id + '-' + (di + 1),
            title: title + '(예시)',
            memo: '(예시) 서류 제목 · 메모만 보여 주는 자리입니다. 실제 파일은 관리자가 링크로 등록합니다.',
            url: '',
            image: ''
          };
        }),
        staff: staff
      };
    });
    return data;
  }

  /* ---------- 6) 저장 (localStorage 미리보기) ---------- */

  function readRaw() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function writeRaw(text) {
    try { localStorage.setItem(STORAGE_KEY, text); return true; } catch (e) { return false; }
  }

  function saveData(data) {
    var norm = normalizeData(data);
    norm.updatedAt = nowIso();
    if (data && typeof data === 'object') data.updatedAt = norm.updatedAt;
    return writeRaw(JSON.stringify(norm));
  }

  /*
   * loadData(seedSample): 저장값이 아예 없을 때만 샘플을 넣습니다.
   * 이미 저장된 값(빈 점포라도)은 절대 덮어쓰지 않습니다.
   */
  function loadData(seedSample) {
    var raw = readRaw();
    if (raw === null || raw === undefined || raw === '') {
      var seeded = seedSample === false ? emptyData() : buildSampleData(storeList());
      saveData(seeded);
      return normalizeData(seeded);
    }
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    if (!isObject(parsed)) {
      /* 저장값이 깨진 경우: 원본을 백업해 두고 샘플로 시작합니다. */
      try { writeRaw(JSON.stringify(normalizeData(null))); localStorage.setItem(CORRUPT_BACKUP_KEY, raw); } catch (e2) { /* ignore */ }
      var fresh = buildSampleData(storeList());
      saveData(fresh);
      return normalizeData(fresh);
    }
    return normalizeData(parsed);
  }

  function createLocalAdapter() {
    return {
      id: 'local',
      async: false,
      label: PREVIEW_LABEL,
      load: function () { return loadData(true); },
      save: function (data) { return saveData(data); }
    };
  }

  /* 향후 Firebase 이관용 자리 — 현재는 호출하지 않습니다(운영 DB 쓰기 0건). */
  function createFirebaseAdapter() {
    return {
      id: 'firebase',
      async: true,
      label: 'Firebase 공유 저장',
      basePath: FUTURE_BASE_PATH,
      pathFor: function (storeId) {
        return FUTURE_BASE_PATH + '/' + String(storeId || '');
      }
    };
  }

  /* ---------- 7) 수정 동작 (권한 재검사 포함) ---------- */

  function denyManage(account, storeId) {
    if (canManageContacts(account, storeId)) return null;
    return LOCK_MESSAGE;
  }

  function saveStoreInfo(data, storeId, input, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var store = findStore(storeList(), storeId);
    if (!store) return { ok: false, code: 'NOT_FOUND', error: '점포를 찾을 수 없습니다.' };
    var patch = isObject(input) ? input : {};
    var entry = ensureEntry(data, storeId);
    if (isObject(patch.biz)) entry.biz = normalizeBiz(patch.biz);
    if (isObject(patch.bank)) entry.bank = normalizeBank(patch.bank);
    data.updatedAt = nowIso();
    return { ok: true, entry: entry };
  }

  function addDoc(data, storeId, input, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var store = findStore(storeList(), storeId);
    if (!store) return { ok: false, code: 'NOT_FOUND', error: '점포를 찾을 수 없습니다.' };
    var p = isObject(input) ? input : {};
    var title = cut(p.title, MAX_TEXT);
    if (!title) return { ok: false, code: 'EMPTY_TITLE', error: '서류 제목을 입력하세요.' };
    var entry = ensureEntry(data, storeId);
    if (entry.docs.length >= MAX_DOCS) return { ok: false, code: 'TOO_MANY', error: '서류는 점포마다 ' + MAX_DOCS + '개까지 등록할 수 있습니다.' };
    var url = safeUrl(p.url);
    if (trimStr(p.url) && !url) return { ok: false, code: 'BAD_URL', error: '링크는 http:// 또는 https:// 주소만 등록할 수 있습니다.' };
    var doc = {
      id: newId('doc'),
      title: title,
      memo: cut(p.memo, MAX_MEMO),
      url: url,
      image: isSafeImageData(p.image) ? String(p.image) : ''
    };
    entry.docs.push(doc);
    data.updatedAt = nowIso();
    return { ok: true, doc: doc, entry: entry };
  }

  function updateDoc(data, storeId, docId, input, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var entry = ensureEntry(data, storeId);
    var doc = findDoc(entry, docId);
    if (!doc) return { ok: false, code: 'NOT_FOUND', error: '서류를 찾을 수 없습니다.' };
    var p = isObject(input) ? input : {};
    if (p.title !== undefined) {
      var title = cut(p.title, MAX_TEXT);
      if (!title) return { ok: false, code: 'EMPTY_TITLE', error: '서류 제목을 입력하세요.' };
      doc.title = title;
    }
    if (p.memo !== undefined) doc.memo = cut(p.memo, MAX_MEMO);
    if (p.url !== undefined) {
      var url = safeUrl(p.url);
      if (trimStr(p.url) && !url) return { ok: false, code: 'BAD_URL', error: '링크는 http:// 또는 https:// 주소만 등록할 수 있습니다.' };
      doc.url = url;
    }
    if (p.image !== undefined) doc.image = isSafeImageData(p.image) ? String(p.image) : '';
    data.updatedAt = nowIso();
    return { ok: true, doc: doc, entry: entry };
  }

  function removeDoc(data, storeId, docId, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var entry = ensureEntry(data, storeId);
    var before = entry.docs.length;
    entry.docs = entry.docs.filter(function (d) { return d.id !== docId; });
    if (entry.docs.length === before) return { ok: false, code: 'NOT_FOUND', error: '서류를 찾을 수 없습니다.' };
    data.updatedAt = nowIso();
    return { ok: true, entry: entry };
  }

  function addStaff(data, storeId, input, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var store = findStore(storeList(), storeId);
    if (!store) return { ok: false, code: 'NOT_FOUND', error: '점포를 찾을 수 없습니다.' };
    var p = isObject(input) ? input : {};
    var name = cut(p.name, 40);
    if (!name) return { ok: false, code: 'EMPTY_NAME', error: '담당자 이름을 입력하세요.' };
    var phone = cut(p.phone, 40);
    if (digitsOnly(phone).length < 3) return { ok: false, code: 'EMPTY_PHONE', error: '연락처를 숫자로 입력하세요.' };
    var entry = ensureEntry(data, storeId);
    if (entry.staff.length >= MAX_STAFF) return { ok: false, code: 'TOO_MANY', error: '담당자는 점포마다 ' + MAX_STAFF + '명까지 등록할 수 있습니다.' };
    var staff = {
      id: newId('staff'),
      rank: cut(p.rank, 30),
      name: name,
      phone: phone,
      memo: cut(p.memo, MAX_MEMO)
    };
    entry.staff.push(staff);
    data.updatedAt = nowIso();
    return { ok: true, staff: staff, entry: entry };
  }

  function updateStaff(data, storeId, staffId, input, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var entry = ensureEntry(data, storeId);
    var staff = findStaff(entry, staffId);
    if (!staff) return { ok: false, code: 'NOT_FOUND', error: '담당자를 찾을 수 없습니다.' };
    var p = isObject(input) ? input : {};
    if (p.name !== undefined) {
      var name = cut(p.name, 40);
      if (!name) return { ok: false, code: 'EMPTY_NAME', error: '담당자 이름을 입력하세요.' };
      staff.name = name;
    }
    if (p.phone !== undefined) {
      var phone = cut(p.phone, 40);
      if (digitsOnly(phone).length < 3) return { ok: false, code: 'EMPTY_PHONE', error: '연락처를 숫자로 입력하세요.' };
      staff.phone = phone;
    }
    if (p.rank !== undefined) staff.rank = cut(p.rank, 30);
    if (p.memo !== undefined) staff.memo = cut(p.memo, MAX_MEMO);
    data.updatedAt = nowIso();
    return { ok: true, staff: staff, entry: entry };
  }

  function removeStaff(data, storeId, staffId, account) {
    var deny = denyManage(account, storeId);
    if (deny) return { ok: false, code: 'FORBIDDEN', error: deny };
    var entry = ensureEntry(data, storeId);
    var before = entry.staff.length;
    entry.staff = entry.staff.filter(function (s) { return s.id !== staffId; });
    if (entry.staff.length === before) return { ok: false, code: 'NOT_FOUND', error: '담당자를 찾을 수 없습니다.' };
    data.updatedAt = nowIso();
    return { ok: true, entry: entry };
  }

  /* ---------- 8) 검색 ---------- */

  function storeHaystack(store, entry) {
    var biz = (entry && entry.biz) || {};
    var bank = (entry && entry.bank) || {};
    var parts = [
      store ? store.name : '', biz.name, biz.owner, biz.bizNo, digitsOnly(biz.bizNo), biz.openDate, biz.bizType,
      biz.address, biz.phone, digitsOnly(biz.phone), biz.memo,
      bank.bank, bank.account, digitsOnly(bank.account), bank.holder, bank.memo
    ];
    ((entry && entry.docs) || []).forEach(function (d) { parts.push(d.title); parts.push(d.memo); });
    return parts.join(' ').toLowerCase();
  }

  function searchContacts(data, stores, query) {
    var q = trimStr(query).toLowerCase();
    var out = { query: q, stores: [], staff: [], total: 0 };
    if (!q) return out;
    (stores || storeList()).forEach(function (store) {
      var entry = getEntry(data, store.id);
      if (storeHaystack(store, entry).indexOf(q) >= 0) out.stores.push(store);
      (entry.staff || []).forEach(function (staff) {
        var hay = [staff.rank, staff.name, staff.phone, formatPhone(staff.phone), digitsOnly(staff.phone), staff.memo, store.name].join(' ').toLowerCase();
        if (hay.indexOf(q) >= 0) out.staff.push({ store: store, staff: staff });
      });
    });
    out.total = out.stores.length + out.staff.length;
    return out;
  }

  /* ---------- 9) HTML 조각 ---------- */

  function fieldRowHtml(label, value, opts) {
    var o = opts || {};
    var raw = trimStr(value);
    var display = raw ? (o.phone ? formatPhone(raw) : raw) : '';
    var actions = '';
    if (raw) {
      if (o.phone) {
        var tel = telHref(raw);
        if (tel) actions += '<a class="contacts-chip contacts-chip-call" href="' + esc(tel) + '" data-action="call" title="' + esc(label + ' 전화 걸기') + '">📞 연결</a>';
        actions += '<button type="button" class="contacts-chip" data-action="copy" data-copy="' + esc(display || raw) + '" data-copy-label="' + esc(label) + '">📋 복사</button>';
      } else if (o.copy) {
        actions += '<button type="button" class="contacts-chip" data-action="copy" data-copy="' + esc(display || raw) + '" data-copy-label="' + esc(label) + '">📋 복사</button>';
      } else if (o.link) {
        actions += '<a class="contacts-chip" href="' + esc(raw) + '" target="_blank" rel="noopener noreferrer">열기 ↗</a>';
      }
    }
    return '' +
      '<div class="contacts-field' + (raw ? '' : ' is-empty') + '">' +
        '<span class="contacts-field-label">' + esc(label) + '</span>' +
        '<span class="contacts-field-value">' + esc(raw ? display : EMPTY_VALUE) + '</span>' +
        (actions ? '<span class="contacts-field-actions">' + actions + '</span>' : '') +
      '</div>';
  }

  function bizCardHtml(store, entry, canManage) {
    var biz = entry.biz || emptyBiz();
    return '' +
      '<section class="card contacts-card" data-contacts-biz>' +
        '<div class="card-head contacts-card-head">' +
          '<div><h3>사업자 정보</h3><p class="contacts-card-sub">' + esc(store.name) + ' · 증빙에 쓰는 기본 정보</p></div>' +
          (canManage ? '<button type="button" class="btn btn-sm" data-action="info-edit">✎ 수정</button>' : '') +
        '</div>' +
        '<div class="contacts-fields">' +
          fieldRowHtml('상호', biz.name) +
          fieldRowHtml('대표자', biz.owner) +
          fieldRowHtml('사업자등록번호', biz.bizNo, { copy: true }) +
          fieldRowHtml('개업일', biz.openDate) +
          fieldRowHtml('업태 · 종목', biz.bizType) +
          fieldRowHtml('사업장 주소', biz.address, { copy: true }) +
          fieldRowHtml('매장 전화', biz.phone, { phone: true }) +
          (biz.memo ? '<p class="contacts-memo">' + esc(biz.memo) + '</p>' : '') +
        '</div>' +
      '</section>';
  }

  function bankCardHtml(store, entry, canManage) {
    var bank = entry.bank || emptyBank();
    return '' +
      '<section class="card contacts-card" data-contacts-bank>' +
        '<div class="card-head contacts-card-head">' +
          '<div><h3>통장 · 계좌 정보</h3><p class="contacts-card-sub">' + esc(store.name) + ' · 정산 · 입금 계좌</p></div>' +
          (canManage ? '<button type="button" class="btn btn-sm" data-action="info-edit">✎ 수정</button>' : '') +
        '</div>' +
        '<div class="contacts-fields">' +
          fieldRowHtml('은행', bank.bank) +
          fieldRowHtml('계좌번호', bank.account, { copy: true }) +
          fieldRowHtml('예금주', bank.holder) +
          fieldRowHtml('정산 / 용도 메모', bank.memo) +
        '</div>' +
      '</section>';
  }

  function docsCardHtml(store, entry, canManage) {
    var docs = entry.docs || [];
    var items = docs.map(function (doc) {
      return '' +
        '<li class="contacts-doc" data-doc-id="' + esc(doc.id) + '">' +
          '<div class="contacts-doc-main">' +
            (doc.image
              ? '<img class="contacts-doc-thumb" src="' + esc(doc.image) + '" alt="' + esc(doc.title) + ' 미리보기">'
              : '<span class="contacts-doc-icon" aria-hidden="true">📄</span>') +
            '<span class="contacts-doc-body">' +
              '<strong class="contacts-doc-title">' + esc(doc.title) + '</strong>' +
              (doc.memo ? '<span class="contacts-doc-memo">' + esc(doc.memo) + '</span>' : '') +
            '</span>' +
          '</div>' +
          '<div class="contacts-doc-actions">' +
            (doc.url
              ? '<a class="btn btn-sm" href="' + esc(doc.url) + '" target="_blank" rel="noopener noreferrer" data-action="doc-open">열기 · 다운로드 ↗</a>'
              : '<span class="contacts-doc-none">링크 없음</span>') +
            (canManage
              ? '<button type="button" class="btn btn-sm" data-action="doc-edit" data-doc="' + esc(doc.id) + '">✎ 수정</button>' +
                '<button type="button" class="btn btn-sm btn-danger" data-action="doc-del" data-doc="' + esc(doc.id) + '">✕ 삭제</button>'
              : '') +
          '</div>' +
        '</li>';
    }).join('');
    return '' +
      '<section class="card contacts-card" data-contacts-docs>' +
        '<div class="card-head contacts-card-head">' +
          '<div><h3>서류 · 참고 자료 <span class="count">' + docs.length + '</span></h3>' +
            '<p class="contacts-card-sub">' + esc(store.name) + ' · 링크/메모 중심, 이미지는 작게 줄여 이 기기에만 보관</p></div>' +
          (canManage ? '<button type="button" class="btn btn-sm btn-primary" data-action="doc-add">＋ 서류 추가</button>' : '') +
        '</div>' +
        (docs.length
          ? '<ul class="contacts-docs">' + items + '</ul>'
          : '<p class="contacts-empty">등록된 서류가 없습니다.' + (canManage ? ' 오른쪽 위 <strong>＋ 서류 추가</strong>로 등록해 주세요.' : '') + '</p>') +
      '</section>';
  }

  function staffRowHtml(store, staff, canManage) {
    var display = formatPhone(staff.phone);
    return '' +
      '<tr class="contacts-staff-row" data-staff-id="' + esc(staff.id) + '" data-store-id="' + esc(store.id) + '" data-action="staff-open" tabindex="0" role="button" aria-label="' + esc((staff.rank ? staff.rank + ' ' : '') + staff.name + ' ' + display + ' 연락처 열기') + '">' +
        '<td class="contacts-staff-rank" data-label="직급">' + esc(staff.rank || '—') + '</td>' +
        '<td class="contacts-staff-name" data-label="이름"><strong>' + esc(staff.name) + '</strong>' + (staff.memo ? '<span class="contacts-staff-memo">' + esc(staff.memo) + '</span>' : '') + '</td>' +
        '<td class="contacts-staff-phone" data-label="연락처">' +
          '<span class="contacts-staff-number">' + esc(display || '—') + '</span>' +
          '<span class="contacts-staff-hint">연결 · 복사</span>' +
        '</td>' +
        '<td class="contacts-staff-memo-cell" data-label="메모">' + esc(staff.memo || '—') + '</td>' +
        (canManage
          ? '<td class="contacts-staff-actions" data-label="관리">' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="staff-edit" data-staff="' + esc(staff.id) + '" aria-label="' + esc(staff.name) + ' 수정">✎</button>' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="staff-del" data-staff="' + esc(staff.id) + '" aria-label="' + esc(staff.name) + ' 삭제">✕</button>' +
            '</td>'
          : '') +
      '</tr>';
  }

  function staffCardHtml(store, entry, canManage) {
    var staff = entry.staff || [];
    var head = '' +
      '<div class="card-head contacts-card-head">' +
        '<div><h3>담당자 연락처 <span class="count">' + staff.length + '</span></h3>' +
          '<p class="contacts-card-sub">' + esc(store.name) + ' · 이름이나 번호를 누르면 전화 · 문자 · 복사 창이 열립니다</p></div>' +
        (canManage ? '<button type="button" class="btn btn-sm btn-primary" data-action="staff-add">＋ 담당자 추가</button>' : '') +
      '</div>';
    var body = staff.length
      ? '<div class="contacts-staff-scroll">' +
          '<table class="contacts-staff-table" data-contacts-staff>' +
            '<thead><tr><th scope="col">직급</th><th scope="col">이름</th><th scope="col">연락처</th><th scope="col">메모</th>' + (canManage ? '<th scope="col">관리</th>' : '') + '</tr></thead>' +
            '<tbody>' + staff.map(function (s) { return staffRowHtml(store, s, canManage); }).join('') + '</tbody>' +
          '</table>' +
        '</div>' +
        '<p class="hint">담당자를 누르면 <strong>📞 전화 걸기 · 💬 문자 보내기 · 📋 번호 복사</strong> 창이 열립니다.</p>'
      : '<p class="contacts-empty">등록된 담당자가 없습니다.' + (canManage ? ' 오른쪽 위 <strong>＋ 담당자 추가</strong>로 등록해 주세요.' : ' 관리자에게 등록을 요청해 주세요.') + '</p>';
    return '<section class="card contacts-card" data-contacts-staff-card>' + head + body + '</section>';
  }

  function storePanelHtml(store, entry, account) {
    var canManage = canManageContacts(account, store.id);
    var docs = (entry.docs || []).length;
    var staff = (entry.staff || []).length;
    return '' +
      '<section class="contacts-panel" data-contacts-panel="' + esc(store.id) + '">' +
        '<div class="contacts-panel-head">' +
          '<div class="contacts-panel-title">' +
            '<h3>' + esc(store.name) + '</h3>' +
            '<span class="badge">사업자 · 통장</span>' +
            '<span class="badge">서류 ' + docs + '</span>' +
            '<span class="badge">담당자 ' + staff + '명</span>' +
            (entry.sample ? '<span class="badge badge-warn">예시 데이터</span>' : '') +
          '</div>' +
          '<div class="contacts-panel-actions">' +
            (canManage
              ? '<button type="button" class="btn btn-sm" data-action="csv-current">↓ 현재 점포 CSV</button>' +
                '<button type="button" class="btn btn-sm" data-action="csv-all">↓ 전체 점포 CSV</button>'
              : '<span class="contacts-lock">' + esc(LOCK_TEXT) + '</span>') +
          '</div>' +
        '</div>' +
        (entry.sample ? '<p class="contacts-sample-hint">' + esc(SAMPLE_HINT) + '</p>' : '') +
        '<div class="contacts-info-grid">' +
          bizCardHtml(store, entry, canManage) +
          bankCardHtml(store, entry, canManage) +
        '</div>' +
        docsCardHtml(store, entry, canManage) +
        staffCardHtml(store, entry, canManage) +
      '</section>';
  }

  function storeTabsHtml(stores, activeId, data) {
    return '<div class="contacts-store-tabs" role="tablist" aria-label="점포 선택">' +
      (stores || []).map(function (s) {
        var entry = getEntry(data, s.id);
        var active = s.id === activeId;
        var staffCount = (entry.staff || []).length;
        return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '"' +
          ' class="contacts-store-tab' + (active ? ' is-active' : '') + '"' +
          ' data-contacts-store="' + esc(s.id) + '" data-action="store-select">' +
          '<span class="contacts-store-tab-name">' + esc(s.name) + '</span>' +
          '<span class="contacts-store-tab-meta">담당자 ' + staffCount + '명</span>' +
        '</button>';
      }).join('') + '</div>';
  }

  function searchResultsHtml(stores, query, account, data, allStores) {
    var result = searchContacts(data, allStores || stores, query);
    var staffItems = result.staff.map(function (hit) {
      var s = hit.staff;
      return '<li class="contacts-hit" data-action="staff-open" data-store-id="' + esc(hit.store.id) + '" data-staff="' + esc(s.id) + '" tabindex="0" role="button">' +
        '<span class="contacts-hit-store">' + esc(hit.store.name) + '</span>' +
        '<span class="contacts-hit-main"><strong>' + esc(s.name) + '</strong><small>' + esc(s.rank || '') + '</small></span>' +
        '<span class="contacts-hit-phone">' + esc(formatPhone(s.phone) || '—') + '</span>' +
        '<span class="contacts-hit-memo">' + esc(s.memo || '') + '</span>' +
      '</li>';
    }).join('');
    var storeItems = result.stores.map(function (store) {
      var entry = getEntry(data, store.id);
      var line = [entry.biz && entry.biz.name, entry.biz && entry.biz.bizNo, entry.bank && entry.bank.bank, entry.bank && entry.bank.holder].filter(function (x) { return !!x; }).join(' · ');
      return '<li class="contacts-hit contacts-hit-store-row" data-action="store-select" data-store-id="' + esc(store.id) + '" tabindex="0" role="button">' +
        '<span class="contacts-hit-store">점포</span>' +
        '<span class="contacts-hit-main"><strong>' + esc(store.name) + '</strong><small>사업자 · 통장 · 서류</small></span>' +
        '<span class="contacts-hit-memo">' + esc(line) + '</span>' +
      '</li>';
    }).join('');
    var none = !result.staff.length && !result.stores.length;
    return '' +
      '<section class="contacts-search-results" data-contacts-results>' +
        '<div class="contacts-results-head">' +
          '<h3>검색 결과 <span class="count">' + result.total + '</span></h3>' +
          '<p class="contacts-card-sub">‘' + esc(query) + '’ · 담당자 ' + result.staff.length + '명 · 점포 정보 ' + result.stores.length + '곳</p>' +
        '</div>' +
        (none
          ? '<p class="contacts-empty">검색 결과가 없습니다. 이름 · 직급 · 연락처 · 사업자등록번호 · 은행 이름으로 다시 찾아보세요.</p>'
          : (staffItems ? '<ul class="contacts-hits" data-contacts-hit-staff>' + staffItems + '</ul>' : '') +
            (storeItems ? '<ul class="contacts-hits contacts-hits-stores" data-contacts-hit-store>' + storeItems + '</ul>' : '')) +
      '</section>';
  }

  function actionModalHtml(store, staff) {
    var tel = telHref(staff.phone);
    var sms = smsHref(staff.phone);
    var display = formatPhone(staff.phone) || trimStr(staff.phone);
    var title = (staff.rank ? staff.rank + ' ' : '') + staff.name;
    return '' +
      '<div class="contacts-modal-backdrop" data-contacts-action-modal data-action="modal-backdrop">' +
        '<div class="contacts-modal-card contacts-action-card" role="dialog" aria-modal="true" aria-labelledby="contacts-action-title">' +
          '<div class="contacts-modal-head">' +
            '<div class="contacts-modal-titles">' +
              '<span class="contacts-action-store">' + esc(store.name) + '</span>' +
              '<strong id="contacts-action-title" class="contacts-action-title">' + esc(title) + '</strong>' +
            '</div>' +
            '<button type="button" class="icon-btn" data-action="action-close" aria-label="닫기">✕</button>' +
          '</div>' +
          '<p class="contacts-action-number">' + esc(display || '연락처 없음') + '</p>' +
          '<p class="contacts-action-hint">' + esc(ACTION_HINT) + '</p>' +
          (staff.memo ? '<p class="contacts-action-memo">' + esc(staff.memo) + '</p>' : '') +
          '<div class="contacts-action-buttons">' +
            (tel
              ? '<a class="btn btn-primary contacts-action-btn" data-action="call" href="' + esc(tel) + '">📞 전화 걸기</a>'
              : '<button type="button" class="btn contacts-action-btn" disabled>📞 전화 걸기</button>') +
            (sms
              ? '<a class="btn contacts-action-btn" data-action="sms" href="' + esc(sms) + '">💬 문자 보내기</a>'
              : '<button type="button" class="btn contacts-action-btn" disabled>💬 문자 보내기</button>') +
            '<button type="button" class="btn contacts-action-btn" data-action="copy" data-copy="' + esc(display) + '" data-copy-label="연락처">📋 번호 복사</button>' +
          '</div>' +
          '<p class="contacts-action-foot">복사한 번호는 문자 · 메신저에 그대로 붙여 넣을 수 있습니다.</p>' +
        '</div>' +
      '</div>';
  }

  function infoModalHtml(store, entry) {
    var biz = entry.biz || emptyBiz();
    var bank = entry.bank || emptyBank();
    function field(label, key, value, wide) {
      return '<label class="field' + (wide ? ' field-wide' : '') + '">' + esc(label) +
        '<input type="text" data-info-field="' + esc(key) + '" value="' + esc(value) + '" maxlength="' + (key === 'memo' || key === 'bankMemo' ? MAX_MEMO : MAX_TEXT) + '" autocomplete="off">' +
      '</label>';
    }
    return '' +
      '<div class="contacts-modal-backdrop" data-contacts-info-modal data-action="modal-backdrop">' +
        '<div class="contacts-modal-card" role="dialog" aria-modal="true" aria-labelledby="contacts-info-title">' +
          '<div class="contacts-modal-head">' +
            '<div class="contacts-modal-titles">' +
              '<span class="contacts-action-store">' + esc(store.name) + '</span>' +
              '<strong id="contacts-info-title" class="contacts-modal-title">사업자 · 통장 정보 수정</strong>' +
            '</div>' +
            '<button type="button" class="icon-btn" data-action="info-cancel" aria-label="닫기">✕</button>' +
          '</div>' +
          '<div class="contacts-modal-body">' +
            '<p class="contacts-modal-section">사업자 정보</p>' +
            '<div class="form-grid">' +
              field('상호', 'name', biz.name) +
              field('대표자', 'owner', biz.owner) +
              field('사업자등록번호', 'bizNo', biz.bizNo) +
              field('개업일', 'openDate', biz.openDate) +
              field('업태 · 종목', 'bizType', biz.bizType, true) +
              field('사업장 주소', 'address', biz.address, true) +
              field('매장 전화', 'phone', biz.phone) +
              field('사업자 메모', 'memo', biz.memo, true) +
            '</div>' +
            '<p class="contacts-modal-section">통장 · 계좌 정보</p>' +
            '<div class="form-grid">' +
              field('은행', 'bank', bank.bank) +
              field('계좌번호', 'account', bank.account) +
              field('예금주', 'holder', bank.holder) +
              field('정산 / 용도 메모', 'bankMemo', bank.memo, true) +
            '</div>' +
            '<p class="hint">저장하면 이 기기(localStorage) 미리보기 값으로만 반영됩니다. 운영 DB 쓰기는 없습니다.</p>' +
          '</div>' +
          '<div class="contacts-modal-foot">' +
            '<button type="button" class="btn" data-action="info-cancel">취소</button>' +
            '<button type="button" class="btn btn-primary" data-action="info-save">저장</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function docModalHtml(store, entry, editingId, pendingImage, draft) {
    var doc = editingId ? findDoc(entry, editingId) : null;
    var d = isObject(draft) ? draft : {};
    var title = d.title !== undefined ? d.title : (doc ? doc.title : '');
    var memo = d.memo !== undefined ? d.memo : (doc ? doc.memo : '');
    var url = d.url !== undefined ? d.url : (doc ? doc.url : '');
    var image = pendingImage || (doc ? doc.image : '');
    return '' +
      '<div class="contacts-modal-backdrop" data-contacts-doc-modal data-action="modal-backdrop">' +
        '<div class="contacts-modal-card" role="dialog" aria-modal="true" aria-labelledby="contacts-doc-title">' +
          '<div class="contacts-modal-head">' +
            '<div class="contacts-modal-titles">' +
              '<span class="contacts-action-store">' + esc(store.name) + '</span>' +
              '<strong id="contacts-doc-title" class="contacts-modal-title">' + (doc ? '서류 수정' : '서류 추가') + '</strong>' +
            '</div>' +
            '<button type="button" class="icon-btn" data-action="doc-cancel" aria-label="닫기">✕</button>' +
          '</div>' +
          '<div class="contacts-modal-body">' +
            '<div class="form-grid">' +
              '<label class="field field-wide">서류 제목<input type="text" data-doc-field="title" value="' + esc(title) + '" maxlength="' + MAX_TEXT + '" placeholder="예: 사업자등록증" autocomplete="off"></label>' +
              '<label class="field field-wide">메모<textarea data-doc-field="memo" maxlength="' + MAX_MEMO + '" placeholder="예: 2026-01-05 발급 · 최고관리자 보관">' + esc(memo) + '</textarea></label>' +
              '<label class="field field-wide">링크 (Drive · 웹 주소)<input type="text" data-doc-field="url" value="' + esc(url) + '" maxlength="' + MAX_URL + '" placeholder="https://drive.google.com/... (선택)" autocomplete="off"></label>' +
            '</div>' +
            '<div class="contacts-doc-upload">' +
              '<label class="contacts-doc-upload-label">이미지 미리보기 (선택 · 이 기기에만 저장)' +
                '<input type="file" accept="image/*" data-doc-file>' +
              '</label>' +
              (image ? '<img class="contacts-doc-thumb is-large" data-doc-preview src="' + esc(image) + '" alt="첨부 이미지 미리보기">' : '<span class="contacts-doc-none">선택한 이미지 없음</span>') +
            '</div>' +
            '<p class="hint">PDF · 문서 파일은 이 화면에 저장하지 않습니다. Drive 같은 링크로 등록해 주세요.</p>' +
          '</div>' +
          '<div class="contacts-modal-foot">' +
            '<button type="button" class="btn" data-action="doc-cancel">취소</button>' +
            '<button type="button" class="btn btn-primary" data-action="doc-save">저장</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function staffModalHtml(store, entry, editingId) {
    var staff = editingId ? findStaff(entry, editingId) : null;
    return '' +
      '<div class="contacts-modal-backdrop" data-contacts-staff-modal data-action="modal-backdrop">' +
        '<div class="contacts-modal-card" role="dialog" aria-modal="true" aria-labelledby="contacts-staff-title">' +
          '<div class="contacts-modal-head">' +
            '<div class="contacts-modal-titles">' +
              '<span class="contacts-action-store">' + esc(store.name) + '</span>' +
              '<strong id="contacts-staff-title" class="contacts-modal-title">' + (staff ? '담당자 수정' : '담당자 추가') + '</strong>' +
            '</div>' +
            '<button type="button" class="icon-btn" data-action="staff-cancel" aria-label="닫기">✕</button>' +
          '</div>' +
          '<div class="contacts-modal-body">' +
            '<div class="form-grid">' +
              '<label class="field">직급<input type="text" data-staff-field="rank" value="' + esc(staff ? staff.rank : '') + '" maxlength="30" placeholder="예: 점장 · 매니저 · 파트장" autocomplete="off"></label>' +
              '<label class="field">이름<input type="text" data-staff-field="name" value="' + esc(staff ? staff.name : '') + '" maxlength="40" placeholder="예: 김하레" autocomplete="off"></label>' +
              '<label class="field field-wide">연락처<input type="tel" data-staff-field="phone" value="' + esc(staff ? staff.phone : '') + '" maxlength="40" placeholder="010-1234-5678" autocomplete="off"></label>' +
              '<label class="field field-wide">메모<input type="text" data-staff-field="memo" value="' + esc(staff ? staff.memo : '') + '" maxlength="' + MAX_MEMO + '" placeholder="예: 오픈 담당 · 평일 오전" autocomplete="off"></label>' +
            '</div>' +
            '<p class="hint">연락처는 저장할 때 숫자와 맨 앞 +만 남겨 <strong>tel:</strong> · <strong>sms:</strong> 링크에 씁니다.</p>' +
          '</div>' +
          '<div class="contacts-modal-foot">' +
            '<button type="button" class="btn" data-action="staff-cancel">취소</button>' +
            '<button type="button" class="btn btn-primary" data-action="staff-save">저장</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ---------- 10) CSV ---------- */

  function buildCsv(storeIds, stores, data) {
    var all = stores || storeList();
    var ids = storeIds || all.map(function (s) { return s.id; });
    var lines = [];
    lines.push(['점포', '상호', '대표자', '사업자등록번호', '개업일', '업태 · 종목', '사업장 주소', '매장 전화', '은행', '계좌번호', '예금주', '정산 / 용도 메모'].map(csvCell).join(','));
    ids.forEach(function (id) {
      var store = findStore(all, id);
      if (!store) return;
      var entry = getEntry(data, id);
      var biz = entry.biz || emptyBiz();
      var bank = entry.bank || emptyBank();
      lines.push([store.name, biz.name, biz.owner, biz.bizNo, biz.openDate, biz.bizType, biz.address, biz.phone, bank.bank, bank.account, bank.holder, bank.memo].map(csvCell).join(','));
    });
    lines.push('');
    lines.push(['점포', '직급', '이름', '연락처', '메모'].map(csvCell).join(','));
    ids.forEach(function (id) {
      var store = findStore(all, id);
      if (!store) return;
      var entry = getEntry(data, id);
      (entry.staff || []).forEach(function (s) {
        lines.push([store.name, s.rank, s.name, formatPhone(s.phone) || s.phone, s.memo].map(csvCell).join(','));
      });
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  /* ---------- 11) 클립보드 ---------- */

  function legacyCopy(text) {
    try {
      if (typeof document === 'undefined' || !document || !document.createElement || !document.body) return false;
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      if (ta.select) ta.select();
      var ok = !!(document.execCommand && document.execCommand('copy'));
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  /* 복사 후 토스트: 클립보드 API → execCommand 폴백 → 실패 안내 */
  function copyAndToast(text) {
    var value = String(text === null || text === undefined ? '' : text);
    if (!value) {
      util.toast('복사할 내용이 없습니다.', 'error');
      return false;
    }
    var clip = (typeof navigator !== 'undefined' && navigator) ? navigator.clipboard : null;
    var handled = false;
    if (clip && typeof clip.writeText === 'function') {
      try {
        var res = clip.writeText(value);
        if (res && typeof res.then === 'function') {
          res.then(function () { util.toast('복사했어요!'); }, function () {
            if (legacyCopy(value)) util.toast('복사했어요!');
            else util.toast('복사하지 못했습니다. 길게 눌러 직접 복사해 주세요.', 'error');
          });
          return true;
        }
        handled = true;
      } catch (e) {
        handled = false;
      }
    }
    if (!handled) handled = legacyCopy(value);
    if (handled) {
      util.toast('복사했어요!');
      return true;
    }
    util.toast('복사하지 못했습니다. 길게 눌러 직접 복사해 주세요.', 'error');
    return false;
  }

  /* ---------- 12) 이미지 축소(선택 기능) ---------- */

  function shrinkImageFile(file, done) {
    var cb = typeof done === 'function' ? done : function () {};
    if (typeof FileReader === 'undefined' || typeof Image === 'undefined') {
      cb('', '이 브라우저에서는 이미지 미리보기를 지원하지 않습니다.');
      return;
    }
    var reader = null;
    try { reader = new FileReader(); } catch (e) { cb('', '이미지를 읽지 못했습니다.'); return; }
    reader.onload = function () {
      var img = null;
      try { img = new Image(); } catch (e1) { cb('', '이미지를 읽지 못했습니다.'); return; }
      img.onload = function () {
        try {
          var max = 480;
          var w = img.width || max;
          var h = img.height || max;
          var scale = Math.min(1, max / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          var ctx = canvas.getContext ? canvas.getContext('2d') : null;
          if (!ctx) { cb('', '이미지를 줄이지 못했습니다.'); return; }
          ctx.drawImage(img, 0, 0, cw, ch);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          if (!isSafeImageData(dataUrl)) { cb('', '이미지를 줄이지 못했습니다.'); return; }
          cb(dataUrl, '');
        } catch (e2) {
          cb('', '이미지를 줄이지 못했습니다.');
        }
      };
      img.onerror = function () { cb('', '이미지 파일을 읽지 못했습니다.'); };
      img.src = String(reader.result || '');
    };
    reader.onerror = function () { cb('', '이미지 파일을 읽지 못했습니다.'); };
    try { reader.readAsDataURL(file); } catch (e3) { cb('', '이미지 파일을 읽지 못했습니다.'); }
  }

  /* ---------- 13) 다운로드 ---------- */

  function downloadText(text, filename, mime) {
    try {
      if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
        util.toast('이 브라우저에서는 파일 저장을 지원하지 않습니다.', 'error');
        return false;
      }
      var blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
      return true;
    } catch (e2) {
      util.toast('파일을 저장하지 못했습니다.', 'error');
      return false;
    }
  }

  /* ---------- 14) 뷰 (mount) ---------- */

  function mount(container, item, params) {
    var adapter = createLocalAdapter();
    var p = params || {};
    var stores = storeList();
    var initialStore = p.store ? String(p.store) : (stores.length ? stores[0].id : '');
    if (!findStore(stores, initialStore)) initialStore = stores.length ? stores[0].id : '';
    var data = adapter.load();
    var state = {
      storeId: initialStore,
      q: p.q ? String(p.q) : '',
      account: (WS.auth && WS.auth.getAccount) ? WS.auth.getAccount() : null,
      actionStaffId: '',
      infoModal: false,
      docModal: false,
      docEditingId: '',
      staffModal: false,
      staffEditingId: '',
      pendingImage: '',
      docDraft: null,
      error: ''
    };

    function refreshStores() {
      stores = storeList();
      if (!findStore(stores, state.storeId)) state.storeId = stores.length ? stores[0].id : '';
    }

    function currentStore() {
      return findStore(stores, state.storeId);
    }

    function currentEntry() {
      return getEntry(data, state.storeId);
    }

    function canManage() {
      return canManageContacts(state.account, state.storeId);
    }

    function fieldValue(selector) {
      try {
        var el = container.querySelector(selector);
        if (!el || el.value === undefined || el.value === null) return '';
        return String(el.value);
      } catch (e) {
        return '';
      }
    }

    function headHtml() {
      return '' +
        '<div class="page-head contacts-head">' +
          '<div>' +
            '<span class="eyebrow">HARE,HARE · WORKSPACE</span>' +
            '<h2>직원 연락처 및 서류</h2>' +
            '<p>점포 ' + stores.length + '곳의 사업자 · 통장 정보와 서류, 담당자 연락처를 한 화면에서 확인합니다. 담당자를 누르면 전화 · 문자 · 번호 복사를 바로 할 수 있습니다.</p>' +
          '</div>' +
          '<div class="page-actions">' +
            '<span class="badge badge-muted">' + esc(PREVIEW_LABEL) + '</span>' +
            '<span class="badge badge-warn">민감 정보</span>' +
            (canManage() ? '<span class="badge badge-accent">관리자 편집 가능</span>' : '') +
          '</div>' +
        '</div>' +
        '<p class="contacts-notice" role="note"><strong>민감 정보 안내</strong> ' + esc(SENSITIVE_NOTICE) + '</p>';
    }

    function toolbarHtml() {
      return '' +
        '<div class="contacts-toolbar">' +
          storeTabsHtml(stores, state.storeId, data) +
          '<div class="contacts-searchbar">' +
            '<label class="contacts-search">' +
              '<span class="contacts-search-icon" aria-hidden="true">🔍</span>' +
              '<input type="search" data-contacts-search value="' + esc(state.q) + '" placeholder="전체 검색 — 이름 · 직급 · 연락처 · 사업자등록번호 · 은행" aria-label="전체 점포 검색">' +
            '</label>' +
            '<button type="button" class="btn btn-sm contacts-search-clear' + (state.q ? '' : ' is-hidden') + '" data-action="search-clear">검색 지우기 ✕</button>' +
          '</div>' +
        '</div>';
    }

    function bodyHtml() {
      if (!stores.length) {
        return '<section class="card empty">등록된 점포가 없습니다. 스케줄의 <strong>매장 · 공장 관리</strong>에서 매장을 추가하면 이 화면에도 자동으로 표시됩니다.</section>';
      }
      if (state.q) return searchResultsHtml(stores, state.q, state.account, data, stores);
      var store = currentStore();
      return storePanelHtml(store, currentEntry(), state.account);
    }

    function modalsHtml() {
      var html = '';
      var store = currentStore();
      if (!store) return html;
      var entry = currentEntry();
      if (state.actionStaffId) {
        var staff = findStaff(entry, state.actionStaffId);
        if (staff) html += actionModalHtml(store, staff);
        else state.actionStaffId = '';
      }
      if (state.infoModal) html += infoModalHtml(store, entry);
      if (state.docModal) html += docModalHtml(store, entry, state.docEditingId, state.pendingImage, state.docDraft);
      if (state.staffModal) html += staffModalHtml(store, entry, state.staffEditingId);
      return html;
    }

    function render() {
      refreshStores();
      container.innerHTML = '' +
        '<div class="contacts-page" data-contacts-root>' +
          headHtml() +
          toolbarHtml() +
          '<div class="contacts-body" data-contacts-body>' + bodyHtml() + '</div>' +
          modalsHtml() +
        '</div>';
      focusModal();
    }

    /* 팝업이 열려 있으면 닫기 버튼으로 초점을 옮겨 Esc·스크린리더가 바로 동작하게 합니다. */
    function focusModal() {
      if (!hasModal()) return;
      try {
        var el = container.querySelector('[data-action="action-close"], [data-action="info-cancel"], [data-action="doc-cancel"], [data-action="staff-cancel"]');
        if (el && typeof el.focus === 'function') el.focus();
      } catch (e) { /* ignore */ }
    }

    function hasModal() {
      return !!(state.actionStaffId || state.infoModal || state.docModal || state.staffModal);
    }

    /* 검색 입력은 결과 영역만 다시 그려 포커스를 유지합니다. */
    function refreshBody() {
      var el = null;
      try { el = container.querySelector('[data-contacts-body]'); } catch (e) { el = null; }
      if (!el) { render(); return; }
      el.innerHTML = bodyHtml();
      var clearBtn = null;
      try { clearBtn = container.querySelector('[data-action="search-clear"]'); } catch (e2) { clearBtn = null; }
      if (clearBtn && clearBtn.classList) {
        if (state.q) clearBtn.classList.remove('is-hidden');
        else clearBtn.classList.add('is-hidden');
      }
    }

    function closeModals() {
      state.actionStaffId = '';
      state.infoModal = false;
      state.docModal = false;
      state.docEditingId = '';
      state.staffModal = false;
      state.staffEditingId = '';
      state.pendingImage = '';
    }

    function openStaffAction(storeId, staffId) {
      var store = findStore(stores, storeId);
      if (!store) return;
      if (state.storeId !== storeId) state.storeId = storeId;
      var entry = getEntry(data, storeId);
      if (!findStaff(entry, staffId)) {
        util.toast('담당자 정보를 찾을 수 없습니다.', 'error');
        return;
      }
      state.actionStaffId = staffId;
      render();
    }

    /* ---- 수정 동작 ---- */

    function saveInfo() {
      if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
      var store = currentStore();
      if (!store) return;
      var result = saveStoreInfo(data, store.id, {
        biz: {
          name: fieldValue('[data-info-field="name"]'),
          owner: fieldValue('[data-info-field="owner"]'),
          bizNo: fieldValue('[data-info-field="bizNo"]'),
          openDate: fieldValue('[data-info-field="openDate"]'),
          bizType: fieldValue('[data-info-field="bizType"]'),
          address: fieldValue('[data-info-field="address"]'),
          phone: fieldValue('[data-info-field="phone"]'),
          memo: fieldValue('[data-info-field="memo"]')
        },
        bank: {
          bank: fieldValue('[data-info-field="bank"]'),
          account: fieldValue('[data-info-field="account"]'),
          holder: fieldValue('[data-info-field="holder"]'),
          memo: fieldValue('[data-info-field="bankMemo"]')
        }
      }, state.account);
      if (!result.ok) { util.toast(result.error, 'error'); return; }
      adapter.save(data);
      state.infoModal = false;
      render();
      util.toast(store.name + ' 사업자 · 통장 정보를 저장했습니다.');
    }

    function saveDoc() {
      if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
      var store = currentStore();
      if (!store) return;
      var input = {
        title: fieldValue('[data-doc-field="title"]'),
        memo: fieldValue('[data-doc-field="memo"]'),
        url: fieldValue('[data-doc-field="url"]'),
        image: state.pendingImage
      };
      var result = state.docEditingId
        ? updateDoc(data, store.id, state.docEditingId, input, state.account)
        : addDoc(data, store.id, input, state.account);
      if (!result.ok) { util.toast(result.error, 'error'); return; }
      adapter.save(data);
      state.docModal = false;
      state.docEditingId = '';
      state.pendingImage = '';
      state.docDraft = null;
      render();
      util.toast('서류를 저장했습니다.');
    }

    function saveStaff() {
      if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
      var store = currentStore();
      if (!store) return;
      var input = {
        rank: fieldValue('[data-staff-field="rank"]'),
        name: fieldValue('[data-staff-field="name"]'),
        phone: fieldValue('[data-staff-field="phone"]'),
        memo: fieldValue('[data-staff-field="memo"]')
      };
      var result = state.staffEditingId
        ? updateStaff(data, store.id, state.staffEditingId, input, state.account)
        : addStaff(data, store.id, input, state.account);
      if (!result.ok) { util.toast(result.error, 'error'); return; }
      adapter.save(data);
      state.staffModal = false;
      state.staffEditingId = '';
      render();
      util.toast('담당자 연락처를 저장했습니다.');
    }

    function exportCsv(all) {
      if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
      var store = currentStore();
      var ids = all ? stores.map(function (s) { return s.id; }) : (store ? [store.id] : []);
      if (!ids.length) { util.toast('내보낼 점포가 없습니다.', 'error'); return; }
      var text = buildCsv(ids, stores, data);
      var filename = csvFilename(all ? '전체' : (store ? store.name : '점포'));
      if (downloadText(text, filename)) util.toast(filename + ' 파일을 내려받았습니다.');
    }

    function onDocFile(input) {
      if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
      var file = input && input.files ? input.files[0] : null;
      if (!file) return;
      if (String(file.type || '').indexOf('image/') !== 0) {
        util.toast('이미지 파일만 미리보기로 저장할 수 있습니다. PDF · 문서는 링크로 등록해 주세요.', 'error');
        return;
      }
      shrinkImageFile(file, function (dataUrl, err) {
        if (err || !dataUrl) { util.toast(err || '이미지를 읽지 못했습니다.', 'error'); return; }
        if (!isSafeImageData(dataUrl)) { util.toast('이미지가 너무 큽니다. 더 작은 사진으로 다시 시도해 주세요.', 'error'); return; }
        state.pendingImage = dataUrl;
        /* 이미지 미리보기를 그리느라 다시 그려도 입력 중이던 제목·메모·링크는 유지합니다. */
        state.docDraft = {
          title: fieldValue('[data-doc-field="title"]'),
          memo: fieldValue('[data-doc-field="memo"]'),
          url: fieldValue('[data-doc-field="url"]')
        };
        render();
        util.toast('이미지 미리보기를 준비했습니다. 저장을 눌러 주세요.');
      });
    }

    /* ---- 이벤트 ---- */

    function handleClick(e) {
      var target = e && e.target ? e.target : {};
      /* 배경(백드롭) 자체를 누르면 닫기 — 카드 내부 클릭은 닫히지 않습니다. */
      if (target.getAttribute && target.getAttribute('data-action') === 'modal-backdrop') {
        closeModals();
        render();
        return;
      }
      var btn = target.closest ? target.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-action') || '';

      if (action === 'store-select') {
        var sid = btn.getAttribute('data-store-id') || btn.getAttribute('data-contacts-store') || '';
        if (sid && findStore(stores, sid)) {
          state.storeId = sid;
          state.q = '';
          closeModals();
          render();
        }
        return;
      }
      if (action === 'search-clear') {
        state.q = '';
        render();
        return;
      }
      if (action === 'copy') {
        copyAndToast(btn.getAttribute('data-copy') || '');
        return;
      }
      if (action === 'staff-open') {
        var staffKey = btn.getAttribute('data-staff') || btn.getAttribute('data-staff-id') || '';
        openStaffAction(btn.getAttribute('data-store-id') || state.storeId, staffKey);
        return;
      }
      if (action === 'action-close') {
        state.actionStaffId = '';
        render();
        return;
      }
      if (action === 'info-edit') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        state.infoModal = true;
        render();
        return;
      }
      if (action === 'info-cancel') {
        state.infoModal = false;
        render();
        return;
      }
      if (action === 'info-save') {
        saveInfo();
        return;
      }
      if (action === 'doc-add') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        state.docModal = true;
        state.docEditingId = '';
        state.pendingImage = '';
        state.docDraft = null;
        render();
        return;
      }
      if (action === 'doc-edit') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        state.docModal = true;
        state.docEditingId = btn.getAttribute('data-doc') || '';
        state.pendingImage = '';
        state.docDraft = null;
        render();
        return;
      }
      if (action === 'doc-cancel') {
        state.docModal = false;
        state.docEditingId = '';
        state.pendingImage = '';
        state.docDraft = null;
        render();
        return;
      }
      if (action === 'doc-save') {
        saveDoc();
        return;
      }
      if (action === 'doc-del') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        var docId = btn.getAttribute('data-doc') || '';
        var doc = findDoc(currentEntry(), docId);
        if (!doc) return;
        var ask = true;
        try {
          if (typeof window.confirm === 'function') ask = window.confirm('서류 「' + doc.title + '」를 삭제할까요?');
        } catch (e1) { ask = true; }
        if (!ask) return;
        var delDoc = removeDoc(data, state.storeId, docId, state.account);
        if (!delDoc.ok) { util.toast(delDoc.error, 'error'); return; }
        adapter.save(data);
        render();
        util.toast('서류를 삭제했습니다.');
        return;
      }
      if (action === 'staff-add') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        state.staffModal = true;
        state.staffEditingId = '';
        render();
        return;
      }
      if (action === 'staff-edit') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        state.staffModal = true;
        state.staffEditingId = btn.getAttribute('data-staff') || '';
        render();
        return;
      }
      if (action === 'staff-cancel') {
        state.staffModal = false;
        state.staffEditingId = '';
        render();
        return;
      }
      if (action === 'staff-save') {
        saveStaff();
        return;
      }
      if (action === 'staff-del') {
        if (!canManage()) { util.toast(LOCK_MESSAGE, 'error'); return; }
        var staffId = btn.getAttribute('data-staff') || '';
        var staff = findStaff(currentEntry(), staffId);
        if (!staff) return;
        var askStaff = true;
        try {
          if (typeof window.confirm === 'function') askStaff = window.confirm('담당자 「' + staff.name + '」을(를) 삭제할까요?');
        } catch (e2) { askStaff = true; }
        if (!askStaff) return;
        var delStaff = removeStaff(data, state.storeId, staffId, state.account);
        if (!delStaff.ok) { util.toast(delStaff.error, 'error'); return; }
        adapter.save(data);
        render();
        util.toast('담당자를 삭제했습니다.');
        return;
      }
      if (action === 'csv-current') { exportCsv(false); return; }
      if (action === 'csv-all') { exportCsv(true); return; }
    }

    function handleInput(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      if (t.matches('[data-contacts-search]')) {
        state.q = t.value || '';
        refreshBody();
      }
    }

    function handleChange(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      if (t.matches('[data-doc-file]')) onDocFile(t);
    }

    function handleKeydown(e) {
      var key = e && e.key;
      if (key === 'Escape') {
        if (hasModal()) {
          if (e.preventDefault) e.preventDefault();
          closeModals();
          render();
        }
        return;
      }
      if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
        var t = e && e.target ? e.target : null;
        var btn = t && t.closest ? t.closest('[data-action="staff-open"], [data-action="store-select"]') : null;
        if (btn && btn.getAttribute('data-action') === 'staff-open') {
          if (e.preventDefault) e.preventDefault();
          openStaffAction(btn.getAttribute('data-store-id') || state.storeId, btn.getAttribute('data-staff') || btn.getAttribute('data-staff-id') || '');
        }
      }
    }

    /* Esc 는 초점이 화면 밖에 있어도(모달을 누른 뒤 등) 닫히도록 문서 전체에서 받습니다. */
    function handleDocumentKeydown(e) {
      if (!e || e.key !== 'Escape') return;
      if (!hasModal()) return;
      if (e.preventDefault) e.preventDefault();
      closeModals();
      render();
    }

    var offAuth = (WS.auth && WS.auth.subscribe) ? WS.auth.subscribe(function (account) {
      state.account = account || null;
      if (state.infoModal || state.docModal || state.staffModal) return; /* 입력 중 보호 */
      render();
    }) : function () {};

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    try { if (typeof document !== 'undefined' && document && document.addEventListener) document.addEventListener('keydown', handleDocumentKeydown); } catch (e0) { /* ignore */ }
    render();

    return function cleanup() {
      try { if (offAuth) offAuth(); } catch (e) { /* ignore */ }
      try { if (typeof document !== 'undefined' && document && document.removeEventListener) document.removeEventListener('keydown', handleDocumentKeydown); } catch (e0) { /* ignore */ }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
    };
  }

  /* ---------- export ---------- */

  WS.views.contacts = {
    mount: mount,
    helpers: {
      STORAGE_KEY: STORAGE_KEY,
      FUTURE_BASE_PATH: FUTURE_BASE_PATH,
      PREVIEW_LABEL: PREVIEW_LABEL,
      SENSITIVE_NOTICE: SENSITIVE_NOTICE,
      LOCK_TEXT: LOCK_TEXT,
      LOCK_MESSAGE: LOCK_MESSAGE,
      ACTION_HINT: ACTION_HINT,
      SAMPLE_HINT: SAMPLE_HINT,
      MAX_DOCS: MAX_DOCS,
      MAX_STAFF: MAX_STAFF,
      MAX_IMAGE_LEN: MAX_IMAGE_LEN,
      MANAGE_ROLES: MANAGE_ROLES,
      canManageContacts: canManageContacts,
      digitsOnly: digitsOnly,
      formatPhone: formatPhone,
      telHref: telHref,
      smsHref: smsHref,
      safeUrl: safeUrl,
      isSafeImageData: isSafeImageData,
      csvCell: csvCell,
      csvFilename: csvFilename,
      buildCsv: buildCsv,
      storeList: storeList,
      findStore: findStore,
      emptyEntry: emptyEntry,
      emptyData: emptyData,
      normalizeData: normalizeData,
      normalizeEntry: normalizeEntry,
      getEntry: getEntry,
      buildSampleData: buildSampleData,
      loadData: loadData,
      saveData: saveData,
      createLocalAdapter: createLocalAdapter,
      createFirebaseAdapter: createFirebaseAdapter,
      saveStoreInfo: saveStoreInfo,
      addDoc: addDoc,
      updateDoc: updateDoc,
      removeDoc: removeDoc,
      addStaff: addStaff,
      updateStaff: updateStaff,
      removeStaff: removeStaff,
      searchContacts: searchContacts,
      storeTabsHtml: storeTabsHtml,
      storePanelHtml: storePanelHtml,
      searchResultsHtml: searchResultsHtml,
      actionModalHtml: actionModalHtml,
      infoModalHtml: infoModalHtml,
      docModalHtml: docModalHtml,
      staffModalHtml: staffModalHtml,
      staffRowHtml: staffRowHtml,
      fieldRowHtml: fieldRowHtml,
      copyAndToast: copyAndToast
    }
  };
})();
