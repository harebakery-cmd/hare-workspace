/*
 * 재료 · 원산지 라벨 통합 저장소 (shared/catalog/ingredients)
 * ------------------------------------------------------------
 * · 라벨 사진 한 장을 브라우저에서 자동 압축(최대 900px · JPEG q0.68 · 120KB 이하)해
 *   hareharePortal/shared/catalog/ingredients/{id} 에 저장합니다.
 *   (shared/catalog 는 이미 게시된 규칙상 읽기 공개 · 쓰기 hare01/active admin 아래 자식 노드라
 *    Firebase 규칙을 다시 게시할 필요가 없습니다. products/originSelection 등 다른 자식 노드는 건드리지 않습니다.)
 * · 레코드: { id, ingredientName, productName, origin, weight, ingredients, allergens[], importer,
 *            labelImageDataUrl, updatedAt, updatedBy }
 * · AI 자동 판독: Cloudflare Worker(Gemini Flash) 중계기 URL 을
 *   shared/catalog/ingredientsMeta/ocrWorkerUrl 에 저장(관리자만 수정, 자동 write 0건).
 *   오프라인/테스트에서는 localStorage('hare-ws-ocr-worker-url') fallback.
 *   Worker 요청: POST { imageBase64, mimeType } → 응답: { ok: true, result: { ingredientName, productName, origin,
 *   weight, ingredients, allergens, importer, rawNotes } }
 * · 원산지(원라벨 관리) 화면의 '재료 · 라벨 라이브러리' 탭, 배합표(라벨 불러오기 버튼 · 원산지 배지 · 사진 보기),
 *   쇼카드/POP 스튜디오(연결된 재료·라벨 · 수동 선택 · 사진 확대)가 이 모듈 하나를 실시간 구독합니다.
 * · 자동 write 0건: start()/subscribe 는 읽기(onValue)만 하며, 저장·삭제·Worker URL 저장은
 *   사용자가 버튼을 눌렀을 때만 실행합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config || {};
  var util = WS.util || {};
  var esc = util.esc || function (v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };

  var CATALOG_PATH = (cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog';
  var INGREDIENTS_PATH = (cfg.paths && cfg.paths.catalogIngredients) || (CATALOG_PATH + '/ingredients');
  var META_PATH = (cfg.paths && cfg.paths.catalogIngredientsMeta) || (CATALOG_PATH + '/ingredientsMeta');
  var WORKER_URL_KEY = 'hare-ws-ocr-worker-url';
  var PREVIEW_KEY = 'hare-ws-ingredients-preview';

  /* 이미지 자동 압축 규격: 최대 900px(800~1000px 범위) · JPEG quality 0.68 · 목표 120KB 이하 */
  var COMPRESS = { maxSide: 900, quality: 0.68, maxBytes: 120 * 1024, minQuality: 0.40, minSide: 640 };

  var state = {
    started: false,
    live: false,
    ready: false,
    error: '',
    list: [],
    map: {},
    workerUrl: '',
    metaLoaded: false,
    listeners: [],
    unsubList: null,
    unsubMeta: null
  };

  /* 라이브러리 탭 UI 상태 (탭을 오가도 입력 중인 초안 유지) */
  var libState = {
    formOpen: false,
    editingId: '',
    draft: null,
    preview: null,
    ocrBusy: false,
    ocrNotes: '',
    ocrError: '',
    saving: false,
    saveError: '',
    search: '',
    settingsOpen: false,
    settingsUrl: '',
    settingsSaving: false,
    settingsError: ''
  };

  /* ---------------- 1) 순수 정규화 · 매칭 함수 ---------------- */

  function text(v) { return String(v === null || v === undefined ? '' : v).trim(); }

  function normalizeAllergens(v) {
    if (Array.isArray(v)) {
      return v.map(text).filter(function (x) { return !!x; });
    }
    var s = text(v);
    if (!s) return [];
    return s.split(/[,、/·]+/).map(text).filter(function (x) { return !!x; });
  }

  /* 원산지 국가명 → '미국산' 형태. 이미 '산'으로 끝나면 그대로, '국내'는 '국내산' */
  function formatOriginLabel(origin) {
    var s = text(origin);
    if (!s) return '';
    return s.split(/\s*[,、/·]\s*/).filter(function (x) { return !!x; }).map(function (part) {
      var p = part.trim();
      if (!p) return '';
      if (/산$/.test(p)) return p;
      if (p === '국내' || p === '한국' || p === '국산') return p === '국내' ? '국내산' : '국산';
      return p + '산';
    }).filter(function (x) { return !!x; }).join(', ');
  }

  function normalizeIngredient(input, key) {
    var i = input || {};
    var id = text(i.id) || text(key) || '';
    return {
      id: id,
      ingredientName: text(i.ingredientName),
      productName: text(i.productName),
      origin: text(i.origin),
      weight: text(i.weight),
      ingredients: text(i.ingredients),
      allergens: normalizeAllergens(i.allergens !== undefined && i.allergens !== null && i.allergens !== '' ? i.allergens : i.allergensText),
      importer: text(i.importer),
      labelImageDataUrl: text(i.labelImageDataUrl),
      updatedAt: text(i.updatedAt),
      updatedBy: text(i.updatedBy)
    };
  }

  function rawEntries(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(function (row, i) {
        return (row && typeof row === 'object') ? { key: String(i), row: row } : null;
      }).filter(function (x) { return !!x; });
    }
    if (typeof raw !== 'object') return [];
    return Object.keys(raw).map(function (k) {
      var row = raw[k];
      return (row && typeof row === 'object') ? { key: k, row: row } : null;
    }).filter(function (x) { return !!x; });
  }

  function buildList(raw) {
    var list = rawEntries(raw).map(function (e) { return normalizeIngredient(e.row, e.key); })
      .filter(function (x) { return !!(x.id && (x.ingredientName || x.productName || x.labelImageDataUrl)); });
    list.sort(function (a, b) {
      var d = a.ingredientName.localeCompare(b.ingredientName, 'ko');
      if (d) return d;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
    return list;
  }

  function mapOf(list) {
    var map = {};
    (list || []).forEach(function (ing) { if (ing && ing.id) map[ing.id] = ing; });
    return map;
  }

  /* 카드 제목 · 원산지 문구: '호두(미국산)' */
  function displayTitle(ing) {
    var i = ing || {};
    var name = text(i.ingredientName) || text(i.productName) || '이름 없는 재료';
    var originLabel = formatOriginLabel(i.origin);
    return originLabel ? (name + '(' + originLabel + ')') : name;
  }

  function compact(v) {
    return text(v).toLowerCase().replace(/\s+/g, '').replace(/[()[\]{}·,.\-_/\\:;'"~!?]+/g, '');
  }

  /* 재료명으로 라이브러리 재료 찾기 (정확 일치 → 배합표 이름 안에 포함된 경우) */
  function findByIngredientName(name, list) {
    var q = text(name);
    if (!q) return null;
    var qk = compact(q);
    if (!qk) return null;
    var arr = list || getList();
    if (!arr.length) return null;
    for (var i = 0; i < arr.length; i++) {
      var ing = arr[i];
      var nk = compact(ing.ingredientName);
      var pk = compact(ing.productName);
      if ((nk && nk === qk) || (pk && pk === qk)) return ing;
    }
    for (var j = 0; j < arr.length; j++) {
      var ing2 = arr[j];
      var nk2 = compact(ing2.ingredientName);
      if (nk2 && nk2.length >= 2 && qk.indexOf(nk2) >= 0) return ing2;
    }
    return null;
  }

  /* 제품의 원산지 텍스트 · 배합표 재료명과 일치하는 라이브러리 재료 (쇼카드 자동 연결) */
  function matchForProduct(entry, list) {
    if (!entry) return [];
    var arr = list || getList();
    if (!arr.length) return [];
    var texts = [];
    if (Array.isArray(entry.origins)) texts = texts.concat(entry.origins);
    if (Array.isArray(entry.originRanks)) texts = texts.concat(entry.originRanks);
    var recipe = entry['배합표'] || entry.recipe || (entry.raw && (entry.raw['배합표'] || entry.raw.recipe));
    if (Array.isArray(recipe)) {
      recipe.forEach(function (r) { if (r && r.name) texts.push(r.name); });
    }
    var hay = compact(texts.join(' '));
    if (!hay) return [];
    var out = [];
    arr.forEach(function (ing) {
      var nk = compact(ing.ingredientName);
      if (nk) {
        if (hay.indexOf(nk) >= 0) out.push(ing);
        return;
      }
      var pk = compact(ing.productName);
      if (pk && pk.length >= 2 && hay.indexOf(pk) >= 0) out.push(ing);
    });
    return out;
  }

  /* ---------------- 2) 실시간 구독 · 상태 ---------------- */

  function realtimeAvailable() {
    var st = WS.store;
    return !!(st && st.db && typeof st.ref === 'function' && typeof st.onValue === 'function');
  }

  function isRealtime() { return realtimeAvailable(); }
  function isReady() { return state.ready === true; }
  function getSyncState() {
    return { live: realtimeAvailable(), started: state.started, ready: state.ready, error: state.error, path: INGREDIENTS_PATH, metaPath: META_PATH };
  }

  function currentAccount() {
    return (WS.auth && typeof WS.auth.getAccount === 'function') ? WS.auth.getAccount() : null;
  }

  /* 관리자(최고관리자 isRoot 또는 승인된 active admin)만 저장할 수 있습니다. */
  function canManage(account) {
    var acc = account !== undefined ? account : currentAccount();
    if (!acc) return false;
    if (acc.isRoot === true) return true;
    return acc.active === true && acc.role === 'admin';
  }

  function currentUid() {
    var acc = currentAccount();
    return acc ? text(acc.uid || acc.id || '') : '';
  }

  function notify() {
    state.listeners.slice().forEach(function (cb) {
      try { cb(getSyncState()); } catch (e) { /* ignore */ }
    });
  }

  function readLocalWorkerUrl() {
    try { return text(localStorage.getItem(WORKER_URL_KEY) || ''); } catch (e) { return ''; }
  }
  function writeLocalWorkerUrl(url) {
    try {
      if (url) localStorage.setItem(WORKER_URL_KEY, url);
      else localStorage.removeItem(WORKER_URL_KEY);
    } catch (e) { /* ignore */ }
  }

  function readPreviewList() {
    try {
      var raw = localStorage.getItem(PREVIEW_KEY);
      if (!raw) return [];
      return buildList(JSON.parse(raw));
    } catch (e) { return []; }
  }
  function writePreviewList(list) {
    try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(list || [])); } catch (e) { /* ignore */ }
  }

  /* 실시간 모드 시작 — 읽기 구독만 하며 자동 write 는 0건입니다. */
  function start() {
    if (state.started) return realtimeAvailable();
    state.started = true;
    if (!realtimeAvailable()) {
      state.live = false;
      state.ready = true;
      try { state.list = readPreviewList(); } catch (e) { state.list = []; }
      state.map = mapOf(state.list);
      notify();
      return false;
    }
    state.live = true;
    try {
      state.unsubList = WS.store.onValue(INGREDIENTS_PATH, function (raw) {
        state.list = buildList(raw);
        state.map = mapOf(state.list);
        state.ready = true;
        state.error = '';
        notify();
      }, function (err) {
        state.ready = true;
        state.error = '재료·라벨 저장소를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        notify();
      });
      state.unsubMeta = WS.store.onValue(META_PATH + '/ocrWorkerUrl', function (raw) {
        state.workerUrl = text(raw);
        state.metaLoaded = true;
        notify();
      }, function () {
        state.metaLoaded = true;
        notify();
      });
    } catch (e) {
      state.ready = true;
      state.error = '재료·라벨 저장소를 불러오지 못했습니다. ' + (e && e.message ? e.message : '');
      notify();
    }
    return true;
  }

  /* 뷰가 구독: 해제 함수 반환 */
  function subscribe(cb) {
    start();
    if (typeof cb === 'function') state.listeners.push(cb);
    return function () {
      var i = state.listeners.indexOf(cb);
      if (i >= 0) state.listeners.splice(i, 1);
    };
  }

  function getList() { return state.list.slice(); }
  function getById(id) { return (id && state.map[id]) ? state.map[id] : null; }

  /* 화면 표시용 목록을 직접 채웁니다 (오프라인 미리보기 · 테스트) */
  function setLocalList(list) {
    var normalized = buildList(list || []);
    normalized.forEach(function (row, i) { if (!row.id) row.id = 'ing-' + (i + 1); });
    state.list = buildList(normalized);
    state.map = mapOf(state.list);
    state.ready = true;
    notify();
    return getList();
  }

  function getWorkerUrl() {
    var meta = text(state.workerUrl);
    if (meta) return meta;
    return readLocalWorkerUrl();
  }

  /* ---------------- 3) 저장 · 삭제 · Worker URL (사용자 동작 시에만 write) ---------------- */

  function newId() {
    try {
      if (WS.store && WS.store.master && typeof WS.store.master.newId === 'function') return WS.store.master.newId('ing');
    } catch (e) { /* ignore */ }
    return 'ing-' + String(Date.now()) + Math.random().toString(16).slice(2, 8);
  }

  function upsertLocal(rec) {
    var list = state.list.slice();
    var found = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === rec.id) { found = i; break; }
    if (found >= 0) list[found] = rec; else list.push(rec);
    state.list = buildList(list);
    state.map = mapOf(state.list);
  }

  function removeLocal(id) {
    state.list = state.list.filter(function (x) { return x.id !== id; });
    state.map = mapOf(state.list);
  }

  function saveIngredient(input) {
    var rec = normalizeIngredient(input);
    if (!rec.ingredientName) return Promise.reject(new Error('재료명을 입력해 주세요.'));
    if (realtimeAvailable()) {
      if (!canManage()) {
        return Promise.reject(new Error('재료·라벨 저장은 관리자만 할 수 있습니다. (최고관리자 또는 승인된 관리자 로그인)'));
      }
      if (!rec.id) rec.id = newId();
      rec.updatedAt = new Date().toISOString();
      rec.updatedBy = currentUid();
      var targetId = rec.id;
      return Promise.resolve(WS.store.set(INGREDIENTS_PATH + '/' + targetId, rec)).then(function () {
        upsertLocal(rec);
        state.ready = true;
        notify();
        return rec;
      });
    }
    if (!rec.id) rec.id = newId();
    rec.updatedAt = new Date().toISOString();
    rec.updatedBy = currentUid();
    upsertLocal(rec);
    writePreviewList(state.list);
    state.ready = true;
    notify();
    return Promise.resolve(rec);
  }

  function deleteIngredient(id) {
    var target = text(id);
    if (!target) return Promise.reject(new Error('삭제할 재료를 찾을 수 없습니다.'));
    if (realtimeAvailable()) {
      if (!canManage()) {
        return Promise.reject(new Error('재료·라벨 삭제는 관리자만 할 수 있습니다. (최고관리자 또는 승인된 관리자 로그인)'));
      }
      return Promise.resolve(WS.store.remove(INGREDIENTS_PATH + '/' + target)).then(function () {
        removeLocal(target);
        notify();
        return true;
      });
    }
    removeLocal(target);
    writePreviewList(state.list);
    notify();
    return Promise.resolve(true);
  }

  function saveWorkerUrl(url) {
    var u = text(url);
    if (u && !/^https?:\/\//i.test(u)) return Promise.reject(new Error('Worker 주소는 https:// 로 시작해야 합니다.'));
    if (realtimeAvailable()) {
      if (!canManage()) {
        return Promise.reject(new Error('AI 판독 설정은 관리자만 변경할 수 있습니다. (최고관리자 또는 승인된 관리자 로그인)'));
      }
      return Promise.resolve(WS.store.set(META_PATH + '/ocrWorkerUrl', u)).then(function () {
        state.workerUrl = u;
        state.metaLoaded = true;
        notify();
        return u;
      });
    }
    writeLocalWorkerUrl(u);
    state.workerUrl = u;
    state.metaLoaded = true;
    notify();
    return Promise.resolve(u);
  }

  /* ---------------- 4) AI 자동 판독 (Cloudflare Worker 연결) ---------------- */

  function buildOcrRequest(imageDataUrl) {
    var s = text(imageDataUrl);
    var m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(s);
    if (m) {
      return { imageBase64: m[3] || '', mimeType: m[1] || 'image/jpeg' };
    }
    return { imageBase64: s, mimeType: 'image/jpeg' };
  }

  function normalizeOcrResult(result) {
    var r = result || {};
    return {
      ingredientName: text(r.ingredientName),
      productName: text(r.productName),
      origin: text(r.origin),
      weight: text(r.weight),
      ingredients: text(r.ingredients),
      allergens: normalizeAllergens(r.allergens),
      importer: text(r.importer),
      rawNotes: text(r.rawNotes)
    };
  }

  /* 판독 결과를 등록/편집 초안에 채웁니다 (비어 있지 않은 값만 덮어씀) */
  function applyOcrResult(draft, result) {
    var d = {};
    var src = draft || {};
    Object.keys(src).forEach(function (k) { d[k] = src[k]; });
    var r = result || {};
    ['ingredientName', 'productName', 'origin', 'weight', 'ingredients', 'importer'].forEach(function (k) {
      if (text(r[k])) d[k] = text(r[k]);
    });
    var allergens = normalizeAllergens(r.allergens);
    if (allergens.length) d.allergensText = allergens.join(', ');
    return d;
  }

  var NO_WORKER_MESSAGE = 'AI 판독 설정에 Cloudflare Worker 주소를 먼저 연결해 주세요.';

  function callOcrWorker(imageDataUrl, workerUrlArg, fetchImpl) {
    var url = text(workerUrlArg !== undefined ? workerUrlArg : getWorkerUrl());
    if (!url) {
      var noUrlErr = new Error(NO_WORKER_MESSAGE);
      noUrlErr.code = 'NO_WORKER_URL';
      return Promise.reject(noUrlErr);
    }
    var payload = buildOcrRequest(imageDataUrl);
    if (!payload.imageBase64) {
      var noImgErr = new Error('먼저 라벨 사진을 올려 주세요.');
      noImgErr.code = 'NO_IMAGE';
      return Promise.reject(noImgErr);
    }
    var f = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(new Error('이 환경에서는 AI 판독을 호출할 수 없습니다.'));
    return Promise.resolve(f(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })).then(function (res) {
      if (!res) throw new Error('AI 판독 서버 응답이 없습니다.');
      if (res.ok === false) {
        var txt = (typeof res.text === 'function') ? res.text() : '';
        return Promise.resolve(txt).then(function (body) {
          var detail = '';
          try { var j = JSON.parse(body); if (j && j.error) detail = String(j.error); } catch (e) { /* ignore */ }
          throw new Error('AI 판독 호출 실패' + (detail ? ': ' + detail : ''));
        });
      }
      return (typeof res.json === 'function') ? res.json() : res;
    }).then(function (data) {
      if (!data || data.ok !== true) {
        throw new Error((data && data.error) ? data.error : 'AI 판독에 실패했습니다.');
      }
      return normalizeOcrResult(data.result);
    }, function (err) {
      if (err && (err.code === 'NO_WORKER_URL' || err.code === 'NO_IMAGE')) throw err;
      if (err && /AI 판독/.test(err.message || '')) throw err;
      var e2 = new Error('AI 판독 서버에 연결하지 못했습니다. Worker 주소와 인터넷 연결을 확인해 주세요.');
      e2.code = 'NETWORK';
      throw e2;
    });
  }

  /* ---------------- 5) 사진 자동 압축 (브라우저 canvas) ---------------- */

  function fitDimensions(w, h, maxSide) {
    var max = Number(maxSide) || COMPRESS.maxSide;
    var ww = Number(w) || 0;
    var hh = Number(h) || 0;
    if (ww <= 0 || hh <= 0) return { width: max, height: max };
    var scale = Math.min(1, max / Math.max(ww, hh));
    return { width: Math.max(1, Math.round(ww * scale)), height: Math.max(1, Math.round(hh * scale)) };
  }

  function dataUrlByteLength(dataUrl) {
    var s = String(dataUrl || '');
    var i = s.indexOf(',');
    var b64 = i >= 0 ? s.slice(i + 1) : s;
    var pad = (b64.slice(-2) === '==') ? 2 : (b64.slice(-1) === '=' ? 1 : 0);
    return Math.max(0, Math.floor(b64.length * 3 / 4) - pad);
  }

  function formatBytes(n) {
    var v = Number(n) || 0;
    if (v >= 1024 * 1024) return (Math.round(v / 1024 / 102.4) / 10) + 'MB';
    if (v >= 1024) return Math.round(v / 1024) + 'KB';
    return v + 'B';
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result || '')); };
        fr.onerror = function () { reject(new Error('사진을 읽지 못했습니다.')); };
        fr.readAsDataURL(file);
      } catch (e) { reject(e); }
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      try {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error('사진 형식을 읽지 못했습니다. (JPG · PNG 사진을 선택해 주세요)')); };
        img.src = src;
      } catch (e) { reject(e); }
    });
  }

  function compressLoadedImage(img, opts) {
    var o = opts || {};
    var maxSide = o.maxSide || COMPRESS.maxSide;
    var quality = o.quality || COMPRESS.quality;
    var maxBytes = o.maxBytes || COMPRESS.maxBytes;
    var srcW = img.naturalWidth || img.width || 0;
    var srcH = img.naturalHeight || img.height || 0;
    var dim = fitDimensions(srcW, srcH, maxSide);
    var canvas = document.createElement('canvas');
    canvas.width = dim.width;
    canvas.height = dim.height;
    var ctx = canvas.getContext('2d');
    var out = '';
    for (var attempt = 0; attempt < 5; attempt++) {
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      out = canvas.toDataURL('image/jpeg', quality);
      if (dataUrlByteLength(out) <= maxBytes) break;
      quality = Math.max(COMPRESS.minQuality, quality - 0.10);
      if (attempt >= 2 && Math.max(canvas.width, canvas.height) > COMPRESS.minSide) {
        var next = fitDimensions(Math.round(canvas.width * 0.82), Math.round(canvas.height * 0.82), COMPRESS.minSide);
        canvas.width = next.width;
        canvas.height = next.height;
      }
    }
    return {
      dataUrl: out,
      mimeType: 'image/jpeg',
      width: canvas.width,
      height: canvas.height,
      bytes: dataUrlByteLength(out),
      originalBytes: 0
    };
  }

  function compressImageFile(file, opts) {
    return readFileAsDataUrl(file).then(function (src) {
      return loadImage(src);
    }).then(function (img) {
      var res = compressLoadedImage(img, opts);
      res.originalBytes = file && file.size ? file.size : 0;
      return res;
    });
  }

  /* ---------------- 6) 공통 HTML 조각 ---------------- */

  function thumbHtml(ing, opts) {
    var o = opts || {};
    var title = displayTitle(ing);
    var src = text(ing && ing.labelImageDataUrl);
    if (!src) {
      return '<span class="ing-thumb ing-thumb-empty" aria-hidden="true">라벨<br>없음</span>';
    }
    if (o.viewable) {
      return '<button type="button" class="ing-thumb-btn" data-action="' + esc(o.action || 'ing-view') +
        '" data-ing-id="' + esc(ing.id) + '" aria-label="' + esc(title + ' 라벨 사진 확대') + '">' +
        '<img class="ing-thumb" src="' + esc(src) + '" alt="' + esc(title + ' 원산지 라벨') + '" loading="lazy"></button>';
    }
    return '<span class="ing-thumb-wrap"><img class="ing-thumb" src="' + esc(src) + '" alt="' + esc(title + ' 원산지 라벨') + '" loading="lazy"></span>';
  }

  function pickItemHtml(ing, attrs) {
    var title = displayTitle(ing);
    var subParts = [];
    if (ing.productName) subParts.push(ing.productName);
    if (ing.weight) subParts.push(ing.weight);
    if (ing.ingredients) subParts.push(ing.ingredients);
    return '<button type="button" class="ing-picker-item" ' + (attrs || '') + ' data-ing-id="' + esc(ing.id) + '">' +
        thumbHtml(ing) +
        '<span class="ing-picker-meta">' +
          '<strong class="ing-picker-title">' + esc(title) + '</strong>' +
          (subParts.length ? '<span class="ing-picker-sub">' + esc(subParts.join(' · ')) + '</span>' : '') +
        '</span>' +
      '</button>';
  }

  function emptyDraft() {
    return {
      id: '', ingredientName: '', productName: '', origin: '', weight: '',
      ingredients: '', allergensText: '', importer: '', labelImageDataUrl: ''
    };
  }

  function draftFromIngredient(ing) {
    var i = ing || {};
    return {
      id: text(i.id),
      ingredientName: text(i.ingredientName),
      productName: text(i.productName),
      origin: text(i.origin),
      weight: text(i.weight),
      ingredients: text(i.ingredients),
      allergensText: (i.allergens || []).join(', '),
      importer: text(i.importer),
      labelImageDataUrl: text(i.labelImageDataUrl)
    };
  }

  function recordFromDraft(draft) {
    var d = draft || {};
    var rec = {
      ingredientName: text(d.ingredientName),
      productName: text(d.productName),
      origin: text(d.origin),
      weight: text(d.weight),
      ingredients: text(d.ingredients),
      allergens: normalizeAllergens(d.allergensText),
      importer: text(d.importer),
      labelImageDataUrl: text(d.labelImageDataUrl)
    };
    if (text(d.id)) rec.id = text(d.id);
    return rec;
  }

  function previewInfoText(p) {
    if (!p || !p.dataUrl) return '';
    if (p.existing) return '기존 라벨 사진 · ' + formatBytes(dataUrlByteLength(p.dataUrl));
    return '자동 압축됨 · ' + (p.width || 0) + '×' + (p.height || 0) + ' · ' + formatBytes(p.bytes) + ' (JPEG q' + COMPRESS.quality + ')';
  }

  function ingCardHtml(ing, canManage) {
    var title = displayTitle(ing);
    var meta = [];
    if (ing.productName) meta.push('<span><b>제품명</b> ' + esc(ing.productName) + '</span>');
    if (ing.weight) meta.push('<span><b>중량</b> ' + esc(ing.weight) + '</span>');
    if (ing.ingredients) meta.push('<span><b>원재료</b> ' + esc(ing.ingredients) + '</span>');
    if (ing.allergens && ing.allergens.length) meta.push('<span><b>알레르기</b> ' + esc(ing.allergens.join(', ')) + '</span>');
    if (ing.importer) meta.push('<span><b>수입원</b> ' + esc(ing.importer) + '</span>');
    var updated = ing.updatedAt && util.formatDateTime ? util.formatDateTime(ing.updatedAt) : '';
    return '<article class="ing-card" data-ing-id="' + esc(ing.id) + '">' +
        thumbHtml(ing, { viewable: true, action: 'ing-view' }) +
        '<div class="ing-card-body">' +
          '<div class="ing-card-head">' +
            '<h3 class="ing-title">' + esc(title) + '</h3>' +
            '<div class="ing-actions">' +
              '<button type="button" class="btn btn-sm" data-action="ing-edit" data-ing-id="' + esc(ing.id) + '">편집</button>' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="ing-delete" data-ing-id="' + esc(ing.id) + '">삭제</button>' +
            '</div>' +
          '</div>' +
          (meta.length ? '<div class="ing-meta">' + meta.join('') + '</div>' : '') +
          (updated ? '<p class="ing-updated">' + esc(updated) + ' 수정</p>' : '') +
        '</div>' +
      '</article>';
  }

  function libraryCardsHtml(o) {
    var opts = o || {};
    var list = opts.list || [];
    var q = text(opts.search).toLowerCase();
    var shown = !q ? list : list.filter(function (ing) {
      var hay = [ing.ingredientName, ing.productName, ing.origin, formatOriginLabel(ing.origin), ing.weight,
        ing.ingredients, (ing.allergens || []).join(' '), ing.importer].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!list.length) {
      return '<div class="card empty ing-empty">등록된 재료·라벨이 없습니다. <strong>+ 재료·라벨 등록</strong>을 눌러 라벨 사진을 올려 보세요.</div>';
    }
    if (!shown.length) {
      return '<div class="card empty">검색어에 맞는 재료·라벨이 없습니다.</div>';
    }
    return shown.map(function (ing) { return ingCardHtml(ing, opts.canManage === true); }).join('');
  }

  function filterLibraryList(list, search) {
    var q = text(search).toLowerCase();
    if (!q) return (list || []).slice();
    return (list || []).filter(function (ing) {
      var hay = [ing.ingredientName, ing.productName, ing.origin, formatOriginLabel(ing.origin), ing.weight,
        ing.ingredients, (ing.allergens || []).join(' '), ing.importer].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function fieldHtml(label, key, value, opts) {
    var o = opts || {};
    return '<label class="field' + (o.wide ? ' ing-field-wide' : '') + '"><span class="ing-field-label">' + esc(label) +
      (o.required ? ' <span class="ing-required" aria-hidden="true">*</span>' : '') +
      '</span>' +
      '<input type="text" data-ing-field="' + esc(key) + '" value="' + esc(value || '') + '"' +
      ' placeholder="' + esc(o.placeholder || '') + '"' +
      (o.maxlength ? ' maxlength="' + esc(o.maxlength) + '"' : '') +
      ' autocomplete="off"></label>';
  }

  function libraryTabHtml(o) {
    o = o || {};
    var list = o.list || [];
    var canManage = o.canManage === true;
    var workerUrl = text(o.workerUrl);
    var connected = !!workerUrl;
    var draft = o.draft || emptyDraft();
    var preview = o.preview || (draft.labelImageDataUrl ? { dataUrl: draft.labelImageDataUrl, existing: true } : null);
    var busy = o.ocrBusy === true;
    var saving = o.saving === true;
    var settingsSaving = o.settingsSaving === true;
    var info = previewInfoText(preview);
    var shownCount = filterLibraryList(list, o.search).length;

    var toolbar =
      '<section class="card ing-toolbar-card">' +
        '<div class="ing-toolbar-row">' +
          '<div class="ing-toolbar-title">' +
            '<h3>재료 · 라벨 라이브러리</h3>' +
            (connected
              ? '<span class="badge badge-ok ing-ai-badge">AI 자동 판독 연결됨</span>'
              : '<span class="badge badge-warn ing-ai-badge">AI 판독 미설정</span>') +
            '<span class="count">등록 ' + list.length + '개</span>' +
          '</div>' +
          '<div class="ing-toolbar-actions">' +
            '<button type="button" class="btn btn-sm" data-action="ing-settings-open">AI 판독 설정</button>' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="ing-open-form">＋ 재료·라벨 등록</button>' +
          '</div>' +
        '</div>' +
        '<p class="hint">라벨 사진을 올리면 브라우저에서 자동 압축(최대 ' + COMPRESS.maxSide + 'px · JPEG q' + COMPRESS.quality + ' · ' + Math.round(COMPRESS.maxBytes / 1024) + 'KB 이하)해 저장하고, 배합표 · 원라벨 · 쇼카드가 같은 저장소(shared/catalog/ingredients)를 실시간으로 불러옵니다.</p>' +
        '<p class="hint ing-ai-hint">' + (connected
          ? 'AI 자동 판독: Worker 연결됨 — 사진을 올린 뒤 <strong>AI 자동 판독</strong>을 누르면 재료명 · 원산지가 자동으로 채워집니다.'
          : 'AI 자동 판독을 쓰려면 <strong>AI 판독 설정</strong>에서 Cloudflare Worker 주소를 연결해 주세요. 연결 전에도 사진 자동 압축 저장 · 수동 입력 · 3곳 연동은 그대로 동작합니다.') + '</p>' +
        (canManage ? '' : '<p class="hint ing-readonly" data-ing-readonly>등록 · 편집 · 삭제 · AI 설정 저장은 관리자만 할 수 있습니다. (읽기 전용)</p>') +
        (o.syncError ? '<p class="hint" role="alert" data-ing-sync-error>' + esc(o.syncError) + '</p>' : '') +
        (o.error ? '<p class="hint" role="alert">' + esc(o.error) + '</p>' : '') +
      '</section>';

    var form = '';
    if (o.formOpen) {
      form =
        '<section class="card ing-form-card" id="ing-form-card">' +
          '<div class="card-head"><h3>' + (o.editingId ? '재료·라벨 편집' : '재료·라벨 등록') + '</h3>' +
            '<span class="hint">사진 자동 압축 · AI 자동 판독 후 1초 확인하고 저장하세요.</span></div>' +
          '<div class="ing-photo-row">' +
            '<div class="ing-photo-preview">' +
              (preview && preview.dataUrl
                ? '<img src="' + esc(preview.dataUrl) + '" alt="라벨 사진 미리보기">'
                : '<span class="ing-photo-empty">라벨 사진 없음<br><small>사진을 올리면 자동 압축됩니다</small></span>') +
            '</div>' +
            '<div class="ing-photo-side">' +
              '<input type="file" id="ing-file-input" class="ing-file-input" accept="image/*" data-ing-file>' +
              '<label class="btn btn-sm ing-file-label" for="ing-file-input">라벨 사진 선택 / 촬영</label>' +
              '<button type="button" class="btn btn-sm" data-action="ing-ocr"' + (busy ? ' disabled' : '') + '>' + (busy ? 'AI 판독 중…' : 'AI 자동 판독') + '</button>' +
              (preview && preview.dataUrl ? '<button type="button" class="btn btn-sm btn-ghost" data-action="ing-clear-photo">사진 제거</button>' : '') +
              (info ? '<p class="hint ing-photo-info">' + esc(info) + '</p>' : '') +
              '<p class="hint ing-photo-guide">모바일에서는 촬영 · 사진 보관함을 모두 선택할 수 있습니다. (원본 → 최대 ' + COMPRESS.maxSide + 'px JPEG)</p>' +
              (o.ocrError ? '<p class="hint ing-ocr-error" role="alert">' + esc(o.ocrError) + '</p>' : '') +
              (o.ocrNotes ? '<p class="hint ing-ocr-notes">AI 메모: ' + esc(o.ocrNotes) + '</p>' : '') +
            '</div>' +
          '</div>' +
          '<div class="ing-form-grid">' +
            fieldHtml('재료명', 'ingredientName', draft.ingredientName, { required: true, placeholder: '예: 호두', maxlength: 60 }) +
            fieldHtml('원산지', 'origin', draft.origin, { placeholder: '예: 미국' }) +
            fieldHtml('제품명 (라벨 원문)', 'productName', draft.productName, { placeholder: '예: 호두(Walnuts)' }) +
            fieldHtml('중량 / 내용량', 'weight', draft.weight, { placeholder: '예: 13.61kg' }) +
            fieldHtml('원재료 · 함량', 'ingredients', draft.ingredients, { placeholder: '예: 호두 100%', wide: true }) +
            fieldHtml('알레르기', 'allergensText', draft.allergensText, { placeholder: '쉼표 구분 · 예: 호두' }) +
            fieldHtml('수입원 / 제조원', 'importer', draft.importer, { placeholder: '예: (주)열매마을' }) +
          '</div>' +
          (o.saveError ? '<p class="form-message is-error" role="alert">' + esc(o.saveError) + '</p>' : '') +
          '<div class="ing-form-actions">' +
            '<button type="button" class="btn btn-primary" data-action="ing-save"' + (saving ? ' disabled' : '') + '>' + (saving ? '저장 중…' : '저장') + '</button>' +
            '<button type="button" class="btn" data-action="ing-cancel">취소</button>' +
            '<span class="hint">저장하면 배합표 · 원라벨 · 쇼카드에 즉시 반영됩니다.</span>' +
          '</div>' +
        '</section>';
    }

    var settings = '';
    if (o.settingsOpen) {
      settings =
        '<section class="card ing-settings-card" id="ing-settings-card">' +
          '<div class="card-head"><h3>AI 자동 판독 설정 (Cloudflare Worker)</h3></div>' +
          '<label class="field">Worker 주소' +
            '<input type="url" data-ing-worker-url value="' + esc(o.settingsUrl !== undefined ? o.settingsUrl : workerUrl) + '" placeholder="https://hare-label-ocr.xxx.workers.dev" autocomplete="off" spellcheck="false">' +
          '</label>' +
          '<p class="hint">Cloudflare Worker에 <code>hare-label-ocr-worker.js</code>를 배포하고 <code>GEMINI_API_KEY</code> 시크릿을 넣은 뒤 Worker 주소를 붙여 넣으세요. 저장 위치는 <code>shared/catalog/ingredientsMeta/ocrWorkerUrl</code>(관리자 전용)이며, 비어 있으면 이 기기의 <code>localStorage</code>를 사용합니다.</p>' +
          (o.settingsError ? '<p class="form-message is-error" role="alert">' + esc(o.settingsError) + '</p>' : '') +
          '<div class="ing-form-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="ing-settings-save"' + (settingsSaving ? ' disabled' : '') + '>' + (settingsSaving ? '저장 중…' : 'Worker 주소 저장') + '</button>' +
            '<button type="button" class="btn btn-sm" data-action="ing-settings-close">닫기</button>' +
            '<span class="hint">주소를 비우고 저장하면 연결을 해제합니다.</span>' +
          '</div>' +
        '</section>';
    }

    var listInner = (o.loading && !list.length)
      ? '<div class="card empty">재료·라벨 라이브러리를 불러오는 중입니다…</div>'
      : libraryCardsHtml({ list: list, search: o.search, canManage: canManage });
    var listSection =
      '<section class="card ing-list-card">' +
        '<div class="ing-list-toolbar">' +
          '<label class="field ing-search-field">재료 · 원산지 검색' +
            '<input type="search" data-ing-search value="' + esc(o.search || '') + '" placeholder="예: 호두, 미국산, 우유" autocomplete="off">' +
          '</label>' +
          '<span class="count" id="ing-count">' + shownCount + ' / ' + list.length + '개</span>' +
        '</div>' +
        '<div id="ing-list-host" class="ing-list-host">' +
          listInner +
        '</div>' +
      '</section>';

    return toolbar + settings + form + listSection;
  }

  /* ---------------- 7) 전체 화면 라이트박스 (라벨 사진 확대) ---------------- */

  var lightboxBound = false;

  function ensureLightbox() {
    if (typeof document === 'undefined' || !document.body) return null;
    var el = document.getElementById('ing-global-lightbox');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ing-global-lightbox';
      el.className = 'ing-lightbox';
      el.setAttribute('hidden', '');
      el.innerHTML =
        '<button type="button" class="ing-lightbox-close" data-ing-lightbox-close aria-label="닫기">✕</button>' +
        '<figure class="ing-lightbox-figure">' +
          '<img id="ing-global-lightbox-img" alt="">' +
          '<figcaption id="ing-global-lightbox-cap"></figcaption>' +
        '</figure>';
      document.body.appendChild(el);
      el.addEventListener('click', function (e) {
        var t = e.target;
        if (t === el || (t && t.closest && t.closest('[data-ing-lightbox-close]'))) closeLightbox();
      });
    }
    if (!lightboxBound && document.addEventListener) {
      lightboxBound = true;
      document.addEventListener('keydown', function (e) {
        if (e && e.key === 'Escape') {
          var lb = document.getElementById('ing-global-lightbox');
          if (lb && !lb.hasAttribute('hidden')) closeLightbox();
        }
      });
    }
    return el;
  }

  function openLightbox(src, caption) {
    var el = ensureLightbox();
    if (!el || !src) return;
    var img = document.getElementById('ing-global-lightbox-img');
    if (img) { img.src = src; img.alt = caption || '원산지 라벨 사진'; }
    var cap = document.getElementById('ing-global-lightbox-cap');
    if (cap) cap.textContent = caption || '';
    el.removeAttribute('hidden');
  }

  function closeLightbox() {
    var el = typeof document !== 'undefined' ? document.getElementById('ing-global-lightbox') : null;
    if (el) el.setAttribute('hidden', '');
  }

  /* ---------------- 8) 재료·라벨 라이브러리 탭 마운트 (origin.js) ---------------- */

  function mountLibrary(host, options) {
    if (!host || typeof document === 'undefined') return null;
    var opts = options || {};
    start();
    var root = document.createElement('div');
    root.className = 'ing-library-root';
    root.id = 'ing-library-root';
    host.innerHTML = '';
    host.appendChild(root);
    if (!libState.draft) libState.draft = emptyDraft();

    var ctxOpts = {
      canManage: opts.canManage === true,
      realtime: opts.realtime === true,
      syncError: opts.syncError || ''
    };

    function render() {
      root.innerHTML = libraryTabHtml({
        list: getList(),
        loading: !state.ready,
        error: state.error || '',
        syncError: ctxOpts.syncError,
        canManage: ctxOpts.canManage,
        realtime: ctxOpts.realtime,
        workerUrl: getWorkerUrl(),
        search: libState.search,
        formOpen: libState.formOpen,
        editingId: libState.editingId,
        draft: libState.draft,
        preview: libState.preview,
        ocrBusy: libState.ocrBusy,
        ocrNotes: libState.ocrNotes,
        ocrError: libState.ocrError,
        saving: libState.saving,
        saveError: libState.saveError,
        settingsOpen: libState.settingsOpen,
        settingsUrl: libState.settingsUrl,
        settingsSaving: libState.settingsSaving,
        settingsError: libState.settingsError
      });
    }

    function refreshList() {
      var listHost = root.querySelector('#ing-list-host');
      var all = getList();
      var shown = filterLibraryList(all, libState.search);
      if (listHost) listHost.innerHTML = libraryCardsHtml({ list: all, search: libState.search, canManage: ctxOpts.canManage });
      var count = root.querySelector('#ing-count');
      if (count) count.textContent = shown.length + ' / ' + all.length + '개';
    }

    function openForm(ing) {
      libState.formOpen = true;
      libState.editingId = ing ? ing.id : '';
      libState.draft = ing ? draftFromIngredient(ing) : emptyDraft();
      libState.preview = ing && ing.labelImageDataUrl
        ? { dataUrl: ing.labelImageDataUrl, existing: true, width: 0, height: 0, bytes: dataUrlByteLength(ing.labelImageDataUrl) }
        : null;
      libState.ocrNotes = '';
      libState.ocrError = '';
      libState.saveError = '';
      libState.saving = false;
      render();
      try {
        var card = root.querySelector('#ing-form-card');
        if (card && card.scrollIntoView) card.scrollIntoView({ block: 'nearest' });
      } catch (e) { /* ignore */ }
    }

    function closeForm() {
      libState.formOpen = false;
      libState.editingId = '';
      libState.draft = emptyDraft();
      libState.preview = null;
      libState.ocrNotes = '';
      libState.ocrError = '';
      libState.saveError = '';
      render();
    }

    function handleClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !root.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-ing-id');
      var ing = id ? getById(id) : null;

      if (action === 'ing-open-form') { openForm(null); return; }
      if (action === 'ing-edit') {
        if (!ing) { util.toast('재료를 찾을 수 없습니다.', 'error'); return; }
        openForm(ing);
        return;
      }
      if (action === 'ing-cancel') { closeForm(); return; }
      if (action === 'ing-view') {
        if (ing && ing.labelImageDataUrl) openLightbox(ing.labelImageDataUrl, displayTitle(ing) + (ing.productName ? ' · ' + ing.productName : ''));
        return;
      }
      if (action === 'ing-clear-photo') {
        libState.preview = null;
        libState.draft.labelImageDataUrl = '';
        render();
        return;
      }
      if (action === 'ing-delete') {
        if (!ing) return;
        var okDel = true;
        if (typeof window.confirm === 'function') {
          okDel = window.confirm('"' + displayTitle(ing) + '" 재료·라벨을 삭제할까요?');
        }
        if (!okDel) return;
        deleteIngredient(id).then(function () {
          util.toast('재료·라벨을 삭제했습니다.');
          if (libState.editingId === id) closeForm(); else render();
        }).catch(function (err) {
          util.toast(err && err.message ? err.message : '삭제하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'ing-ocr') {
        if (libState.ocrBusy) return;
        var url = getWorkerUrl();
        if (!url) {
          libState.ocrError = NO_WORKER_MESSAGE;
          render();
          util.toast(NO_WORKER_MESSAGE, 'error');
          return;
        }
        if (!libState.draft || !libState.draft.labelImageDataUrl) {
          util.toast('먼저 라벨 사진을 올려 주세요.', 'error');
          return;
        }
        libState.ocrBusy = true;
        libState.ocrError = '';
        render();
        callOcrWorker(libState.draft.labelImageDataUrl, url).then(function (res) {
          libState.ocrBusy = false;
          libState.draft = applyOcrResult(libState.draft, res);
          libState.ocrNotes = res.rawNotes || '';
          render();
          util.toast('AI 판독 결과를 채웠습니다. 내용을 확인한 뒤 저장해 주세요.');
        }).catch(function (err) {
          libState.ocrBusy = false;
          libState.ocrError = err && err.message ? err.message : 'AI 판독에 실패했습니다.';
          render();
          util.toast(libState.ocrError, 'error');
        });
        return;
      }
      if (action === 'ing-save') {
        if (libState.saving) return;
        var rec = recordFromDraft(libState.draft);
        if (!rec.ingredientName) {
          libState.saveError = '재료명을 입력해 주세요.';
          render();
          util.toast(libState.saveError, 'error');
          return;
        }
        libState.saving = true;
        libState.saveError = '';
        render();
        saveIngredient(rec).then(function (saved) {
          libState.saving = false;
          libState.formOpen = false;
          libState.editingId = '';
          libState.draft = emptyDraft();
          libState.preview = null;
          libState.ocrNotes = '';
          libState.ocrError = '';
          render();
          util.toast('재료·라벨을 저장했습니다. ' + displayTitle(saved));
        }).catch(function (err) {
          libState.saving = false;
          libState.saveError = err && err.message ? err.message : '저장하지 못했습니다.';
          render();
          util.toast(libState.saveError, 'error');
        });
        return;
      }
      if (action === 'ing-settings-open') {
        libState.settingsOpen = true;
        libState.settingsUrl = getWorkerUrl();
        libState.settingsError = '';
        render();
        return;
      }
      if (action === 'ing-settings-close') {
        libState.settingsOpen = false;
        libState.settingsError = '';
        render();
        return;
      }
      if (action === 'ing-settings-save') {
        if (libState.settingsSaving) return;
        libState.settingsSaving = true;
        libState.settingsError = '';
        render();
        saveWorkerUrl(libState.settingsUrl).then(function (savedUrl) {
          libState.settingsSaving = false;
          libState.settingsOpen = false;
          render();
          util.toast(savedUrl ? 'AI 판독 Worker 주소를 저장했습니다.' : 'AI 판독 Worker 연결을 해제했습니다.');
        }).catch(function (err) {
          libState.settingsSaving = false;
          libState.settingsError = err && err.message ? err.message : 'Worker 주소를 저장하지 못했습니다.';
          render();
          util.toast(libState.settingsError, 'error');
        });
        return;
      }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-ing-search]')) {
        libState.search = t.value || '';
        refreshList();
        return;
      }
      if (t.matches('[data-ing-field]')) {
        if (!libState.draft) libState.draft = emptyDraft();
        var key = t.getAttribute('data-ing-field');
        if (key) libState.draft[key] = t.value;
        return;
      }
      if (t.matches('[data-ing-worker-url]')) {
        libState.settingsUrl = t.value;
        return;
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-ing-file]')) {
        var file = t.files && t.files[0];
        if (!file) return;
        libState.ocrError = '';
        libState.saveError = '';
        util.toast('라벨 사진을 자동 압축하는 중…');
        compressImageFile(file).then(function (res) {
          libState.preview = res;
          libState.draft.labelImageDataUrl = res.dataUrl;
          render();
          util.toast('라벨 사진을 자동 압축했습니다. (' + res.width + '×' + res.height + ' · ' + formatBytes(res.bytes) + ')');
        }).catch(function (err) {
          util.toast(err && err.message ? err.message : '사진을 처리하지 못했습니다.', 'error');
        });
      }
    }

    root.addEventListener('click', handleClick);
    root.addEventListener('input', handleInput);
    root.addEventListener('change', handleChange);

    var off = subscribe(function () { render(); });
    render();

    return {
      cleanup: function () {
        if (off) { try { off(); } catch (e) { /* ignore */ } }
        root.removeEventListener('click', handleClick);
        root.removeEventListener('input', handleInput);
        root.removeEventListener('change', handleChange);
      },
      update: function (next) {
        next = next || {};
        var changed = false;
        if (next.canManage !== undefined && (!!next.canManage) !== ctxOpts.canManage) { ctxOpts.canManage = !!next.canManage; changed = true; }
        if (next.realtime !== undefined && (!!next.realtime) !== ctxOpts.realtime) { ctxOpts.realtime = !!next.realtime; changed = true; }
        if (next.syncError !== undefined && text(next.syncError) !== ctxOpts.syncError) { ctxOpts.syncError = text(next.syncError); changed = true; }
        if (changed) render();
      },
      render: render
    };
  }

  /* ---------------- export ---------------- */

  WS.ingredients = {
    INGREDIENTS_PATH: INGREDIENTS_PATH,
    META_PATH: META_PATH,
    WORKER_URL_KEY: WORKER_URL_KEY,
    PREVIEW_KEY: PREVIEW_KEY,
    COMPRESS: COMPRESS,
    NO_WORKER_MESSAGE: NO_WORKER_MESSAGE,
    /* 상태 · 구독 */
    start: start,
    subscribe: subscribe,
    isRealtime: isRealtime,
    isReady: isReady,
    getSyncState: getSyncState,
    canManage: canManage,
    getList: getList,
    getById: getById,
    setLocalList: setLocalList,
    getWorkerUrl: getWorkerUrl,
    /* 저장 (사용자 동작 시에만 write) */
    saveIngredient: saveIngredient,
    deleteIngredient: deleteIngredient,
    saveWorkerUrl: saveWorkerUrl,
    /* AI 판독 */
    buildOcrRequest: buildOcrRequest,
    normalizeOcrResult: normalizeOcrResult,
    applyOcrResult: applyOcrResult,
    callOcrWorker: callOcrWorker,
    /* 사진 압축 */
    fitDimensions: fitDimensions,
    dataUrlByteLength: dataUrlByteLength,
    formatBytes: formatBytes,
    compressImageFile: compressImageFile,
    compressLoadedImage: compressLoadedImage,
    /* 정규화 · 매칭 */
    normalizeIngredient: normalizeIngredient,
    normalizeAllergens: normalizeAllergens,
    formatOriginLabel: formatOriginLabel,
    buildList: buildList,
    displayTitle: displayTitle,
    findByIngredientName: findByIngredientName,
    matchForProduct: matchForProduct,
    /* UI 조각 */
    thumbHtml: thumbHtml,
    pickItemHtml: pickItemHtml,
    libraryTabHtml: libraryTabHtml,
    libraryCardsHtml: libraryCardsHtml,
    filterLibraryList: filterLibraryList,
    mountLibrary: mountLibrary,
    openLightbox: openLightbox,
    closeLightbox: closeLightbox
  };
})();
